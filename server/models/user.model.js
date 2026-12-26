import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 40,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    isVerified: {
      type: Boolean,
      default: true,
    },
    platformRole: {
      type: String,
      enum: ['user', 'platform_admin'],
      default: 'user',
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    lastWorkspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
    },
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: String(this._id),
    username: this.username,
    email: this.email,
    isVerified: this.isVerified,
    platformRole: this.platformRole,
    jobTitle: this.jobTitle,
    lastWorkspaceId: this.lastWorkspaceId ? String(this.lastWorkspaceId) : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
export default UserModel;
