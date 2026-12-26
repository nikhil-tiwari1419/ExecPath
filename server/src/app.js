import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import config from '../config/config.js';
import { errorHandler, notFoundHandler, requestIdMiddleware } from '../middleware/auth.js';
import { getQueueMode } from '../queues/executionQueue.js';

import authRoutes from '../routes/auth.routes.js';
import workspaceRoutes from '../routes/workspace.routes.js';
import workflowRoutes from '../routes/workflow.routes.js';
import executionRoutes from '../routes/execution.routes.js';
import integrationRoutes from '../routes/integration.routes.js';
import webhookRoutes from '../routes/webhook.routes.js';
import aiRoutes from '../routes/ai.routes.js';
import openApiRoutes from '../routes/openapi.routes.js';

const app = express();

app.set('trust proxy', 1);
app.use(requestIdMiddleware);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Health checks (TRD 16.3)
app.get('/health/live', (_req, res) => {
  res.json({ status: 'ok', service: 'execpath-api', timestamp: new Date().toISOString() });
});

app.get('/health/ready', (_req, res) => {
  const mongoOk = mongoose.connection.readyState === 1;
  res.status(mongoOk ? 200 : 503).json({
    status: mongoOk ? 'ready' : 'degraded',
    dependencies: {
      mongodb: mongoOk ? 'connected' : 'disconnected',
      queue: getQueueMode(),
    },
    timestamp: new Date().toISOString(),
  });
});

// Root welcome
app.get('/', (_req, res) => {
  res.json({
    name: 'ExecPath API',
    version: '1.0.0',
    docs: '/api/v1/openapi.json',
    health: '/health/ready',
  });
});

// Versioned REST API (/api/v1)
app.use('/api/v1', authRoutes);
app.use('/api/v1', workspaceRoutes);
app.use('/api/v1', workflowRoutes);
app.use('/api/v1', executionRoutes);
app.use('/api/v1', integrationRoutes);
app.use('/api/v1', webhookRoutes);
app.use('/api/v1', aiRoutes);
app.use('/api/v1', openApiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
