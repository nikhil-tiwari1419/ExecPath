import mongoose from 'mongoose';

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    settings: {
      timezone: { type: String, default: 'UTC' },
      maxExecutionDurationMs: { type: Number, default: 120000 },
      defaultRetries: { type: Number, default: 1, min: 0, max: 5 },
      aiEnabled: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

workspaceSchema.index({ ownerId: 1, status: 1 });
workspaceSchema.index({ slug: 1 }, { unique: true });

const workspaceMemberSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['owner', 'admin', 'editor', 'operator', 'viewer'],
      required: true,
      default: 'editor',
    },
    status: {
      type: String,
      enum: ['active', 'invited', 'removed'],
      default: 'active',
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

workspaceMemberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });

export const WorkspaceModel =
  mongoose.models.Workspace || mongoose.model('Workspace', workspaceSchema);
export const WorkspaceMemberModel =
  mongoose.models.WorkspaceMember || mongoose.model('WorkspaceMember', workspaceMemberSchema);
