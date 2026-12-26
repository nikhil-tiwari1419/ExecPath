import config from '../config/config.js';
import { logger } from '../utils/logger.js';
import { capOutputSize, redactSensitive } from '../utils/crypto.js';
import { ExecutionModel, NodeExecutionModel } from '../models/execution.model.js';
import { WorkflowModel, WorkflowVersionModel } from '../models/workflow.model.js';
import { getNodeDefinition } from './nodeRegistry.js';
import { validateWorkflowDefinition } from './graphValidator.js';
import { buildExecutionPlan } from './planner.js';
import { buildScope } from './expression.js';
import { NODE_EXECUTORS } from './nodeExecutors.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let emitExecutionEvent = () => {};
export function setExecutionEmitter(fn) {
  emitExecutionEvent = typeof fn === 'function' ? fn : () => {};
}

function emit(workspaceId, executionId, event, payload) {
  try {
    emitExecutionEvent({
      workspaceId: String(workspaceId),
      executionId: String(executionId),
      event,
      payload: {
        executionId: String(executionId),
        timestamp: new Date().toISOString(),
        ...payload,
      },
    });
  } catch (err) {
    logger.warn({ err: err.message }, 'Socket emit failed');
  }
}

async function runWithTimeout(fn, timeoutMs, signal) {
  let timer;
  try {
    return await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const e = new Error(`Node timed out after ${timeoutMs}ms.`);
          e.code = 'NODE_TIMEOUT';
          e.isTransient = true;
          reject(e);
        }, timeoutMs);
        if (signal) {
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            const e = new Error('Execution cancelled.');
            e.code = 'EXECUTION_CANCELLED';
            e.isTransient = false;
            reject(e);
          }, { once: true });
        }
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Idempotent execution runner.
 * Guarded transition: only moves QUEUED -> RUNNING once so duplicate queue deliveries are safely ignored.
 */
export async function executeWorkflowRun(executionId) {
  const now = new Date();
  const execution = await ExecutionModel.findOneAndUpdate(
    { _id: executionId, status: 'queued' },
    {
      $set: {
        status: 'running',
        startedAt: now,
      },
    },
    { new: true }
  );

  if (!execution) {
    const existing = await ExecutionModel.findById(executionId).select('status');
    logger.info({ executionId, status: existing?.status }, 'Skipping execution (already claimed or missing)');
    return { skipped: true };
  }

  const queueWaitMs = Math.max(0, now.getTime() - new Date(execution.queuedAt).getTime());
  execution.queueWaitMs = queueWaitMs;
  await execution.save();

  emit(execution.workspaceId, execution._id, 'execution:started', {
    status: 'running',
    workflowId: String(execution.workflowId),
    queueWaitMs,
  });

  const versionDoc = await WorkflowVersionModel.findOne({
    _id: execution.workflowVersionId,
    workspaceId: execution.workspaceId,
  });

  if (!versionDoc) {
    return finalizeExecution(execution, 'failed', {
      code: 'VERSION_NOT_FOUND',
      message: 'Immutable workflow version snapshot could not be found.',
      isTransient: false,
    }, { totalNodes: 0, succeededNodes: 0, failedNodes: 0, skippedNodes: 0, totalRetries: 0 });
  }

  const definition = versionDoc.definition;
  const validation = validateWorkflowDefinition(definition, { requireTrigger: true });
  if (!validation.valid) {
    return finalizeExecution(execution, 'failed', {
      code: 'WORKFLOW_VALIDATION_FAILED',
      message: validation.errors[0]?.message || 'Workflow failed validation before execution.',
      details: validation.errors,
      isTransient: false,
    }, { totalNodes: definition.nodes?.length || 0, succeededNodes: 0, failedNodes: 0, skippedNodes: 0, totalRetries: 0 });
  }

  const plan = buildExecutionPlan(definition);
  const triggerInput = redactSensitive(execution.triggerInput || {});
  const nodeOutputs = {};
  const nodeStatuses = new Map();
  const nodeSelectedBranch = new Map();
  const stats = {
    totalNodes: plan.order.length,
    succeededNodes: 0,
    failedNodes: 0,
    skippedNodes: 0,
    totalRetries: 0,
  };

  let lastOutput = triggerInput;
  const overallDeadline = Date.now() + config.MAX_EXECUTION_DURATION_MS;
  const execAbortController = new AbortController();

  for (const nodeId of plan.order) {
    // Check deadline
    if (Date.now() > overallDeadline) {
      execAbortController.abort();
      return finalizeExecution(execution, 'timed_out', {
        code: 'EXECUTION_TIMEOUT',
        message: `Execution exceeded maximum duration (${config.MAX_EXECUTION_DURATION_MS}ms).`,
        nodeId,
        isTransient: true,
      }, stats);
    }

    // Check cancellation flag persisted by API
    const freshExec = await ExecutionModel.findById(execution._id).select('cancelRequested');
    if (freshExec?.cancelRequested) {
      execAbortController.abort();
      return finalizeExecution(execution, 'cancelled', {
        code: 'EXECUTION_CANCELLED',
        message: 'Execution was cancelled by user request.',
        nodeId,
        isTransient: false,
      }, stats);
    }

    const node = plan.nodeMap.get(nodeId);
    const def = getNodeDefinition(node.type);
    const nodeLabel = node.config?.label || def?.displayName || node.type;
    const incoming = plan.incomingEdges.get(nodeId) || [];

    // Determine branch eligibility:
    // - Triggers are always eligible.
    // - Non-triggers require at least one incoming edge whose source succeeded AND matches sourceHandle (if branched).
    let eligible = Boolean(def?.isTrigger);
    let activeInput = triggerInput;

    if (!eligible && incoming.length > 0) {
      for (const edge of incoming) {
        const srcStatus = nodeStatuses.get(edge.source);
        if (srcStatus !== 'succeeded') continue;
        const selectedBranch = nodeSelectedBranch.get(edge.source);
        if (selectedBranch === '__halt__') continue;
        if (selectedBranch && edge.sourceHandle && edge.sourceHandle !== selectedBranch) continue;
        eligible = true;
        activeInput = nodeOutputs[edge.source] ?? activeInput;
      }
    }

    if (!eligible) {
      nodeStatuses.set(nodeId, 'skipped');
      stats.skippedNodes++;
      await NodeExecutionModel.create({
        workspaceId: execution.workspaceId,
        executionId: execution._id,
        nodeId,
        nodeType: node.type,
        nodeLabel,
        status: 'skipped',
        attempt: 1,
        maxAttempts: 1,
        inputSummary: null,
        outputSummary: null,
        startedAt: new Date(),
        finishedAt: new Date(),
        durationMs: 0,
      });
      emit(execution.workspaceId, execution._id, 'node:skipped', {
        nodeId,
        nodeType: node.type,
        nodeLabel,
        status: 'skipped',
      });
      continue;
    }

    const executor = NODE_EXECUTORS[node.type];
    if (!executor) {
      return finalizeExecution(execution, 'failed', {
        code: 'EXECUTOR_NOT_FOUND',
        message: `No registered executor for node type "${node.type}".`,
        nodeId,
        isTransient: false,
      }, stats);
    }

    // Retry policy: only retryable nodes and safe methods
    const methodUpper = String(node.config?.method || 'GET').toUpperCase();
    const isHttpSafe = node.type !== 'http_request' || ['GET', 'PUT', 'DELETE', 'HEAD'].includes(methodUpper);
    const configuredRetries = Number(node.config?.retries ?? def.defaultRetries ?? 0);
    const maxAttempts = def.retryable && isHttpSafe ? Math.min(4, Math.max(1, configuredRetries + 1)) : 1;
    const timeoutMs = Math.min(
      Number(node.config?.timeoutMs ?? def.defaultTimeoutMs ?? 15000),
      config.MAX_NODE_TIMEOUT_MS
    );

    const scope = buildScope({
      executionId: execution._id,
      workflowId: execution.workflowId,
      versionNumber: execution.versionNumber,
      triggerInput,
      nodeOutputs,
      lastOutput: activeInput,
    });

    let nodeSucceeded = false;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (attempt > 1) stats.totalRetries++;
      const nodeStart = new Date();
      const inputSummary = capOutputSize(activeInput);

      const nodeRecord = await NodeExecutionModel.create({
        workspaceId: execution.workspaceId,
        executionId: execution._id,
        nodeId,
        nodeType: node.type,
        nodeLabel,
        status: 'running',
        attempt,
        maxAttempts,
        inputSummary,
        startedAt: nodeStart,
      });

      emit(execution.workspaceId, execution._id, 'node:started', {
        nodeId,
        nodeType: node.type,
        nodeLabel,
        status: 'running',
        attempt,
        maxAttempts,
      });

      try {
        const result = await runWithTimeout(
          () =>
            executor({
              config: node.config || {},
              inputData: activeInput,
              scope,
              context: {
                executionId: String(execution._id),
                workflowId: String(execution.workflowId),
                versionNumber: execution.versionNumber,
                workspaceId: String(execution.workspaceId),
                signal: execAbortController.signal,
              },
            }),
          timeoutMs,
          execAbortController.signal
        );

        const finished = new Date();
        const durationMs = finished.getTime() - nodeStart.getTime();
        const safeOutput = capOutputSize(result?.output ?? {});

        nodeRecord.status = 'succeeded';
        nodeRecord.outputSummary = safeOutput;
        nodeRecord.selectedBranch = result?.selectedBranch || null;
        nodeRecord.metadata = redactSensitive(result?.metadata || null);
        nodeRecord.finishedAt = finished;
        nodeRecord.durationMs = durationMs;
        await nodeRecord.save();

        nodeOutputs[nodeId] = safeOutput;
        lastOutput = safeOutput;
        nodeStatuses.set(nodeId, 'succeeded');
        if (result?.selectedBranch) {
          nodeSelectedBranch.set(nodeId, result.selectedBranch);
        }
        stats.succeededNodes++;
        nodeSucceeded = true;

        emit(execution.workspaceId, execution._id, 'node:succeeded', {
          nodeId,
          nodeType: node.type,
          nodeLabel,
          status: 'succeeded',
          attempt,
          durationMs,
          selectedBranch: result?.selectedBranch || null,
        });
        break;
      } catch (err) {
        const finished = new Date();
        const durationMs = finished.getTime() - nodeStart.getTime();
        const isTransient = Boolean(err.isTransient);
        const safeError = {
          code: err.code || 'NODE_EXECUTION_ERROR',
          message: err.message || 'Node execution failed.',
          nodeId,
          isTransient,
          details: err.details ? redactSensitive(err.details) : null,
          timestamp: finished,
        };

        nodeRecord.status = err.code === 'NODE_TIMEOUT' ? 'timed_out' : 'failed';
        nodeRecord.error = safeError;
        nodeRecord.finishedAt = finished;
        nodeRecord.durationMs = durationMs;
        await nodeRecord.save();

        lastError = safeError;

        if (isTransient && attempt < maxAttempts) {
          const backoffMs = Math.min(4000, 350 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 150);
          logger.warn({ executionId: String(execution._id), nodeId, attempt, backoffMs }, 'Retrying transient node failure');
          await sleep(backoffMs);
          continue;
        }

        emit(execution.workspaceId, execution._id, 'node:failed', {
          nodeId,
          nodeType: node.type,
          nodeLabel,
          status: nodeRecord.status,
          attempt,
          durationMs,
          error: { code: safeError.code, message: safeError.message, isTransient },
        });
        break;
      }
    }

    if (!nodeSucceeded) {
      nodeStatuses.set(nodeId, 'failed');
      stats.failedNodes++;
      const finalStatus = lastError?.code === 'NODE_TIMEOUT' ? 'timed_out' : 'failed';
      return finalizeExecution(execution, finalStatus, lastError, stats);
    }
  }

  return finalizeExecution(execution, 'succeeded', null, stats);
}

async function finalizeExecution(execution, status, error, stats) {
  const finishedAt = new Date();
  const startedAt = execution.startedAt ? new Date(execution.startedAt) : finishedAt;
  const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());

  let summary = '';
  if (status === 'succeeded') {
    summary = `Completed ${stats.succeededNodes} node${stats.succeededNodes === 1 ? '' : 's'}${stats.skippedNodes > 0 ? ` (${stats.skippedNodes} skipped)` : ''} in ${durationMs}ms.`;
  } else if (status === 'cancelled') {
    summary = `Cancelled after ${stats.succeededNodes} completed node(s).`;
  } else if (status === 'timed_out') {
    summary = error?.message || 'Execution timed out.';
  } else {
    summary = error?.message || 'Execution failed.';
  }

  execution.status = status;
  execution.finishedAt = finishedAt;
  execution.durationMs = durationMs;
  execution.error = error;
  execution.stats = stats;
  execution.summary = summary;
  await execution.save();

  await WorkflowModel.findByIdAndUpdate(execution.workflowId, {
    $set: {
      lastExecutionId: execution._id,
      lastExecutionStatus: status,
      lastExecutedAt: finishedAt,
    },
  });

  const eventName =
    status === 'succeeded'
      ? 'execution:succeeded'
      : status === 'cancelled'
      ? 'execution:cancelled'
      : 'execution:failed';

  emit(execution.workspaceId, execution._id, eventName, {
    status,
    workflowId: String(execution.workflowId),
    durationMs,
    summary,
    stats,
    error: error ? { code: error.code, message: error.message, nodeId: error.nodeId } : null,
  });

  return { status, durationMs, summary, stats };
}
