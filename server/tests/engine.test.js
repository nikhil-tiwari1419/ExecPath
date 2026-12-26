import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkflowDefinition } from '../engine/graphValidator.js';
import { buildExecutionPlan } from '../engine/planner.js';
import { buildScope, evaluateCondition, resolvePath, resolveValue } from '../engine/expression.js';
import { encryptSecret, decryptSecret, redactSensitive, verifyHmacSignature } from '../utils/crypto.js';
import { assertSafeOutboundUrl, isBlockedIp } from '../utils/ssrf.js';
import { hasPermission, PERMISSIONS } from '../utils/permissions.js';

describe('Graph Validator', () => {
  it('accepts a valid linear DAG with trigger and actions', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [
        { id: 't1', type: 'manual_trigger', version: 1, position: { x: 0, y: 0 }, config: {} },
        { id: 's1', type: 'set_data', version: 1, position: { x: 200, y: 0 }, config: { mappings: [{ key: 'email', value: '{{trigger.email}}' }] } },
        { id: 'e1', type: 'send_email', version: 1, position: { x: 400, y: 0 }, config: { to: 'a@b.com', subject: 'Hi', body: 'Hello' } },
      ],
      edges: [
        { id: 'edge1', source: 't1', target: 's1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'edge2', source: 's1', target: 'e1', sourceHandle: 'out', targetHandle: 'in' },
      ],
    });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
  });

  it('rejects cycles in the DAG', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [
        { id: 't1', type: 'manual_trigger', version: 1, position: { x: 0, y: 0 }, config: {} },
        { id: 'a', type: 'set_data', version: 1, position: { x: 200, y: 0 }, config: { mappings: [] } },
        { id: 'b', type: 'set_data', version: 1, position: { x: 400, y: 0 }, config: { mappings: [] } },
      ],
      edges: [
        { id: 'e1', source: 't1', target: 'a', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e2', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e3', source: 'b', target: 'a', sourceHandle: 'out', targetHandle: 'in' },
      ],
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.code === 'CYCLE_DETECTED'));
  });

  it('rejects unknown node types', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [
        { id: 't1', type: 'manual_trigger', version: 1, position: { x: 0, y: 0 }, config: {} },
        { id: 'x1', type: 'eval_arbitrary_js', version: 1, position: { x: 200, y: 0 }, config: {} },
      ],
      edges: [{ id: 'e1', source: 't1', target: 'x1' }],
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.code === 'UNKNOWN_NODE_TYPE'));
  });

  it('rejects missing trigger node', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [{ id: 's1', type: 'set_data', version: 1, position: { x: 0, y: 0 }, config: { mappings: [] } }],
      edges: [],
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.code === 'MISSING_TRIGGER'));
  });

  it('warns about disconnected nodes', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [
        { id: 't1', type: 'manual_trigger', version: 1, position: { x: 0, y: 0 }, config: {} },
        { id: 's1', type: 'set_data', version: 1, position: { x: 300, y: 200 }, config: { mappings: [] } },
      ],
      edges: [],
    });
    assert.equal(res.valid, true);
    assert.ok(res.warnings.some((w) => w.code === 'DISCONNECTED_NODE'));
  });

  it('rejects invalid handles on If/Else node', () => {
    const res = validateWorkflowDefinition({
      schemaVersion: 1,
      nodes: [
        { id: 't1', type: 'manual_trigger', version: 1, position: { x: 0, y: 0 }, config: {} },
        { id: 'i1', type: 'if_else', version: 1, position: { x: 200, y: 0 }, config: { conditions: [{ field: 'trigger.x', operator: 'exists' }] } },
        { id: 's1', type: 'set_data', version: 1, position: { x: 400, y: 0 }, config: { mappings: [] } },
      ],
      edges: [
        { id: 'e1', source: 't1', target: 'i1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e2', source: 'i1', target: 's1', sourceHandle: 'maybe', targetHandle: 'in' },
      ],
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.code === 'INVALID_SOURCE_HANDLE'));
  });
});

describe('Planner & Safe Expressions', () => {
  it('orders DAG nodes topologically', () => {
    const plan = buildExecutionPlan({
      nodes: [
        { id: 'c', type: 'set_data', position: { x: 400, y: 0 } },
        { id: 'a', type: 'manual_trigger', position: { x: 0, y: 0 } },
        { id: 'b', type: 'set_data', position: { x: 200, y: 0 } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'c' },
      ],
    });
    assert.deepEqual(plan.order, ['a', 'b', 'c']);
  });

  it('resolves nested paths safely and blocks prototype traversal', () => {
    const scope = buildScope({
      executionId: 'ex1',
      workflowId: 'wf1',
      versionNumber: 2,
      triggerInput: { user: { name: 'Ada', tags: ['pro', 'ai'] } },
      nodeOutputs: { n1: { score: 92 } },
      lastOutput: { ok: true },
    });
    assert.equal(resolvePath(scope, 'trigger.user.name'), 'Ada');
    assert.equal(resolvePath(scope, 'trigger.user.tags.1'), 'ai');
    assert.equal(resolvePath(scope, 'nodes.n1.score'), 92);
    assert.equal(resolvePath(scope, 'trigger.__proto__.polluted'), undefined);
    assert.equal(resolvePath(scope, 'trigger.constructor.prototype'), undefined);
    assert.equal(resolveValue('Hello {{trigger.user.name}}!', scope), 'Hello Ada!');
    assert.equal(resolveValue('{{nodes.n1.score}}', scope), 92);
  });

  it('evaluates conditions deterministically', () => {
    assert.equal(evaluateCondition('hello world', 'contains', 'WORLD'), true);
    assert.equal(evaluateCondition(42, 'gte', 40), true);
    assert.equal(evaluateCondition('', 'is_empty', ''), true);
    assert.equal(evaluateCondition(false, 'is_false', ''), true);
  });
});

describe('Security Controls', () => {
  it('encrypts and decrypts credentials using AES-256-GCM', () => {
    const secret = { apiKey: 'sk-super-secret-12345', region: 'us-east' };
    const enc = encryptSecret(secret);
    assert.notEqual(enc.encryptedSecret, JSON.stringify(secret));
    assert.ok(enc.iv && enc.authTag);
    const dec = decryptSecret(enc);
    assert.deepEqual(dec, secret);
  });

  it('redacts sensitive keys from logs and payloads', () => {
    const redacted = redactSensitive({
      email: 'ada@example.com',
      apiKey: 'secret-value',
      nested: { password: 'pw', Authorization: 'Bearer abc.def.ghi', ok: true },
    });
    assert.equal(redacted.email, 'ada@example.com');
    assert.equal(redacted.apiKey, '[REDACTED]');
    assert.equal(redacted.nested.password, '[REDACTED]');
    assert.equal(redacted.nested.Authorization, '[REDACTED]');
    assert.equal(redacted.nested.ok, true);
  });

  it('verifies HMAC signatures in constant time', () => {
    const body = '{"event":"lead"}';
    const secret = 'my-secret';
    assert.equal(verifyHmacSignature(body, secret, 'bad-sig'), false);
  });

  it('blocks private, loopback, and cloud metadata IPs for SSRF', async () => {
    assert.equal(isBlockedIp('127.0.0.1'), true);
    assert.equal(isBlockedIp('10.0.0.5'), true);
    assert.equal(isBlockedIp('192.168.1.10'), true);
    assert.equal(isBlockedIp('169.254.169.254'), true);
    assert.equal(isBlockedIp('::1'), true);
    assert.equal(isBlockedIp('8.8.8.8'), false);

    await assert.rejects(
      () => assertSafeOutboundUrl('http://127.0.0.1:5000/api', { allowLocal: false }),
      /private|restricted|blocked/i
    );
    await assert.rejects(
      () => assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data', { allowLocal: false }),
      /blocked/i
    );
    await assert.rejects(
      () => assertSafeOutboundUrl('file:///etc/passwd', { allowLocal: false }),
      /Protocol/i
    );
  });

  it('enforces workspace RBAC permissions', () => {
    assert.equal(hasPermission('viewer', PERMISSIONS.WORKFLOW_READ), true);
    assert.equal(hasPermission('viewer', PERMISSIONS.WORKFLOW_WRITE), false);
    assert.equal(hasPermission('editor', PERMISSIONS.WORKFLOW_WRITE), true);
    assert.equal(hasPermission('editor', PERMISSIONS.CREDENTIAL_MANAGE), false);
    assert.equal(hasPermission('admin', PERMISSIONS.CREDENTIAL_MANAGE), true);
    assert.equal(hasPermission('admin', PERMISSIONS.WORKSPACE_DELETE), false);
    assert.equal(hasPermission('owner', PERMISSIONS.WORKSPACE_DELETE), true);
  });
});
