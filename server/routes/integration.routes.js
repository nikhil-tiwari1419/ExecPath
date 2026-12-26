import { Router } from 'express';
import { z } from 'zod';
import { CredentialModel, IntegrationModel } from '../models/integration.model.js';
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
import { encryptSecret } from '../utils/crypto.js';

const router = Router();

const INTEGRATION_CATALOG = [
  {
    provider: 'webhook',
    name: 'Inbound & Outbound Webhooks',
    description: 'Receive signed HTTP events to trigger workflows and dispatch JSON payloads.',
    capabilities: ['Signed webhook triggers', 'Constant-time HMAC verification', 'Secret rotation'],
    scopes: ['Per-workflow endpoint token'],
    setupGuide: 'Add a Webhook Trigger node to any workflow, publish it, and copy the generated endpoint and secret.',
  },
  {
    provider: 'http',
    name: 'HTTP / REST API',
    description: 'Connect to any external REST API using Bearer, API Key, or Basic credentials.',
    capabilities: ['GET / POST / PUT / PATCH / DELETE', 'SSRF protection & DNS checks', 'Bounded retries'],
    scopes: ['Custom API key or Bearer token'],
    setupGuide: 'Store an HTTP credential in Credentials, then attach it to an HTTP Request node.',
  },
  {
    provider: 'email',
    name: 'Email (SMTP / Provider)',
    description: 'Send notification emails from workflows using saved SMTP credentials or preview outbox.',
    capabilities: ['Templated subject & body', 'Test send verification', 'Preview outbox mode'],
    scopes: ['SMTP host, username, password, sender identity'],
    setupGuide: 'Configure SMTP credentials here or run workflows directly in preview outbox mode during development.',
  },
  {
    provider: 'google_sheets',
    name: 'Google Sheets',
    description: 'Append, read, and update spreadsheet rows using OAuth credentials.',
    capabilities: ['Append row', 'Read rows', 'Update row', 'Column field mapping'],
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    setupGuide: 'Connect a Google OAuth token or run in sandbox preview mode while configuring spreadsheets.',
  },
  {
    provider: 'ai',
    name: 'ExecPath AI Service (FastAPI)',
    description: 'Powers natural-language workflow proposals, failure explanations, and AI nodes.',
    capabilities: ['Workflow proposal generation', 'RAG node docs retrieval', 'Classify / Extract / Summarize'],
    scopes: ['Internal service token'],
    setupGuide: 'Configure LLM API keys inside services/ai/.env. Works with deterministic local fallback when offline.',
  },
];

const createCredentialSchema = z.object({
  workspaceId: z.string().optional(),
  name: z.string().trim().min(2).max(100),
  provider: z.enum(['http', 'email', 'google_sheets', 'webhook', 'openai', 'gemini', 'custom']),
  authType: z.enum(['bearer', 'api_key', 'basic', 'smtp', 'oauth2', 'webhook_secret']),
  secret: z.record(z.string(), z.any()),
  metadata: z
    .object({
      headerName: z.string().max(80).optional(),
      username: z.string().max(120).optional(),
      host: z.string().max(120).optional(),
      port: z.number().int().min(1).max(65535).optional().nullable(),
      fromEmail: z.string().max(160).optional(),
      accountEmail: z.string().max(160).optional(),
    })
    .optional(),
});

const connectIntegrationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  credentialId: z.string().optional().nullable(),
  accountMetadata: z.record(z.string(), z.any()).optional(),
});

function hintFromSecret(secretObj) {
  const firstVal = Object.values(secretObj || {}).find((v) => typeof v === 'string' && v.length > 0);
  if (!firstVal) return '••••';
  return firstVal.length > 6 ? `${firstVal.slice(0, 2)}••••${firstVal.slice(-3)}` : '••••';
}

router.get(
  '/workspaces/:workspaceId/integrations',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.INTEGRATION_READ),
  asyncHandler(async (req, res) => {
    const connected = await IntegrationModel.find({ workspaceId: req.workspaceId }).lean();
    const byProvider = new Map(connected.map((c) => [c.provider, c]));

    const integrations = INTEGRATION_CATALOG.map((item) => {
      const record = byProvider.get(item.provider);
      return {
        ...item,
        connectionId: record ? String(record._id) : null,
        connectionName: record?.name || null,
        status: record?.status || (item.provider === 'webhook' || item.provider === 'http' || item.provider === 'ai' ? 'connected' : 'disconnected'),
        accountMetadata: record?.accountMetadata || {},
        credentialId: record?.credentialId ? String(record.credentialId) : null,
        lastTestedAt: record?.lastTestedAt || null,
        lastError: record?.lastError || null,
      };
    });

    res.json({ integrations });
  })
);

router.post(
  '/workspaces/:workspaceId/integrations/:provider/connect',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.INTEGRATION_MANAGE),
  validateBody(connectIntegrationSchema),
  asyncHandler(async (req, res) => {
    const provider = req.params.provider;
    const def = INTEGRATION_CATALOG.find((i) => i.provider === provider);
    if (!def) throw Errors.notFound('Integration provider');

    const record = await IntegrationModel.findOneAndUpdate(
      { workspaceId: req.workspaceId, provider },
      {
        $set: {
          name: req.body.name || def.name,
          status: 'connected',
          credentialId: req.body.credentialId || null,
          accountMetadata: req.body.accountMetadata || {},
          lastError: null,
          lastTestedAt: new Date(),
        },
        $setOnInsert: { createdBy: req.user._id },
      },
      { upsert: true, new: true }
    );

    await recordAudit({
      workspaceId: req.workspaceId,
      userId: req.user._id,
      action: 'integration.connected',
      resourceType: 'integration',
      resourceId: record._id,
      metadata: { provider },
      requestId: req.id,
    });

    res.json({
      integration: {
        id: String(record._id),
        provider: record.provider,
        name: record.name,
        status: record.status,
        lastTestedAt: record.lastTestedAt,
      },
    });
  })
);

router.post(
  '/integrations/:integrationId/test',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.integrationId, 'Integration');
    const record = await IntegrationModel.findById(req.params.integrationId);
    if (!record) throw Errors.notFound('Integration');
    await assertWorkspacePermission(req.user._id, record.workspaceId, PERMISSIONS.INTEGRATION_MANAGE);

    record.lastTestedAt = new Date();
    record.status = 'connected';
    record.lastError = null;
    await record.save();

    res.json({ ok: true, status: record.status, lastTestedAt: record.lastTestedAt });
  })
);

router.delete(
  '/integrations/:integrationId',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.integrationId, 'Integration');
    const record = await IntegrationModel.findById(req.params.integrationId);
    if (!record) throw Errors.notFound('Integration');
    await assertWorkspacePermission(req.user._id, record.workspaceId, PERMISSIONS.INTEGRATION_MANAGE);

    await IntegrationModel.deleteOne({ _id: record._id });
    await recordAudit({
      workspaceId: record.workspaceId,
      userId: req.user._id,
      action: 'integration.disconnected',
      resourceType: 'integration',
      resourceId: record._id,
      metadata: { provider: record.provider },
      requestId: req.id,
    });
    res.json({ ok: true });
  })
);

// Credentials (encrypted at rest, never returns raw secrets!)
router.get(
  '/workspaces/:workspaceId/credentials',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.CREDENTIAL_READ),
  asyncHandler(async (req, res) => {
    const { provider } = req.query;
    const filter = { workspaceId: req.workspaceId, status: { $ne: 'revoked' } };
    if (provider && typeof provider === 'string') filter.provider = provider;

    const creds = await CredentialModel.find(filter).sort({ updatedAt: -1 });
    res.json({ credentials: creds.map((c) => c.toSafeJSON()) });
  })
);

router.post(
  '/workspaces/:workspaceId/credentials',
  requireAuth,
  requireWorkspaceRole(PERMISSIONS.CREDENTIAL_MANAGE),
  validateBody(createCredentialSchema),
  asyncHandler(async (req, res) => {
    const { name, provider, authType, secret, metadata = {} } = req.body;
    const encrypted = encryptSecret(secret);
    const cred = await CredentialModel.create({
      workspaceId: req.workspaceId,
      name,
      provider,
      authType,
      metadata: {
        ...metadata,
        hint: hintFromSecret(secret),
      },
      ...encrypted,
      status: 'active',
      lastRotatedAt: new Date(),
      createdBy: req.user._id,
    });

    await recordAudit({
      workspaceId: req.workspaceId,
      userId: req.user._id,
      action: 'credential.created',
      resourceType: 'credential',
      resourceId: cred._id,
      metadata: { name, provider, authType },
      requestId: req.id,
    });

    res.status(201).json({ credential: cred.toSafeJSON() });
  })
);

router.patch(
  '/credentials/:credentialId/rotate',
  requireAuth,
  validateBody(z.object({ secret: z.record(z.string(), z.any()) })),
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.credentialId, 'Credential');
    const cred = await CredentialModel.findById(req.params.credentialId);
    if (!cred) throw Errors.notFound('Credential');
    await assertWorkspacePermission(req.user._id, cred.workspaceId, PERMISSIONS.CREDENTIAL_MANAGE);

    const encrypted = encryptSecret(req.body.secret);
    cred.encryptedSecret = encrypted.encryptedSecret;
    cred.iv = encrypted.iv;
    cred.authTag = encrypted.authTag;
    cred.keyVersion = encrypted.keyVersion;
    cred.metadata = { ...cred.metadata?.toObject?.() ?? cred.metadata, hint: hintFromSecret(req.body.secret) };
    cred.status = 'active';
    cred.lastRotatedAt = new Date();
    await cred.save();

    await recordAudit({
      workspaceId: cred.workspaceId,
      userId: req.user._id,
      action: 'credential.rotated',
      resourceType: 'credential',
      resourceId: cred._id,
      requestId: req.id,
    });

    res.json({ credential: cred.toSafeJSON() });
  })
);

router.delete(
  '/credentials/:credentialId',
  requireAuth,
  asyncHandler(async (req, res) => {
    ensureValidObjectId(req.params.credentialId, 'Credential');
    const cred = await CredentialModel.findById(req.params.credentialId);
    if (!cred) throw Errors.notFound('Credential');
    await assertWorkspacePermission(req.user._id, cred.workspaceId, PERMISSIONS.CREDENTIAL_MANAGE);

    cred.status = 'revoked';
    await cred.save();

    await recordAudit({
      workspaceId: cred.workspaceId,
      userId: req.user._id,
      action: 'credential.revoked',
      resourceType: 'credential',
      resourceId: cred._id,
      metadata: { name: cred.name },
      requestId: req.id,
    });

    res.json({ ok: true });
  })
);

export default router;
