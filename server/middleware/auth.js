import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import config from '../config/config.js';
import { logger } from '../utils/logger.js';
import { AppError, Errors } from '../utils/errors.js';
import { hasPermission } from '../utils/permissions.js';
import { UserModel } from '../models/user.model.js';
import { WorkspaceMemberModel } from '../models/workspace.model.js';
import { AuditEventModel } from '../models/integration.model.js';

export const requestIdMiddleware = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  req.id = typeof incoming === 'string' && incoming.length <= 80 ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export const validateBody = (schema) => (req, _res, next) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    return next(Errors.validation('Request body validation failed.', details));
  }
  req.body = parsed.data;
  next();
};

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookieToken = req.cookies?.execpath_access || null;
  const token = bearerToken || cookieToken;

  if (!token) {
    throw Errors.unauthorized('Please sign in to continue.');
  }

  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET);
  } catch {
    throw Errors.unauthorized('Your session has expired. Please sign in again.');
  }

  if (!mongoose.isValidObjectId(payload.sub)) {
    throw Errors.unauthorized('Invalid session identity.');
  }

  const user = await UserModel.findOne({ _id: payload.sub, status: 'active' });
  if (!user) {
    throw Errors.unauthorized('Account not found or inactive.');
  }

  req.user = user;
  next();
});

export function ensureValidObjectId(id, label = 'Resource') {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw Errors.notFound(label);
  }
}

export async function assertWorkspacePermission(userId, workspaceId, permission) {
  ensureValidObjectId(workspaceId, 'Workspace');
  const member = await WorkspaceMemberModel.findOne({
    workspaceId,
    userId,
    status: 'active',
  }).lean();

  if (!member) {
    // Do not reveal whether the workspace exists
    throw Errors.notFound('Workspace');
  }

  if (permission && !hasPermission(member.role, permission)) {
    throw Errors.forbidden('Your workspace role does not allow this action.');
  }

  return member;
}

export const requireWorkspaceRole = (permission, paramName = 'workspaceId') =>
  asyncHandler(async (req, _res, next) => {
    const workspaceId = req.params[paramName] || req.body?.workspaceId || req.query?.workspaceId;
    const member = await assertWorkspacePermission(req.user._id, workspaceId, permission);
    req.workspaceId = String(workspaceId);
    req.workspaceRole = member.role;
    next();
  });

export async function recordAudit({ workspaceId = null, userId = null, action, resourceType = '', resourceId = '', metadata = {}, requestId = null }) {
  try {
    await AuditEventModel.create({
      workspaceId,
      userId,
      action,
      resourceType,
      resourceId: String(resourceId || ''),
      metadata,
      requestId,
    });
  } catch (err) {
    logger.warn({ err: err.message, action }, 'Failed to write audit event');
  }
}

export const notFoundHandler = (req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Endpoint ${req.method} ${req.originalUrl} does not exist.`));
};

export const errorHandler = (err, req, res, _next) => {
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: `A record with this ${fields.join(', ') || 'value'} already exists.`,
        requestId: req.id,
        details: fields,
      },
    });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size.',
        requestId: req.id,
        details: [],
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId: req.id,
        details: err.details || [],
      },
    });
  }

  logger.error({ err: err?.message, stack: config.IS_PROD ? undefined : err?.stack, requestId: req.id }, 'Unhandled API error');

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
      requestId: req.id,
      details: [],
    },
  });
};
