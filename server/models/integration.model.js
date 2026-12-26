import mongoose from 'mongoose';

const integrationSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['webhook', 'http', 'email', 'google_sheets', 'ai'],
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: ['connected', 'disconnected', 'expired', 'needs_attention'],
      default: 'connected',
    },
    accountMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    credentialId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Credential',
      default: null,
    },
    lastTestedAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

integrationSchema.index({ workspaceId: 1, provider: 1 });

const credentialSchema = new mongoose.Schema(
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
      maxlength: 100,
    },
    provider: {
      type: String,
      enum: ['http', 'email', 'google_sheets', 'webhook', 'openai', 'gemini', 'custom'],
      required: true,
    },
    authType: {
      type: String,
      enum: ['bearer', 'api_key', 'basic', 'smtp', 'oauth2', 'webhook_secret'],
      required: true,
    },
    // Non-secret descriptive metadata safe to return to the UI
    metadata: {
      hint: { type: String, default: '' },
      headerName: { type: String, default: '' },
      username: { type: String, default: '' },
      host: { type: String, default: '' },
      port: { type: Number, default: null },
      fromEmail: { type: String, default: '' },
      accountEmail: { type: String, default: '' },
    },
    encryptedSecret: {
      type: String,
      required: true,
      select: false,
    },
    iv: {
      type: String,
      required: true,
      select: false,
    },
    authTag: {
      type: String,
      required: true,
      select: false,
    },
    keyVersion: {
      type: Number,
      required: true,
      default: 1,
    },
    status: {
      type: String,
      enum: ['active', 'revoked', 'expired'],
      default: 'active',
    },
    lastRotatedAt: {
      type: Date,
      default: Date.now,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

credentialSchema.index({ workspaceId: 1, provider: 1, status: 1 });

credentialSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: String(this._id),
    workspaceId: String(this.workspaceId),
    name: this.name,
    provider: this.provider,
    authType: this.authType,
    metadata: this.metadata,
    keyVersion: this.keyVersion,
    status: this.status,
    lastRotatedAt: this.lastRotatedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const auditEventSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      index: true,
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    resourceType: {
      type: String,
      default: '',
    },
    resourceId: {
      type: String,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    requestId: {
      type: String,
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditEventSchema.index({ workspaceId: 1, createdAt: -1 });

// Durable MongoDB-backed job queue (used automatically when REDIS_URL is not configured)
const jobQueueItemSchema = new mongoose.Schema(
  {
    queue: {
      type: String,
      default: 'workflow-executions',
      index: true,
    },
    executionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Execution',
      required: true,
      unique: true,
    },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    correlationId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['waiting', 'active', 'completed', 'failed', 'dead'],
      default: 'waiting',
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    runAfter: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lockedBy: {
      type: String,
      default: null,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

jobQueueItemSchema.index({ status: 1, runAfter: 1 });

export const IntegrationModel =
  mongoose.models.Integration || mongoose.model('Integration', integrationSchema);
export const CredentialModel =
  mongoose.models.Credential || mongoose.model('Credential', credentialSchema);
export const AuditEventModel =
  mongoose.models.AuditEvent || mongoose.model('AuditEvent', auditEventSchema);
export const JobQueueItemModel =
  mongoose.models.JobQueueItem || mongoose.model('JobQueueItem', jobQueueItemSchema);
