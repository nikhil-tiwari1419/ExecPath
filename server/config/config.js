import dotenv from 'dotenv';
import crypto from 'node:crypto';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

if (isProd) {
  for (const required of ['MONGO_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'CREDENTIAL_ENCRYPTION_KEY']) {
    if (!process.env[required]) {
      console.error(`Missing required production environment variable: ${required}`);
      process.exit(1);
    }
  }
}

if (!process.env.MONGO_URI) {
  console.error('Missing MONGO_URI environment variable. Check server/.env');
  process.exit(1);
}

// Derive stable dev-only secrets when not explicitly set in .env (never used in production)
const devSeed = `${process.env.MONGO_URI}-execpath-dev`;
const deriveDevSecret = (label) =>
  crypto.createHash('sha256').update(`${devSeed}:${label}`).digest('hex');

const corsOriginsRaw = process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173';

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_PROD: isProd,
  PORT: Number(process.env.PORT || 5000),
  MONGO_URI: process.env.MONGO_URI,
  MONGO_DB_NAME: process.env.MONGO_DB_NAME || 'ExecPath',
  REDIS_URL: process.env.REDIS_URL || '',
  EMBED_WORKER: process.env.EMBED_WORKER !== 'false',
  WORKER_CONCURRENCY: Math.max(1, Number(process.env.WORKER_CONCURRENCY || 4)),
  WORKER_POLL_MS: Math.max(250, Number(process.env.WORKER_POLL_MS || 800)),

  JWT_SECRET: process.env.JWT_SECRET || deriveDevSecret('jwt-access'),
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || deriveDevSecret('jwt-refresh'),
  JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || '1h',
  JWT_REFRESH_EXPIRES: process.env.JWT_REFRESH_EXPIRES || '7d',

  CREDENTIAL_ENCRYPTION_KEY:
    process.env.CREDENTIAL_ENCRYPTION_KEY || deriveDevSecret('credential-encryption-v1'),
  CREDENTIAL_KEY_VERSION: Number(process.env.CREDENTIAL_KEY_VERSION || 1),

  CORS_ORIGINS: corsOriginsRaw.split(',').map((s) => s.trim()).filter(Boolean),
  APP_BASE_URL: process.env.APP_BASE_URL || 'http://localhost:5173',
  API_BASE_URL: process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`,

  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001',
  INTERNAL_AI_TOKEN: process.env.INTERNAL_AI_TOKEN || deriveDevSecret('internal-ai-service'),

  MAX_WORKFLOW_NODES: Number(process.env.MAX_WORKFLOW_NODES || 50),
  MAX_WORKFLOW_EDGES: Number(process.env.MAX_WORKFLOW_EDGES || 100),
  MAX_EXECUTION_DURATION_MS: Number(process.env.MAX_EXECUTION_DURATION_MS || 120000),
  MAX_NODE_TIMEOUT_MS: Number(process.env.MAX_NODE_TIMEOUT_MS || 20000),
  MAX_NODE_OUTPUT_BYTES: Number(process.env.MAX_NODE_OUTPUT_BYTES || 65536),
  MAX_HTTP_RESPONSE_BYTES: Number(process.env.MAX_HTTP_RESPONSE_BYTES || 1048576),
  MAX_WEBHOOK_PAYLOAD_BYTES: Number(process.env.MAX_WEBHOOK_PAYLOAD_BYTES || 524288),
  ALLOW_LOCAL_HTTP_NODES: process.env.ALLOW_LOCAL_HTTP_NODES === 'true',

  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'no-reply@execpath.local',

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || '',
};

export default config;
