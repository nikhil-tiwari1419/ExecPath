export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'operator' | 'viewer';

export type WorkflowStatus = 'draft' | 'active' | 'paused' | 'archived';

export type ExecutionStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'timed_out';

export type NodeExecutionStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped' | 'timed_out';

export interface User {
  id: string;
  username: string;
  email: string;
  isVerified: boolean;
  jobTitle?: string;
  lastWorkspaceId?: string | null;
  createdAt?: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  status: 'active' | 'archived';
  role: WorkspaceRole;
  settings?: {
    timezone: string;
    maxExecutionDurationMs: number;
    defaultRetries: number;
    aiEnabled: boolean;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowNodeDefinition {
  id: string;
  type: string;
  version: number;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface WorkflowEdgeDefinition {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
}

export interface WorkflowDefinition {
  schemaVersion: number;
  nodes: WorkflowNodeDefinition[];
  edges: WorkflowEdgeDefinition[];
}

export interface ValidationIssue {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
  field?: string;
  nodeIds?: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    triggerCount: number;
  };
}

export interface Workflow {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  status: WorkflowStatus;
  tags: string[];
  revision: number;
  draftDefinition: WorkflowDefinition;
  viewport: { x: number; y: number; zoom: number };
  currentVersion: number;
  currentVersionId: string | null;
  webhookId: string | null;
  webhookUrl: string | null;
  webhookSecretPrefix: string | null;
  webhookEnabled: boolean;
  lastExecutionId: string | null;
  lastExecutionStatus: ExecutionStatus | null;
  lastExecutedAt: string | null;
  createdBy: string | { id: string; username: string };
  updatedAt: string;
  createdAt: string;
}

export interface NodeConfigField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'textarea'
    | 'json'
    | 'number'
    | 'boolean'
    | 'select'
    | 'credential'
    | 'key_value_list'
    | 'validation_rules'
    | 'conditions';
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
  provider?: string;
}

export interface NodeCatalogEntry {
  type: string;
  version: number;
  category: 'trigger' | 'data' | 'logic' | 'action' | 'ai';
  displayName: string;
  description: string;
  icon: string;
  color: string;
  isTrigger: boolean;
  retryable: boolean;
  defaultTimeoutMs: number;
  defaultRetries: number;
  inputs: { id: string; label: string }[];
  outputs: { id: string; label: string }[];
  credentialProvider: string | null;
  defaultConfig: Record<string, unknown>;
  configFields: NodeConfigField[];
  docs: string;
  example: Record<string, unknown>;
}

export interface ExecutionError {
  code: string;
  message: string;
  nodeId?: string | null;
  isTransient?: boolean;
  details?: unknown;
  timestamp?: string;
}

export interface Execution {
  id: string;
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  workflowVersionId: string;
  versionNumber: number;
  triggerType: 'manual' | 'test' | 'webhook' | 'retry' | 'schedule';
  triggerInput?: Record<string, unknown>;
  isTestRun: boolean;
  status: ExecutionStatus;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  queueWaitMs: number | null;
  summary: string;
  error: ExecutionError | null;
  stats: {
    totalNodes: number;
    succeededNodes: number;
    failedNodes: number;
    skippedNodes: number;
    totalRetries: number;
  };
  parentExecutionId: string | null;
  cancelRequested: boolean;
}

export interface NodeExecution {
  id: string;
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  status: NodeExecutionStatus;
  attempt: number;
  maxAttempts: number;
  inputSummary: Record<string, unknown> | null;
  outputSummary: Record<string, unknown> | null;
  selectedBranch: string | null;
  metadata: Record<string, unknown> | null;
  error: ExecutionError | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
}

export interface CredentialMeta {
  id: string;
  workspaceId: string;
  name: string;
  provider: string;
  authType: string;
  metadata: {
    hint?: string;
    headerName?: string;
    username?: string;
    host?: string;
    port?: number | null;
    fromEmail?: string;
    accountEmail?: string;
  };
  keyVersion: number;
  status: 'active' | 'revoked' | 'expired';
  lastRotatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationItem {
  provider: string;
  name: string;
  description: string;
  capabilities: string[];
  scopes: string[];
  setupGuide: string;
  connectionId: string | null;
  connectionName: string | null;
  status: 'connected' | 'disconnected' | 'expired' | 'needs_attention';
  lastTestedAt: string | null;
  lastError: string | null;
}

export interface AiWorkflowProposal {
  name: string;
  description: string;
  definition: WorkflowDefinition;
  assumptions: string[];
  warnings: string[];
  questions: string[];
  sources: { source: string; title: string }[];
  provider: string;
  model?: string;
  validation: ValidationResult;
  requiresApproval: boolean;
}

export interface AiFailureExplanation {
  summary: string;
  failedNodeId: string | null;
  facts: string[];
  hypothesis: string;
  suggestions: string[];
  sources?: { source: string; title: string }[];
  provider: string;
  note?: string;
}
