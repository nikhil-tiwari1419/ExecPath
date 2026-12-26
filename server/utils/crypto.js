import crypto from 'node:crypto';
import config from '../config/config.js';

function getKeyBuffer(rawKey = config.CREDENTIAL_ENCRYPTION_KEY) {
  return crypto.createHash('sha256').update(String(rawKey)).digest();
}

export function encryptSecret(plaintext) {
  const key = getKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const serialized = typeof plaintext === 'string' ? plaintext : JSON.stringify(plaintext);
  const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedSecret: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: config.CREDENTIAL_KEY_VERSION,
  };
}

export function decryptSecret({ encryptedSecret, iv, authTag }) {
  const key = getKeyBuffer();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedSecret, 'base64')),
    decipher.final(),
  ]).toString('utf8');

  try {
    return JSON.parse(decrypted);
  } catch {
    return decrypted;
  }
}

export function hashSecret(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function constantTimeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyHmacSignature(rawBody, secret, providedSignature) {
  if (!secret || !providedSignature) return false;
  const cleaned = String(providedSignature).replace(/^sha256=/i, '').trim();
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  return constantTimeEqual(expected, cleaned);
}

export function generateToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|api[-_]?key|authorization|cookie|credential|private[-_]?key|client[-_]?secret|smtp[-_]?pass/i;

export function redactSensitive(value, depth = 0, seen = new WeakSet()) {
  if (depth > 8) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^bearer\s+[A-Za-z0-9._-]+/i.test(value)) {
      return 'Bearer [REDACTED]';
    }
    if (value.length > 4000) {
      return `${value.slice(0, 4000)}... [TRUNCATED]`;
    }
    return value;
  }
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => redactSensitive(item, depth + 1, seen));
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitive(v, depth + 1, seen);
    }
  }
  return out;
}

export function capOutputSize(data, maxBytes = config.MAX_NODE_OUTPUT_BYTES) {
  const redacted = redactSensitive(data);
  let serialized;
  try {
    serialized = JSON.stringify(redacted ?? {});
  } catch {
    return { _truncated: true, preview: '[Unserializable output]' };
  }
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  if (byteLength <= maxBytes) {
    return redacted;
  }
  return {
    _truncated: true,
    _originalBytes: byteLength,
    _maxBytes: maxBytes,
    preview: serialized.slice(0, Math.max(256, maxBytes - 512)),
  };
}
