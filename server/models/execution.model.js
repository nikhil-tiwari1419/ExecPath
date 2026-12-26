import mongoose from 'mongoose';

const errorInfoSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    message: { type: String, required: true },
    nodeId: { type: String, default: null },
    isTransient: { type: Boolean, default: false },
    details: { type: mongoose.Schema.Types.Mixed, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const executionSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    workflowId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      index: true,
    },
    workflowName: {
      type: String,
      default: '',
    },
    workflowVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WorkflowVersion',
      required: true,
    },
    versionNumber: {
      type: Number,
      required: true,
    },
    triggerType: {
      type: String,
      enum: ['manual', 'test', 'webhook', 'retry', 'schedule'],
      required: true,
    },
    triggerInput: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    isTestRun: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out'],
      default: 'queued',
      index: true,
    },
    queuedAt: {
      type: Date,
      default: Date.now,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: null,
    },
    queueWaitMs: {
      type: Number,
      default: null,
    },
    summary: {
      type: String,
      default: '',
    },
    error: {
      type: errorInfoSchema,
      default: null,
    },
    stats: {
      totalNodes: { type: Number, default: 0 },
      succeededNodes: { type: Number, default: 0 },
      failedNodes: { type: Number, default: 0 },
      skippedNodes: { type: Number, default: 0 },
      totalRetries: { type: Number, default: 0 },
    },
    parentExecutionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Execution',
      default: null,
    },
    idempotencyKey: {
      type: String,
      default: null,
    },
    cancelRequested: {
      type: Boolean,
      default: false,
    },
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    correlationId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

executionSchema.index({ workspaceId: 1, workflowId: 1, queuedAt: -1 });
executionSchema.index({ workspaceId: 1, status: 1, queuedAt: -1 });
executionSchema.index(
  { workspaceId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

const nodeExecutionSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    executionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Execution',
      required: true,
      index: true,
    },
    nodeId: {
      type: String,
      required: true,
    },
    nodeType: {
      type: String,
      required: true,
    },
    nodeLabel: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'succeeded', 'failed', 'skipped', 'timed_out'],
      default: 'pending',
    },
    attempt: {
      type: Number,
      default: 1,
    },
    maxAttempts: {
      type: Number,
      default: 1,
    },
    inputSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    outputSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    selectedBranch: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    error: {
      type: errorInfoSchema,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

nodeExecutionSchema.index({ executionId: 1, nodeId: 1, attempt: 1 }, { unique: true });

export const ExecutionModel =
  mongoose.models.Execution || mongoose.model('Execution', executionSchema);
export const NodeExecutionModel =
  mongoose.models.NodeExecution || mongoose.model('NodeExecution', nodeExecutionSchema);
