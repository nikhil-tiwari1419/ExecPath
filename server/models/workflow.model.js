import mongoose from 'mongoose';

const workflowDefinitionSchema = new mongoose.Schema(
  {
    schemaVersion: { type: Number, default: 1 },
    nodes: { type: [mongoose.Schema.Types.Mixed], default: [] },
    edges: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    status: {
      type: String,
      enum: ['draft', 'active', 'paused', 'archived'],
      default: 'draft',
      index: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    // Optimistic concurrency revision for draft edits
    revision: {
      type: Number,
      default: 1,
    },
    draftDefinition: {
      type: workflowDefinitionSchema,
      default: () => ({ schemaVersion: 1, nodes: [], edges: [] }),
    },
    viewport: {
      x: { type: Number, default: 0 },
      y: { type: Number, default: 0 },
      zoom: { type: Number, default: 1 },
    },
    currentVersion: {
      type: Number,
      default: 0,
    },
    currentVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WorkflowVersion',
      default: null,
    },
    webhookId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    webhookSecretHash: {
      type: String,
      default: null,
      select: false,
    },
    webhookSecretPrefix: {
      type: String,
      default: null,
    },
    webhookEnabled: {
      type: Boolean,
      default: false,
    },
    lastExecutionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Execution',
      default: null,
    },
    lastExecutionStatus: {
      type: String,
      default: null,
    },
    lastExecutedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

workflowSchema.index({ workspaceId: 1, status: 1, updatedAt: -1 });

const workflowVersionSchema = new mongoose.Schema(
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
    version: {
      type: Number,
      required: true,
    },
    definition: {
      type: workflowDefinitionSchema,
      required: true,
    },
    summary: {
      type: String,
      maxlength: 300,
      default: '',
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

workflowVersionSchema.index({ workflowId: 1, version: 1 }, { unique: true });

export const WorkflowModel =
  mongoose.models.Workflow || mongoose.model('Workflow', workflowSchema);
export const WorkflowVersionModel =
  mongoose.models.WorkflowVersion || mongoose.model('WorkflowVersion', workflowVersionSchema);
