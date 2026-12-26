import pino from 'pino';

const isProd = process.env.NODE_ENV === 'production';

export const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'info'),
  base: { service: 'execpath-api' },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-webhook-signature"]',
      'req.headers["x-webhook-secret"]',
      'req.headers["x-internal-service-token"]',
      '*.password',
      '*.passwordHash',
      '*.secret',
      '*.encryptedSecret',
      '*.apiKey',
      '*.accessToken',
      '*.refreshToken',
      '*.bearerToken',
    ],
    censor: '[REDACTED]',
  },
  ...(isProd
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:HH:MM:ss',
            ignore: 'pid,hostname',
          },
        },
      }),
});

export default logger;
