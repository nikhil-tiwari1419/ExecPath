import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { WorkflowModel, WorkflowVersionModel } from '../models/workflow.model.js';
import { ExecutionModel } from '../models/execution.model.js';
import {
  assertWorkspacePermission,
  asyncHandler,
  ensureValidObjectId,
  recordAudit,
  requireAuth,
  requireWorkspaceRole,
  validateBody,
} from '../middleware/auth.js';
import { PERMISSIONS } from '../utils/permissions.js';
import { Errors } from '../utils/errors.js';
import { generateToken, hashSecret, redactSensitive } from '../utils/crypto.js';
import { getPublicNodeCatalog } from '../engine/nodeRegistry.js';
import { validateWorkflowDefinition } from '../engine/graphValidator.js';
import { enqueueExecution } from '../queues/executionQueue.js';
import config from '../config/config.js';

const router = Router();

const runLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

const definitionSchema = z.object({
  schemaVersion: z.number().int().default(1),
  nodes: z.array(z.any()).default([]),
  edges: z.array(z.any()).default([]),
});

const createWorkflowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(600).optional().default(''),
  tags: z.array(z.string().trim().max(30)).max(10).optional().default([]),
  definition: definitionSchema.optional(),
});

const updateWorkflowSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  tags: z.array(z.string().trim().max(30)).max(10).optional(),
  definition: definitionSchema.optional(),
  viewport: z
    .object({
      x: z.number(),
      y: z.number(),
      zoom: z.number(),
    })
    .optional(),
  expectedRevision: z.number().int().positive().optional(),
});

const statusSchema = z.object({
  status: z.enum(['draft', 'active', 'paused', 'archived']),
});

const runSchema = z.object({
  input: z.record(z.string(), z.any()).optional().default({}),
  isTestRun: z.boolean().optional().default(true),
  useDraft: z.boolean().optional().default(true),
});

function serializeWorkflow(wf) {
  return {
    id: String(wf._id),
    workspaceId: String(wf.workspaceId),
    name: wf.name,
    description: wf.description,
    status: wf.status,
    tags: wf.tags || [],
    revision: wf.revision,
    draftDefinition: wf.draftDefinition || { schemaVersion: 1, nodes: [], edges: [] },
    viewport: wf.viewport || { x: 0, y: 0, zoom: 1 },
    currentVersion: wf.currentVersion || 0,
    currentVersionId: wf.currentVersionId ? String(wf.currentVersionId) : null,
    webhookId: wf.webhookId || null,
    webhookUrl: wf.webhookId ? `${config.API_BASE_URL}/api/v1/webhooks/${wf.webhookId}/trigger` : null,
    webhookSecretPrefix: wf.webhookSecretPrefix || null,
    webhookEnabled: Boolean(wf.webhookEnabled),
    lastExecutionId: wf.lastExecutionId ? String(wf.lastExecutionId) : null,
    lastExecutionStatus: wf.lastExecutionStatus || null,
    lastExecutedAt: wf.lastExecutedAt || null,
    createdBy: wf.createdBy?._id ? { id: String(wf.createdBy._id), username: wf.createdBy.username } : String(wf.createdBy),
    updatedBy: String(wf.updatedBy),
    createdAt: wf.createdAt,
    updatedAt: wf.updatedAt,
  };
}

async function loadAuthorizedWorkflow(userId, workflowId, permission) {
  ensureValidObjectId(workflowId, 'Workflow');
  const wf = await WorkflowModel.findById(workflowId).populate('createdBy', 'username email');
  if (!wf) throw Errors.notFound('Workflow');
  await assertWorkspacePermission(userId, wf.workspaceId, permission);
  return wf;
}

// Public node registry catalog (requires auth so schema is scoped to logged-in workspace users)
router.get('/nodes', requireAuth, (_req, res) => {
  res.json({ nodes: getPublicNodeCatalog() });
});

// Standalone graph validation endpoint
router.post(
  '/workflows/validate',
  requireAuth,
  validateBody(z.object({ definition: definitionSchema, requireTrigger: z.boolean().optional() })),
  (req, res) => {
    const result = validateWorkflowDefinition(req.body.definition, {
      requireTrigger: req.body.requireTrigger ?? true,
    });
    res.json(result);
  }
);

// List workspace workflows
router.get(
  '/workspaces/:workspaceId/workflows',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKFLOW_READ),
  asyncHandler(async (req, res) => {
    const { search, status, sort = 'updatedAt', includeArchived } = req.query;
    const filter = { workspaceId: req.workspaceId };

    if (status && ['draft', 'active', 'paused', 'archived'].includes(status)) {
      filter.status = status;
    } else if (includeArchived !== 'true') {
      filter.status = { $ne: 'archived' };
    }

    if (search && typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = { $regex: escaped, $options: 'i' };
    }

    const sortSpec = sort === 'name' ? { name: 1 } : { updatedAt: -1 };
    const workflows = await WorkflowModel.find(filter)
      .populate('createdBy', 'username email')
      .sort(sortSpec)
      .limit(100)
      .lean();

    res.json({ workflows: workflows.map(serializeWorkflow) });
  })
);

// Create workflow
router.post(
  '/workspaces/:workspaceId/workflows',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKFLOW_WRITE),
  validateBody(createWorkflowSchema),
  asyncHandler(async (req, res) => {
    const defaultDef = req.body.definition || {
      schemaVersion: 1,
      nodes: [
        {
          id: 'trigger_1',
          type: 'manual_trigger',
          version: 1,
          position: { x: 100, y: 180 },
          config: {
            label: 'Manual Trigger',
            samplePayload: JSON.stringify(
              { name: 'Ada Lovelace', email: 'ada@example.com', message: 'Hello ExecPath!' },
              null,
              2
            ),
          },
        },
      ],
      edges: [],
    };

    const wf = await WorkflowModel.create({
      workspaceId: req.workspaceId,
      name: req.body.name,
      description: req.body.description || '',
      tags: req.body.tags || [],
      status: 'draft',
      draftDefinition: defaultDef,
      revision: 1,
      webhookId: `wh_${crypto.randomBytes(8).toString('hex')}`,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });

    await recordAudit({
      workspaceId: req.workspaceId,
      userId: req.user._id,
      action: 'workflow.created',
      resourceType: 'workflow',
      resourceId: wf._id,
      metadata: { name: wf.name },
      requestId: req.id,
    });

    res.status(201).json({ workflow: serializeWorkflow(wf) });
  })
);

// Get workflow detail
router.get(
  '/workflows/:workflowId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_READ);
    const validation = validateWorkflowDefinition(wf.draftDefinition, { requireTrigger: true });
    res.json({ workflow: serializeWorkflow(wf), validation });
  })
);

// Update workflow draft with optimistic concurrency check
router.patch(
  '/workflows/:workflowId',
  requireAuth,
  validateBody(updateWorkflowSchema),
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_WRITE);

    if (req.body.expectedRevision !== undefined && req.body.expectedRevision !== wf.revision) {
      throw Errors.conflict(
        'VERSION_CONFLICT',
        'This workflow was modified in another session. Reload to avoid overwriting newer changes.',
        { currentRevision: wf.revision, expectedRevision: req.body.expectedRevision }
      );
    }

    if (req.body.name !== undefined) wf.name = req.body.name;
    if (req.body.description !== undefined) wf.description = req.body.description;
    if (req.body.tags !== undefined) wf.tags = req.body.tags;
    if (req.body.viewport !== undefined) wf.viewport = req.body.viewport;
    if (req.body.definition !== undefined) {
      wf.draftDefinition = req.body.definition;
      wf.markModified('draftDefinition');
    }

    wf.revision += 1;
    wf.updatedBy = req.user._id;
    await wf.save();

    const validation = validateWorkflowDefinition(wf.draftDefinition, { requireTrigger: true });
    res.json({ workflow: serializeWorkflow(wf), validation });
  })
);

// Publish immutable workflow version (validates graph first!)
router.post(
  '/workflows/:workflowId/publish',
  requireAuth,
  validateBody(z.object({ summary: z.string().max(300).optional(), activate: z.boolean().optional() }).optional()),
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_PUBLISH);
    const validation = validateWorkflowDefinition(wf.draftDefinition, { requireTrigger: true });
    if (!validation.valid) {
      throw Errors.workflowValidation(validation.errors);
    }

    const nextVersion = (wf.currentVersion || 0) + 1;
    const versionDoc = await WorkflowVersionModel.create({
      workspaceId: wf.workspaceId,
      workflowId: wf._id,
      version: nextVersion,
      definition: wf.draftDefinition,
      summary: req.body?.summary || `Published version ${nextVersion}`,
      publishedBy: req.user._id,
    });

    const hasWebhookTrigger = (wf.draftDefinition?.nodes || []).some((n) => n.type === 'webhook_trigger');
    wf.currentVersion = nextVersion;
    wf.currentVersionId = versionDoc._id;
    if (req.body?.activate !== false) {
      wf.status = 'active';
      wf.webhookEnabled = hasWebhookTrigger;
    }
    if (hasWebhookTrigger && !wf.webhookId) {
      wf.webhookId = `wh_${crypto.randomBytes(8).toString('hex')}`;
    }
    wf.updatedBy = req.user._id;
    await wf.save();

    await recordAudit({
      workspaceId: wf.workspaceId,
      userId: req.user._id,
      action: 'workflow.published',
      resourceType: 'workflow',
      resourceId: wf._id,
      metadata: { version: nextVersion, status: wf.status },
      requestId: req.id,
    });

    res.json({
      workflow: serializeWorkflow(wf),
      version: {
        id: String(versionDoc._id),
        version: versionDoc.version,
        summary: versionDoc.summary,
        createdAt: versionDoc.createdAt,
      },
      validation,
    });
  })
);

// Update workflow lifecycle status
router.post(
  '/workflows/:workflowId/status',
  requireAuth,
  validateBody(statusSchema),
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_PUBLISH);
    const nextStatus = req.body.status;

    if (nextStatus === 'active') {
      const validation = validateWorkflowDefinition(wf.draftDefinition, { requireTrigger: true });
      if (!validation.valid) {
        throw Errors.workflowValidation(validation.errors);
      }
      if (!wf.currentVersionId) {
        const versionDoc = await WorkflowVersionModel.create({
          workspaceId: wf.workspaceId,
          workflowId: wf._id,
          version: (wf.currentVersion || 0) + 1,
          definition: wf.draftDefinition,
          summary: 'Auto-published upon activation',
          publishedBy: req.user._id,
        });
        wf.currentVersion = versionDoc.version;
        wf.currentVersionId = versionDoc._id;
      }
      wf.webhookEnabled = (wf.draftDefinition?.nodes || []).some((n) => n.type === 'webhook_trigger');
    } else {
      wf.webhookEnabled = false;
    }

    wf.status = nextStatus;
    wf.updatedBy = req.user._id;
    await wf.save();

    await recordAudit({
      workspaceId: wf.workspaceId,
      userId: req.user._id,
      action: `workflow.status_${nextStatus}`,
      resourceType: 'workflow',
      resourceId: wf._id,
      requestId: req.id,
    });

    res.json({ workflow: serializeWorkflow(wf) });
  })
);

// List immutable versions
router.get(
  '/workflows/:workflowId/versions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_READ);
    const versions = await WorkflowVersionModel.find({ workflowId: wf._id })
      .populate('publishedBy', 'username email')
      .sort({ version: -1 })
      .limit(50)
      .lean();

    res.json({
      versions: versions.map((v) => ({
        id: String(v._id),
        version: v.version,
        summary: v.summary,
        nodeCount: v.definition?.nodes?.length || 0,
        edgeCount: v.definition?.edges?.length || 0,
        publishedBy: v.publishedBy ? { username: v.publishedBy.username, email: v.publishedBy.email } : null,
        createdAt: v.createdAt,
      })),
    });
  })
);

// Restore prior version (creates a new draft revision without erasing history)
router.post(
  '/workflows/:workflowId/restore/:versionId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_WRITE);
    ensureValidObjectId(req.params.versionId, 'WorkflowVersion');
    const ver = await WorkflowVersionModel.findOne({
      _id: req.params.versionId,
      workflowId: wf._id,
    });
    if (!ver) throw Errors.notFound('Workflow version');

    wf.draftDefinition = ver.definition;
    wf.markModified('draftDefinition');
    wf.revision += 1;
    wf.updatedBy = req.user._id;
    await wf.save();

    await recordAudit({
      workspaceId: wf.workspaceId,
      userId: req.user._id,
      action: 'workflow.version_restored',
      resourceType: 'workflow',
      resourceId: wf._id,
      metadata: { restoredFromVersion: ver.version },
      requestId: req.id,
    });

    res.json({ workflow: serializeWorkflow(wf), restoredVersion: ver.version });
  })
);

// Rotate webhook secret (returns raw secret ONLY once on rotation!)
router.post(
  '/workflows/:workflowId/webhook/rotate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_WRITE);
    if (!wf.webhookId) {
      wf.webhookId = `wh_${crypto.randomBytes(8).toString('hex')}`;
    }
    const rawSecret = `eps_${generateToken(20)}`;
    wf.webhookSecretHash = hashSecret(rawSecret);
    wf.webhookSecretPrefix = `${rawSecret.slice(0, 8)}...`;
    wf.webhookEnabled = true;
    await wf.save();

    await recordAudit({
      workspaceId: wf.workspaceId,
      userId: req.user._id,
      action: 'workflow.webhook_secret_rotated',
      resourceType: 'workflow',
      resourceId: wf._id,
      requestId: req.id,
    });

    res.json({
      webhookId: wf.webhookId,
      webhookUrl: `${config.API_BASE_URL}/api/v1/webhooks/${wf.webhookId}/trigger`,
      secret: rawSecret,
      secretPrefix: wf.webhookSecretPrefix,
      note: 'Store this secret safely. It will not be shown again.',
    });
  })
);

// Duplicate workflow
router.post(
  '/workflows/:workflowId/duplicate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_WRITE);
    const copy = await WorkflowModel.create({
      workspaceId: wf.workspaceId,
      name: `${wf.name} (Copy)`,
      description: wf.description,
      tags: wf.tags,
      status: 'draft',
      draftDefinition: wf.draftDefinition,
      viewport: wf.viewport,
      webhookId: `wh_${crypto.randomBytes(8).toString('hex')}`,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });
    res.status(201).json({ workflow: serializeWorkflow(copy) });
  })
);

// Delete workflow
router.delete(
  '/workflows/:workflowId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_DELETE);
    await WorkflowVersionModel.deleteMany({ workflowId: wf._id });
    await ExecutionModel.deleteMany({ workflowId: wf._id });
    await WorkflowModel.deleteOne({ _id: wf._id });
    await recordAudit({
      workspaceId: wf.workspaceId,
      userId: req.user._id,
      action: 'workflow.deleted',
      resourceType: 'workflow',
      resourceId: wf._id,
      metadata: { name: wf.name },
      requestId: req.id,
    });
    res.json({ ok: true });
  })
);

// Trigger manual / test execution
router.post(
  '/workflows/:workflowId/runs',
  requireAuth,
  runLimiter,
  validateBody(runSchema),
  asyncHandler(async (req, res) => {
    const wf = await loadAuthorizedWorkflow(req.user._id, req.params.workflowId, PERMISSIONS.WORKFLOW_RUN);
    const idempotencyKey = req.headers['idempotency-key']
      ? String(req.headers['idempotency-key']).slice(0, 128)
      : null;

    if (idempotencyKey) {
      const existing = await ExecutionModel.findOne({
        workspaceId: wf.workspaceId,
        idempotencyKey,
      }).lean();
      if (existing) {
        return res.status(200).json({
          executionId: String(existing._id),
          status: existing.status,
          versionNumber: existing.versionNumber,
          idempotentReplay: true,
        });
      }
    }

    const useDraft = req.body.useDraft !== false;
    let versionDoc;

    if (useDraft || !wf.currentVersionId) {
      const validation = validateWorkflowDefinition(wf.draftDefinition, { requireTrigger: true });
      if (!validation.valid) {
        throw Errors.workflowValidation(validation.errors);
      }
      // Snapshot immutable version for every test run so executions remain reproducible
      const nextVersion = (wf.currentVersion || 0) + 1;
      versionDoc = await WorkflowVersionModel.create({
        workspaceId: wf.workspaceId,
        workflowId: wf._id,
        version: nextVersion,
        definition: wf.draftDefinition,
        summary: req.body.isTestRun ? `Snapshot for test run v${nextVersion}` : `Manual run v${nextVersion}`,
        publishedBy: req.user._id,
      });
      wf.currentVersion = nextVersion;
      wf.currentVersionId = versionDoc._id;
      await wf.save();
    } else {
      versionDoc = await WorkflowVersionModel.findById(wf.currentVersionId);
      if (!versionDoc) {
        throw Errors.badRequest('MISSING_PUBLISHED_VERSION', 'No published workflow version exists yet.');
      }
    }

    const safeInput = redactSensitive(req.body.input || {});
    const execution = await ExecutionModel.create({
      workspaceId: wf.workspaceId,
      workflowId: wf._id,
      workflowName: wf.name,
      workflowVersionId: versionDoc._id,
      versionNumber: versionDoc.version,
      triggerType: req.body.isTestRun ? 'test' : 'manual',
      triggerInput: safeInput,
      isTestRun: Boolean(req.body.isTestRun),
      status: 'queued',
      queuedAt: new Date(),
      idempotencyKey,
      triggeredBy: req.user._id,
      correlationId: req.id,
    });

    await enqueueExecution({
      executionId: execution._id,
      workspaceId: wf.workspaceId,
      correlationId: req.id,
    });

    res.status(202).json({
      executionId: String(execution._id),
      status: execution.status,
      workflowId: String(wf._id),
      versionNumber: versionDoc.version,
      queuedAt: execution.queuedAt,
    });
  })
);

export default router;
