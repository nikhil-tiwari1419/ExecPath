export const ROLES = {
  OWNER: 'owner',
  ADMIN: 'admin',
  EDITOR: 'editor',
  OPERATOR: 'operator',
  VIEWER: 'viewer',
};

const ROLE_RANK = {
  viewer: 1,
  operator: 2,
  editor: 3,
  admin: 4,
  owner: 5,
};

export const PERMISSIONS = {
  WORKSPACE_READ: 'workspace:read',
  WORKSPACE_UPDATE: 'workspace:update',
  WORKSPACE_DELETE: 'workspace:delete',
  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',
  WORKFLOW_READ: 'workflow:read',
  WORKFLOW_WRITE: 'workflow:write',
  WORKFLOW_DELETE: 'workflow:delete',
  WORKFLOW_PUBLISH: 'workflow:publish',
  WORKFLOW_RUN: 'workflow:run',
  EXECUTION_READ: 'execution:read',
  EXECUTION_RETRY: 'execution:retry',
  EXECUTION_CANCEL: 'execution:cancel',
  INTEGRATION_READ: 'integration:read',
  INTEGRATION_MANAGE: 'integration:manage',
  CREDENTIAL_READ: 'credential:read',
  CREDENTIAL_MANAGE: 'credential:manage',
  AUDIT_READ: 'audit:read',
  AI_USE: 'ai:use',
};

const MIN_ROLE_BY_PERMISSION = {
  [PERMISSIONS.WORKSPACE_READ]: 'viewer',
  [PERMISSIONS.WORKSPACE_UPDATE]: 'admin',
  [PERMISSIONS.WORKSPACE_DELETE]: 'owner',
  [PERMISSIONS.MEMBERS_READ]: 'viewer',
  [PERMISSIONS.MEMBERS_MANAGE]: 'admin',
  [PERMISSIONS.WORKFLOW_READ]: 'viewer',
  [PERMISSIONS.WORKFLOW_WRITE]: 'editor',
  [PERMISSIONS.WORKFLOW_DELETE]: 'admin',
  [PERMISSIONS.WORKFLOW_PUBLISH]: 'editor',
  [PERMISSIONS.WORKFLOW_RUN]: 'operator',
  [PERMISSIONS.EXECUTION_READ]: 'viewer',
  [PERMISSIONS.EXECUTION_RETRY]: 'operator',
  [PERMISSIONS.EXECUTION_CANCEL]: 'operator',
  [PERMISSIONS.INTEGRATION_READ]: 'viewer',
  [PERMISSIONS.INTEGRATION_MANAGE]: 'admin',
  [PERMISSIONS.CREDENTIAL_READ]: 'editor',
  [PERMISSIONS.CREDENTIAL_MANAGE]: 'admin',
  [PERMISSIONS.AUDIT_READ]: 'admin',
  [PERMISSIONS.AI_USE]: 'editor',
};

export function hasPermission(role, permission) {
  const rank = ROLE_RANK[role] || 0;
  const required = ROLE_RANK[MIN_ROLE_BY_PERMISSION[permission]] || 99;
  return rank >= required;
}

export function isValidRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_RANK, role);
}
