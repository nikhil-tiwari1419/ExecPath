import { Router } from 'express';
import { z } from 'zod';
import { ExecutionModel, NodeExecutionModel } from '../models/execution.model.js';
import { WorkflowModel } from '../models/workflow.model.js';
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
import { redactSensitive } from '../utils/crypto.js';
import { enqueueExecution } from '../queues/executionQueue.js';

const router = Router();

function serializeExecution(e) {
  return {
    id: String(e._id),
    workspaceId: String(e.workspaceId),
    workflowId: String(e.workflowId),
    workflowName: e.workflowName || 'Untitled Workflow',
    workflowVersionId: String(e.workflowVersionId),
    versionNumber: e.versionNumber,
    triggerType: e.triggerType,
    isTestRun: Boolean(e.isTestRun),
    status: e.status,
    queuedAt: e.queuedAt,
    startedAt: e.startedAt,
    finishedAt: e.finishedAt,
    durationMs: e.durationMs,
    queueWaitMs: e.queueWaitMs,
    summary: e.summary,
    error: e.error || null,
    stats: e.stats || { totalNodes: 0, succeededNodes: 0, failedNodes: 0, skippedNodes: 0, totalRetries: 0 },
    parentExecutionId: e.parentExecutionId ? String(e.parentExecutionId) : null,
    cancelRequested: Boolean(e.cancelRequested),
    correlationId: e.correlationId || null,
  };
}

// List executions across a workspace
router.get(
  '/workspaces/:workspaceId/executions',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.EXECUTION_READ),
  asyncHandler(async (req, res) => {
    const { status, workflowId, search, limit = '50' } = req.query;
    const filter = { workspaceId: req.workspaceId };
    if (status && ['queued', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out'].includes(status)) {
      filter.status = status;
    }
    if (workflowId) {
      ensureValidObjectId(workflowId, 'Workflow');
      filter.workflowId = workflowId;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const s = search.trim();
      if (/^[a-f0-9]{24}$/i.test(s)) {
        filter._id = s;
      } else {
        filter.workflowName = { $regex: s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      }
    }

    const lim = Math.min(100, Math.max(1, Number(limit) || 50));
    const executions = await ExecutionModel.find(filter)
      .sort({ queuedAt: -1 })
      .limit(lim)
      .lean();

    res.json({ executions: executions.map(serializeExecution) });
  })
);

// List executions for a specific workflow
router.get(
  '/workflows/:workflowId/executions',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.workflowId, 'Workflow');
    const wf = await WorkflowModel.findById(req.params.workflowId).select('workspaceId');
    if (!wf) throw Errors.notFound('Workflow');
    await assertWorkspacePermission(req.user._id, wf.workspaceId, PERMISSIONS.EXECUTION_READ);

    const executions = await ExecutionModel.find({
      workspaceId: wf.workspaceId,
      workflowId: wf._id,
    })
      .sort({ queuedAt: -1 })
      .limit(50)
      .lean();

    res.json({ executions: executions.map(serializeExecution) });
  })
);

// Execution detail with node-level executions & version snapshot
router.get(
  '/executions/:executionId',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.executionId, 'Execution');
    const execution = await ExecutionModel.findById(req.params.executionId)
      .populate('workflowVersionId', 'version definition summary createdAt')
      .lean();
    if (!execution) throw Errors.notFound('Execution');
    await assertWorkspacePermission(req.user._id, execution.workspaceId, PERMISSIONS.EXECUTION_READ);

    const nodeExecutions = await NodeExecutionModel.find({
      executionId: execution._id,
      workspaceId: execution.workspaceId,
    })
      .sort({ startedAt: 1, attempt: 1 })
      .lean();

    res.json({
      execution: {
        ...serializeExecution(execution),
        triggerInput: redactSensitive(execution.triggerInput || {}),
      },
      definition: execution.workflowVersionId?.definition || null,
      nodeExecutions: nodeExecutions.map((n) => ({
        id: String(n._id),
        nodeId: n.nodeId,
        nodeType: n.nodeType,
        nodeLabel: n.nodeLabel,
        status: n.status,
        attempt: n.attempt,
        maxAttempts: n.maxAttempts,
        inputSummary: n.inputSummary,
        outputSummary: n.outputSummary,
        selectedBranch: n.selectedBranch,
        metadata: n.metadata,
        error: n.error,
        startedAt: n.startedAt,
        finishedAt: n.finishedAt,
        durationMs: n.durationMs,
      })),
    });
  })
);

// Retry / rerun execution (creates a linked execution record so audit history is intact)
router.post(
  '/executions/:executionId/retry',
  requireAuth,
  validateBody(z.object({ input: z.record(z.string(), z.any()).optional() }).optional()),
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.executionId, 'Execution');
    const original = await ExecutionModel.findById(req.params.executionId);
    if (!original) throw Errors.notFound('Execution');
    await assertWorkspacePermission(req.user._id, original.workspaceId, PERMISSIONS.EXECUTION_RETRY);

    const rerun = await ExecutionModel.create({
      workspaceId: original.workspaceId,
      workflowId: original.workflowId,
      workflowName: original.workflowName,
      workflowVersionId: original.workflowVersionId,
      versionNumber: original.versionNumber,
      triggerType: 'retry',
      triggerInput: req.body?.input ? redactSensitive(req.body.input) : original.triggerInput,
      isTestRun: original.isTestRun,
      status: 'queued',
      queuedAt: new Date(),
      parentExecutionId: original._id,
      triggeredBy: req.user._id,
      correlationId: req.id,
    });

    await enqueueExecution({
      executionId: rerun._id,
      workspaceId: rerun.workspaceId,
      correlationId: req.id,
    });

    await recordAudit({
      workspaceId: original.workspaceId,
      userId: req.user._id,
      action: 'execution.retried',
      resourceType: 'execution',
      resourceId: rerun._id,
      metadata: { parentExecutionId: String(original._id) },
      requestId: req.id,
    });

    res.status(202).json({
      executionId: String(rerun._id),
      parentExecutionId: String(original._id),
      status: rerun.status,
    });
  })
);

// Request cancellation
router.post(
  '/executions/:executionId/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.executionId, 'Execution');
    const execution = await ExecutionModel.findById(req.params.executionId);
    if (!execution) throw Errors.notFound('Execution');
    await assertWorkspacePermission(req.user._id, execution.workspaceId, PERMISSIONS.EXECUTION_CANCEL);

    if (['succeeded', 'failed', 'cancelled', 'timed_out'].includes(execution.status)) {
      return res.json({ ok: true, status: execution.status, message: 'Execution already finished.' });
    }

    execution.cancelRequested = true;
    if (execution.status === 'queued') {
      execution.status = 'cancelled';
      execution.finishedAt = new Date();
      execution.durationMs = 0;
      execution.summary = 'Cancelled while queued.';
    }
    await execution.save();

    res.json({ ok: true, status: execution.status, cancelRequested: true });
  })
);

export default router;
