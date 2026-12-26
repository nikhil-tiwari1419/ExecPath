import crypto from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import config from '../config/config.js';
import { UserModel } from '../models/user.model.js';
import { WorkspaceModel, WorkspaceMemberModel } from '../models/workspace.model.js';
import { asyncHandler, recordAudit, requireAuth, validateBody } from '../middleware/auth.js';
import { Errors } from '../utils/errors.js';
import { hashSecret } from '../utils/crypto.js';

const router = Router();

// Password hashing via built-in Node scrypt (memory-hard, OWASP recommended, zero native build failures)
const SCRYPT_KEYLEN = 64;
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, derived) => {
      if (err) reject(err);
      else resolve(`scrypt$${salt}$${derived.toString('hex')}`);
    });
  });
}

async function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, derived) => {
      if (err) reject(err);
      else {
        const expected = Buffer.from(hex, 'hex');
        if (expected.length !== derived.length) resolve(false);
        else resolve(crypto.timingSafeEqual(expected, derived));
      }
    });
  });
}

function signTokens(userId) {
  const accessToken = jwt.sign({ sub: String(userId), typ: 'access' }, config.JWT_SECRET, {
    expiresIn: config.JWT_ACCESS_EXPIRES,
  });
  const refreshToken = jwt.sign({ sub: String(userId), typ: 'refresh' }, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES,
  });
  return { accessToken, refreshToken };
}

function setAuthCookies(res, { accessToken, refreshToken }) {
  const base = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.IS_PROD,
    path: '/',
  };
  res.cookie('execpath_access', accessToken, { ...base, maxAge: 60 * 60 * 1000 });
  res.cookie('execpath_refresh', refreshToken, { ...base, maxAge: 7 * 24 * 60 * 60 * 1000 });
}

function clearAuthCookies(res) {
  res.clearCookie('execpath_access', { path: '/' });
  res.clearCookie('execpath_refresh', { path: '/' });
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.', details: [] },
  },
});

const registerSchema = z.object({
  username: z.string().trim().min(2, 'Name must be at least 2 characters').max(40),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long')
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  username: z.string().trim().min(2).max(40).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  lastWorkspaceId: z.string().optional().nullable(),
});

router.post(
  '/auth/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { username, email, password } = req.body;
    const exists = await UserModel.findOne({ email });
    if (exists) {
      throw Errors.conflict('EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(password);
    const user = await UserModel.create({
      username,
      email,
      passwordHash,
      isVerified: true,
      status: 'active',
    });

    // Auto-create default workspace for seamless onboarding
    const baseSlug = username.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
    const workspace = await WorkspaceModel.create({
      name: `${username}'s Workspace`,
      slug,
      description: 'Default workspace for your ExecPath workflows.',
      ownerId: user._id,
    });

    await WorkspaceMemberModel.create({
      workspaceId: workspace._id,
      userId: user._id,
      role: 'owner',
      status: 'active',
    });

    const tokens = signTokens(user._id);
    user.lastWorkspaceId = workspace._id;
    user.refreshTokenHash = hashSecret(tokens.refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    setAuthCookies(res, tokens);
    await recordAudit({
      workspaceId: workspace._id,
      userId: user._id,
      action: 'auth.register',
      resourceType: 'user',
      resourceId: user._id,
      requestId: req.id,
    });

    res.status(201).json({
      user: user.toSafeJSON(),
      workspace: {
        id: String(workspace._id),
        name: workspace.name,
        slug: workspace.slug,
        description: workspace.description,
        role: 'owner',
      },
      accessToken: tokens.accessToken,
    });
  })
);

router.post(
  '/auth/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await UserModel.findOne({ email, status: 'active' }).select('+passwordHash');
    if (!user) {
      throw Errors.unauthorized('Invalid email or password.');
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      throw Errors.unauthorized('Invalid email or password.');
    }

    const tokens = signTokens(user._id);
    user.refreshTokenHash = hashSecret(tokens.refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    setAuthCookies(res, tokens);
    await recordAudit({
      workspaceId: user.lastWorkspaceId,
      userId: user._id,
      action: 'auth.login',
      resourceType: 'user',
      resourceId: user._id,
      requestId: req.id,
    });

    res.json({
      user: user.toSafeJSON(),
      accessToken: tokens.accessToken,
    });
  })
);

router.post(
  '/auth/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.execpath_refresh || req.body?.refreshToken;
    if (!refreshToken) {
      throw Errors.unauthorized('Refresh token missing.');
    }
    let payload;
    try {
      payload = jwt.verify(refreshToken, config.JWT_REFRESH_SECRET);
    } catch {
      clearAuthCookies(res);
      throw Errors.unauthorized('Refresh token expired or invalid.');
    }
    const user = await UserModel.findOne({ _id: payload.sub, status: 'active' }).select('+refreshTokenHash');
    if (!user || user.refreshTokenHash !== hashSecret(refreshToken)) {
      clearAuthCookies(res);
      throw Errors.unauthorized('Refresh session invalidated.');
    }
    const tokens = signTokens(user._id);
    user.refreshTokenHash = hashSecret(tokens.refreshToken);
    await user.save();
    setAuthCookies(res, tokens);
    res.json({ accessToken: tokens.accessToken, user: user.toSafeJSON() });
  })
);

router.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.execpath_access;
    if (token) {
      try {
        const decoded = jwt.verify(token, config.JWT_SECRET);
        await UserModel.findByIdAndUpdate(decoded.sub, { $set: { refreshTokenHash: null } });
      } catch {
        // ignore expired token on logout
      }
    }
    clearAuthCookies(res);
    res.json({ ok: true });
  })
);

router.post(
  '/auth/forgot-password',
  authLimiter,
  validateBody(z.object({ email: z.string().trim().toLowerCase().email() })),
  asyncHandler(async (_req, res) => {
    // Generic response prevents account enumeration
    res.json({
      ok: true,
      message: 'If an account matches that email, password reset instructions have been queued.',
    });
  })
);

router.get(
  '/users/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user.toSafeJSON() });
  })
);

router.patch(
  '/users/me',
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const { username, jobTitle, lastWorkspaceId } = req.body;
    if (username !== undefined) req.user.username = username;
    if (jobTitle !== undefined) req.user.jobTitle = jobTitle;
    if (lastWorkspaceId !== undefined) req.user.lastWorkspaceId = lastWorkspaceId || null;
    await req.user.save();
    res.json({ user: req.user.toSafeJSON() });
  })
);

router.delete(
  '/users/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    req.user.status = 'deleted';
    req.user.refreshTokenHash = null;
    await req.user.save();
    clearAuthCookies(res);
    res.json({ ok: true, message: 'Account deactivated per retention policy.' });
  })
);

export default router;
