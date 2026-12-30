import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { WorkflowModel } from '../models/workflow.model.js';
import { ExecutionModel } from '../models/execution.model.js';
import { asyncHandler } from '../middleware/auth.js';
import { Errors } from '../utils/errors.js';
import { constantTimeEqual, hashSecret, redactSensitive } from '../utils/crypto.js';
import { enqueueExecution } from '../queues/executionQueue.js';
import config from '../config/config.js';

const router = Router();

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Webhook rate limit exceeded.', details: [] } },
});


router.get('/webhooks/:webhookId/trigger', webhookLimiter, (req, res) => {
  const q = new URL(req.originalUrl, 'http://localhost').searchParams;
  const token = process.env.META_VERIFY_TOKEN;
  if (token && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === token) {
    return res.status(200).type('text/plain').send(q.get('hub.challenge'));
  }
  return res.sendStatus(403);
});



router.post(
  '/webhooks/:webhookId/trigger',
  webhookLimiter,
  express.urlencoded({ extended: false }),
  asyncHandler(async (req, res) => {
    const rawLength = Number(req.headers['content-length'] || 0);
    if (rawLength > config.MAX_WEBHOOK_PAYLOAD_BYTES) {
      throw Errors.badRequest('PAYLOAD_TOO_LARGE', 'Webhook payload exceeds size limit.');
    }

    const wf = await WorkflowModel.findOne({
      webhookId: req.params.webhookId,
      status: 'active',
      webhookEnabled: true,
    }).select('+webhookSecretHash');

    // Generic error to avoid leaking internal workflow existence
    if (!wf || !wf.currentVersionId) {
      throw Errors.notFound('Webhook endpoint');
    }

    // Verify secret token using constant-time comparison when configured
    const triggerNode = (wf.draftDefinition?.nodes || []).find((n) => n.type === 'webhook_trigger');
    const requireSignature = triggerNode?.config?.requireSignature !== false;
    if (wf.webhookSecretHash && requireSignature) {
      const providedToken = req.headers['x-webhook-secret'] || req.headers['x-execpath-secret'];
      const providedHash = providedToken ? hashSecret(String(providedToken)) : '';
      if (!constantTimeEqual(wf.webhookSecretHash, providedHash)) {
        throw Errors.unauthorized('Invalid webhook verification secret.');
      }
    }

    const safePayload = redactSensitive(req.body && typeof req.body === 'object' ? req.body : { raw: req.body });

    const execution = await ExecutionModel.create({
      workspaceId: wf.workspaceId,
      workflowId: wf._id,
      workflowName: wf.name,
      workflowVersionId: wf.currentVersionId,
      versionNumber: wf.currentVersion,
      triggerType: 'webhook',
      triggerInput: {
        ...safePayload,
        _webhook: {
          receivedAt: new Date().toISOString(),
          method: req.method,
          contentType: req.headers['content-type'] || 'application/json',
        },
      },
      isTestRun: false,
      status: 'queued',
      queuedAt: new Date(),
      correlationId: req.id,
    });

    await enqueueExecution({
      executionId: execution._id,
      workspaceId: wf.workspaceId,
      correlationId: req.id,
    });

    res.status(202).json({
      accepted: true,
      executionId: String(execution._id),
      correlationId: req.id,
    });
  })
);

export default router;
