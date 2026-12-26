import { Router } from 'express';

const router = Router();

const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'ExecPath API',
    version: '1.0.0',
    description: 'Visual workflow automation API — workspaces, versioned DAG workflows, background execution engine, integrations, encrypted credentials, webhooks, and AI assistance.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/auth/register': { post: { summary: 'Register a new user and default workspace', tags: ['Auth'] } },
    '/auth/login': { post: { summary: 'Sign in with email and password', tags: ['Auth'] } },
    '/auth/logout': { post: { summary: 'Sign out and clear session cookies', tags: ['Auth'] } },
    '/auth/refresh': { post: { summary: 'Refresh access token', tags: ['Auth'] } },
    '/users/me': { get: { summary: 'Get current user profile', tags: ['Users'] }, patch: { summary: 'Update profile', tags: ['Users'] } },
    '/workspaces': { get: { summary: 'List authorized workspaces', tags: ['Workspaces'] }, post: { summary: 'Create workspace', tags: ['Workspaces'] } },
    '/workspaces/{workspaceId}/stats': { get: { summary: 'Dashboard execution statistics', tags: ['Workspaces'] } },
    '/workspaces/{workspaceId}/members': { get: { summary: 'List workspace members', tags: ['Workspaces'] } },
    '/workspaces/{workspaceId}/workflows': { get: { summary: 'List workflows', tags: ['Workflows'] }, post: { summary: 'Create workflow', tags: ['Workflows'] } },
    '/workflows/{workflowId}': { get: { summary: 'Get workflow', tags: ['Workflows'] }, patch: { summary: 'Save draft with optimistic concurrency', tags: ['Workflows'] }, delete: { summary: 'Delete workflow', tags: ['Workflows'] } },
    '/workflows/{workflowId}/publish': { post: { summary: 'Validate and publish immutable version', tags: ['Workflows'] } },
    '/workflows/{workflowId}/runs': { post: { summary: 'Queue manual or test execution', tags: ['Executions'] } },
    '/workflows/validate': { post: { summary: 'Validate workflow DAG definition', tags: ['Workflows'] } },
    '/nodes': { get: { summary: 'Get allow-listed node registry catalog', tags: ['Workflows'] } },
    '/executions/{executionId}': { get: { summary: 'Get execution and node logs', tags: ['Executions'] } },
    '/executions/{executionId}/retry': { post: { summary: 'Retry execution', tags: ['Executions'] } },
    '/executions/{executionId}/cancel': { post: { summary: 'Request execution cancellation', tags: ['Executions'] } },
    '/webhooks/{webhookId}/trigger': { post: { summary: 'Signed inbound webhook trigger', tags: ['Webhooks'] } },
    '/workspaces/{workspaceId}/integrations': { get: { summary: 'List integration catalog and connection status', tags: ['Integrations'] } },
    '/workspaces/{workspaceId}/credentials': { get: { summary: 'List credential metadata (secrets never returned)', tags: ['Credentials'] }, post: { summary: 'Create AES-256-GCM encrypted credential', tags: ['Credentials'] } },
    '/ai/workflows/generate': { post: { summary: 'Generate schema-validated workflow proposal', tags: ['AI'] } },
    '/ai/nodes/recommend': { post: { summary: 'Recommend nodes for goal', tags: ['AI'] } },
    '/ai/executions/{executionId}/explain': { post: { summary: 'Explain execution failure from redacted logs', tags: ['AI'] } },
  },
};

router.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

export default router;
