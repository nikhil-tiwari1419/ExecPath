import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { UserModel } from '../models/user.model.js';
import { WorkspaceModel, WorkspaceMemberModel } from '../models/workspace.model.js';
import { WorkflowModel } from '../models/workflow.model.js';
import { ExecutionModel } from '../models/execution.model.js';
import { AuditEventModel } from '../models/integration.model.js';
import { asyncHandler, recordAudit, requireAuth, requireWorkspaceRole, validateBody } from '../middleware/auth.js';
import { PERMISSIONS } from '../utils/permissions.js';
import { Errors } from '../utils/errors.js';

const router = Router();

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional().default(''),
  timezone: z.string().trim().max(60).optional().default('UTC'),
});

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(400).optional(),
  status: z.enum(['active', 'archived']).optional(),
  settings: z
    .object({
      timezone: z.string().max(60).optional(),
      maxExecutionDurationMs: z.number().int().min(5000).max(300000).optional(),
      defaultRetries: z.number().int().min(0).max(5).optional(),
      aiEnabled: z.boolean().optional(),
    })
    .optional(),
});

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(['admin', 'editor', 'operator', 'viewer']).default('editor'),
});

const updateMemberSchema = z.object({
  role: z.enum(['admin', 'editor', 'operator', 'viewer']),
});

function serializeWorkspace(ws, role) {
  return {
    id: String(ws._id),
    name: ws.name,
    slug: ws.slug,
    description: ws.description,
    ownerId: String(ws.ownerId),
    status: ws.status,
    settings: ws.settings,
    role,
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt,
  };
}

router.get(
  '/workspaces',
  requireAuth,
  asyncHandler(async (req, res) => {
    const memberships = await WorkspaceMemberModel.find({
      userId: req.user._id,
      status: 'active',
    }).lean();

    const wsIds = memberships.map((m) => m.workspaceId);
    const roleMap = new Map(memberships.map((m) => [String(m.workspaceId), m.role]));
    const workspaces = await WorkspaceModel.find({ _id: { $in: wsIds } })
      .sort({ updatedAt: -1 })
      .lean();

    res.json({
      workspaces: workspaces.map((ws) => serializeWorkspace(ws, roleMap.get(String(ws._id)) || 'viewer')),
    });
  })
);

router.post(
  '/workspaces',
  requireAuth,
  validateBody(createWorkspaceSchema),
  asyncHandler(async (req, res) => {
    const { name, description, timezone } = req.body;
    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

    const workspace = await WorkspaceModel.create({
      name,
      slug,
      description,
      ownerId: req.user._id,
      settings: { timezone },
    });

    await WorkspaceMemberModel.create({
      workspaceId: workspace._id,
      userId: req.user._id,
      role: 'owner',
      status: 'active',
    });

    req.user.lastWorkspaceId = workspace._id;
    await req.user.save();

    await recordAudit({
      workspaceId: workspace._id,
      userId: req.user._id,
      action: 'workspace.created',
      resourceType: 'workspace',
      resourceId: workspace._id,
      metadata: { name },
      requestId: req.id,
    });

    res.status(201).json({ workspace: serializeWorkspace(workspace, 'owner') });
  })
);

router.get(
  '/workspaces/:workspaceId',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKSPACE_READ),
  asyncHandler(async (req, res) => {
    const ws = await WorkspaceModel.findById(req.workspaceId).lean();
    if (!ws) throw Errors.notFound('Workspace');
    res.json({ workspace: serializeWorkspace(ws, req.workspaceRole) });
  })
);

router.patch(
  '/workspaces/:workspaceId',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKSPACE_UPDATE),
  validateBody(updateWorkspaceSchema),
  asyncHandler(async (req, res) => {
    const ws = await WorkspaceModel.findById(req.workspaceId);
    if (!ws) throw Errors.notFound('Workspace');
    if (req.body.name !== undefined) ws.name = req.body.name;
    if (req.body.description !== undefined) ws.description = req.body.description;
    if (req.body.status !== undefined) {
      ws.status = req.body.status;
      if (req.body.status === 'archived') {
        await WorkflowModel.updateMany(
          { workspaceId: ws._id, status: 'active' },
          { $set: { status: 'paused', webhookEnabled: false } }
        );
      }
    }
    if (req.body.settings) {
      ws.settings = { ...ws.settings?.toObject?.() ?? ws.settings, ...req.body.settings };
    }
    await ws.save();
    await recordAudit({
      workspaceId: ws._id,
      userId: req.user._id,
      action: 'workspace.updated',
      resourceType: 'workspace',
      resourceId: ws._id,
      requestId: req.id,
    });
    res.json({ workspace: serializeWorkspace(ws, req.workspaceRole) });
  })
);

router.delete(
  '/workspaces/:workspaceId',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKSPACE_DELETE),
  asyncHandler(async (req, res) => {
    await WorkflowModel.updateMany(
      { workspaceId: req.workspaceId },
      { $set: { status: 'archived', webhookEnabled: false } }
    );
    await WorkspaceModel.findByIdAndUpdate(req.workspaceId, { $set: { status: 'archived' } });
    await recordAudit({
      workspaceId: req.workspaceId,
      userId: req.user._id,
      action: 'workspace.archived',
      resourceType: 'workspace',
      resourceId: req.workspaceId,
      requestId: req.id,
    });
    res.json({ ok: true });
  })
);

router.get(
  '/workspaces/:workspaceId/members',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.MEMBERS_READ),
  asyncHandler(async (req, res) => {
    const members = await WorkspaceMemberModel.find({
      workspaceId: req.workspaceId,
      status: { $ne: 'removed' },
    })
      .populate('userId', 'username email jobTitle')
      .sort({ createdAt: 1 })
      .lean();

    res.json({
      members: members.map((m) => ({
        id: String(m._id),
        userId: String(m.userId?._id || m.userId),
        username: m.userId?.username || 'Unknown',
        email: m.userId?.email || '',
        jobTitle: m.userId?.jobTitle || '',
        role: m.role,
        status: m.status,
        joinedAt: m.createdAt,
      })),
    });
  })
);

router.post(
  '/workspaces/:workspaceId/invitations',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.MEMBERS_MANAGE),
  validateBody(inviteSchema),
  asyncHandler(async (req, res) => {
    const { email, role } = req.body;
    const targetUser = await UserModel.findOne({ email, status: 'active' });
    if (!targetUser) {
      throw Errors.badRequest(
        'USER_NOT_FOUND',
        'No registered ExecPath account found with that email. Ask them to sign up first.'
      );
    }

    const existing = await WorkspaceMemberModel.findOne({
      workspaceId: req.workspaceId,
      userId: targetUser._id,
    });
    if (existing && existing.status === 'active') {
      throw Errors.conflict('ALREADY_MEMBER', 'This user is already a member of the workspace.');
    }

    const member = existing
      ? Object.assign(existing, { role, status: 'active', invitedBy: req.user._id })
      : new WorkspaceMemberModel({
          workspaceId: req.workspaceId,
          userId: targetUser._id,
          role,
          status: 'active',
          invitedBy: req.user._id,
        });
    await member.save();

    await recordAudit({
      workspaceId: req.workspaceId,
      userId: req.user._id,
      action: 'member.added',
      resourceType: 'member',
      resourceId: member._id,
      metadata: { email, role },
      requestId: req.id,
    });

    res.status(201).json({
      member: {
        id: String(member._id),
        userId: String(targetUser._id),
        username: targetUser.username,
        email: targetUser.email,
        role: member.role,
        status: member.status,
      },
    });
  })
);

router.patch(
  '/workspaces/:workspaceId/members/:memberId',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.MEMBERS_MANAGE),
  validateBody(updateMemberSchema),
  asyncHandler(async (req, res) => {
    const member = await WorkspaceMemberModel.findOne({
      _id: req.params.memberId,
      workspaceId: req.workspaceId,
    });
    if (!member) throw Errors.notFound('Member');
    if (member.role === 'owner') {
      throw Errors.forbidden('Workspace owner role cannot be modified here.');
    }
    member.role = req.body.role;
    await member.save();
    res.json({ member: { id: String(member._id), role: member.role, status: member.status } });
  })
);

router.delete(
  '/workspaces/:workspaceId/members/:memberId',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.MEMBERS_MANAGE),
  asyncHandler(async (req, res) => {
    const member = await WorkspaceMemberModel.findOne({
      _id: req.params.memberId,
      workspaceId: req.workspaceId,
    });
    if (!member) throw Errors.notFound('Member');
    if (member.role === 'owner') {
      throw Errors.forbidden('Workspace owner cannot be removed.');
    }
    member.status = 'removed';
    await member.save();
    res.json({ ok: true });
  })
);

router.get(
  '/workspaces/:workspaceId/stats',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.WORKSPACE_READ),
  asyncHandler(async (req, res) => {
    const range = req.query.range || '7d';
    const msMap = { '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 };
    const windowMs = msMap[range] || msMap['7d'];
    const since = new Date(Date.now() - windowMs);
    const wsObjId = new mongoose.Types.ObjectId(req.workspaceId);

    const [workflowCounts, execCounts, durationAgg, recentExecutions, failingAgg, dailyAgg] =
      await Promise.all([
        WorkflowModel.aggregate([
          { $match: { workspaceId: wsObjId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        ExecutionModel.aggregate([
          { $match: { workspaceId: wsObjId, queuedAt: { $gte: since } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        ExecutionModel.aggregate([
          { $match: { workspaceId: wsObjId, queuedAt: { $gte: since }, durationMs: { $ne: null } } },
          {
            $group: {
              _id: null,
              avgDurationMs: { $avg: '$durationMs' },
              maxDurationMs: { $max: '$durationMs' },
              avgQueueWaitMs: { $avg: '$queueWaitMs' },
            },
          },
        ]),
        ExecutionModel.find({ workspaceId: wsObjId })
          .sort({ queuedAt: -1 })
          .limit(8)
          .select('workflowId workflowName versionNumber triggerType status durationMs queuedAt summary error')
          .lean(),
        ExecutionModel.aggregate([
          { $match: { workspaceId: wsObjId, queuedAt: { $gte: since }, status: { $in: ['failed', 'timed_out'] } } },
          { $group: { _id: { workflowId: '$workflowId', workflowName: '$workflowName' }, failures: { $sum: 1 } } },
          { $sort: { failures: -1 } },
          { $limit: 5 },
        ]),
        ExecutionModel.aggregate([
          { $match: { workspaceId: wsObjId, queuedAt: { $gte: since } } },
          {
            $group: {
              _id: {
                day: { $dateToString: { format: range === '24h' ? '%H:00' : '%Y-%m-%d', date: '$queuedAt' } },
                status: '$status',
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { '_id.day': 1 } },
        ]),
      ]);

    const wfByStatus = { draft: 0, active: 0, paused: 0, archived: 0 };
    for (const row of workflowCounts) {
      if (row._id in wfByStatus) wfByStatus[row._id] = row.count;
    }
    const totalWorkflows = wfByStatus.draft + wfByStatus.active + wfByStatus.paused + wfByStatus.archived;

    const exByStatus = { queued: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0, timed_out: 0 };
    for (const row of execCounts) {
      if (row._id in exByStatus) exByStatus[row._id] = row.count;
    }
    const totalExecutions = Object.values(exByStatus).reduce((a, b) => a + b, 0);
    const completed = exByStatus.succeeded + exByStatus.failed + exByStatus.timed_out;
    const successRate = completed > 0 ? Math.round((exByStatus.succeeded / completed) * 1000) / 10 : null;

    // Shape time-series for Recharts
    const bucketMap = new Map();
    for (const row of dailyAgg) {
      const label = row._id.day;
      if (!bucketMap.has(label)) {
        bucketMap.set(label, { label, succeeded: 0, failed: 0, other: 0 });
      }
      const entry = bucketMap.get(label);
      if (row._id.status === 'succeeded') entry.succeeded += row.count;
      else if (row._id.status === 'failed' || row._id.status === 'timed_out') entry.failed += row.count;
      else entry.other += row.count;
    }

    res.json({
      range,
      workflows: { total: totalWorkflows, ...wfByStatus },
      executions: {
        total: totalExecutions,
        ...exByStatus,
        successRate,
        avgDurationMs: Math.round(durationAgg[0]?.avgDurationMs || 0),
        maxDurationMs: Math.round(durationAgg[0]?.maxDurationMs || 0),
        avgQueueWaitMs: Math.round(durationAgg[0]?.avgQueueWaitMs || 0),
      },
      timeSeries: Array.from(bucketMap.values()),
      failingWorkflows: failingAgg.map((f) => ({
        workflowId: String(f._id.workflowId),
        workflowName: f._id.workflowName || 'Untitled Workflow',
        failures: f.failures,
      })),
      recentExecutions: recentExecutions.map((e) => ({
        id: String(e._id),
        workflowId: String(e.workflowId),
        workflowName: e.workflowName || 'Untitled Workflow',
        versionNumber: e.versionNumber,
        triggerType: e.triggerType,
        status: e.status,
        durationMs: e.durationMs,
        queuedAt: e.queuedAt,
        summary: e.summary,
        errorCode: e.error?.code || null,
      })),
    });
  })
);

router.get(
  '/workspaces/:workspaceId/audit',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.AUDIT_READ),
  asyncHandler(async (req, res) => {
    const events = await AuditEventModel.find({ workspaceId: req.workspaceId })
      .populate('userId', 'username email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({
      events: events.map((ev) => ({
        id: String(ev._id),
        action: ev.action,
        resourceType: ev.resourceType,
        resourceId: ev.resourceId,
        metadata: ev.metadata,
        requestId: ev.requestId,
        actor: ev.userId ? { username: ev.userId.username, email: ev.userId.email } : null,
        createdAt: ev.createdAt,
      })),
    });
  })
);

export default router;
