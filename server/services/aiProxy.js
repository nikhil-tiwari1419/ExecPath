import config from '../config/config.js';
import { redactSensitive } from '../utils/crypto.js';
import { getPublicNodeCatalog } from '../engine/nodeRegistry.js';
import { validateWorkflowDefinition } from '../engine/graphValidator.js';

async function postToAiService(path, body, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.AI_SERVICE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.INTERNAL_AI_TOKEN,
      },
      body: JSON.stringify(redactSensitive(body)),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`AI service HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Local deterministic workflow planner grounded in the authoritative node registry.
 * Used cleanly if the Python FastAPI AI service is offline.
 */
function buildLocalWorkflowProposal(prompt) {
  const text = String(prompt || '').toLowerCase();
  const nodes = [];
  const edges = [];
  const assumptions = [];
  const questions = [];
  const sources = [
    { source: 'node-registry://manual_trigger', title: 'Manual & Webhook Trigger Docs' },
    { source: 'node-registry://workflow-schema-v1', title: 'ExecPath DAG Schema v1' },
  ];

  let x = 80;
  const y = 180;
  const addNode = (id, type, configObj, posY = y) => {
    nodes.push({ id, type, version: 1, position: { x, y: posY }, config: configObj });
    x += 270;
    return id;
  };

  // Trigger
  const isWebhook = /webhook|incoming|form submit|enquiry arrives|http event/.test(text);
  let lastId = addNode(
    'trigger_1',
    isWebhook ? 'webhook_trigger' : 'manual_trigger',
    isWebhook
      ? { label: 'Webhook Trigger', requireSignature: true, allowedMethod: 'POST' }
      : {
          label: 'Manual Trigger',
          samplePayload: JSON.stringify(
            { name: 'Ada Lovelace', email: 'ada@example.com', message: 'Need enterprise pricing and onboarding help.' },
            null,
            2
          ),
        }
  );
  assumptions.push(
    isWebhook
      ? 'Used a Webhook Trigger with signature verification enabled.'
      : 'Used a Manual Trigger so you can test the workflow right away.'
  );

  // Validation
  if (/validat|check email|verify|schema|required/.test(text)) {
    const id = addNode('validate_1', 'validate_data', {
      label: 'Validate Input',
      failOnError: false,
      rules: [
        { field: 'trigger.email', rule: 'email', message: 'Customer email must be valid' },
      ],
    });
    edges.push({ id: `e_${lastId}_${id}`, source: lastId, target: id, sourceHandle: 'out', targetHandle: 'in' });
    lastId = id;
    sources.push({ source: 'node-registry://validate_data', title: 'Validate Data Node' });
  }

  // AI classification / extraction / summary
  if (/classif|categoriz|intent|sentiment|triage|route/.test(text)) {
    const id = addNode('ai_classify_1', 'ai_classify', {
      label: 'Classify Message',
      text: '{{trigger.message}}',
      categories: 'sales, support, billing, general',
    });
    edges.push({ id: `e_${lastId}_${id}`, source: lastId, target: id, sourceHandle: 'out', targetHandle: 'in' });
    lastId = id;
    sources.push({ source: 'node-registry://ai_classify', title: 'AI Classify Node' });
  } else if (/extract|parse|pull out/.test(text)) {
    const id = addNode('ai_extract_1', 'ai_extract', {
      label: 'Extract Details',
      text: '{{trigger.message}}',
      fields: 'name, email, intent, urgency',
    });
    edges.push({ id: `e_${lastId}_${id}`, source: lastId, target: id, sourceHandle: 'out', targetHandle: 'in' });
    lastId = id;
    sources.push({ source: 'node-registry://ai_extract', title: 'AI Extract Node' });
  } else if (/summar/.test(text)) {
    const id = addNode('ai_sum_1', 'ai_summarize', {
      label: 'Summarize Text',
      text: '{{trigger.message}}',
      maxSentences: 2,
    });
    edges.push({ id: `e_${lastId}_${id}`, source: lastId, target: id, sourceHandle: 'out', targetHandle: 'in' });
    lastId = id;
    sources.push({ source: 'node-registry://ai_summarize', title: 'AI Summarize Node' });
  }

  // Set / transform data
  if (/transform|map|format|enrich|set field/.test(text) || nodes.length === 1) {
    const id = addNode('set_1', 'set_data', {
      label: 'Normalize Payload',
      keepExisting: true,
      mappings: [
        { key: 'email', value: '{{trigger.email}}' },
        { key: 'source', value: isWebhook ? 'webhook' : 'manual' },
      ],
    });
    edges.push({ id: `e_${lastId}_${id}`, source: lastId, target: id, sourceHandle: 'out', targetHandle: 'in' });
    lastId = id;
    sources.push({ source: 'node-registry://set_data', title: 'Set / Transform Data Node' });
  }

  // Conditional branch if requested
  let branchNodeId = null;
  if (/if |else|branch|condition|only when|when valid/.test(text)) {
    branchNodeId = addNode('if_1', 'if_else', {
      label: 'Check Condition',
      combinator: 'AND',
      conditions: [
        {
          field: nodes.some((n) => n.type === 'validate_data') ? 'nodes.validate_1.isValid' : 'trigger.email',
          operator: nodes.some((n) => n.type === 'validate_data') ? 'is_true' : 'is_not_empty',
          value: '',
        },
      ],
    });
    edges.push({ id: `e_${lastId}_${branchNodeId}`, source: lastId, target: branchNodeId, sourceHandle: 'out', targetHandle: 'in' });
    lastId = branchNodeId;
    sources.push({ source: 'node-registry://if_else', title: 'If / Else Logic Node' });
  }

  // Sheets action
  if (/sheet|spreadsheet|google sheet|log row|crm/.test(text)) {
    const id = addNode(
      'sheets_1',
      'google_sheets',
      {
        label: 'Append to Sheets',
        operation: 'append_row',
        spreadsheetId: 'REPLACE_WITH_SPREADSHEET_ID',
        sheetName: 'Leads',
        columns: [
          { key: 'Email', value: '{{trigger.email}}' },
          { key: 'Message', value: '{{trigger.message}}' },
        ],
        credentialId: '',
      },
      branchNodeId ? y - 100 : y
    );
    edges.push({
      id: `e_${lastId}_${id}`,
      source: lastId,
      target: id,
      sourceHandle: branchNodeId && lastId === branchNodeId ? 'true' : 'out',
      targetHandle: 'in',
    });
    lastId = id;
    questions.push('Which Google Spreadsheet ID and worksheet name should receive appended rows?');
    assumptions.push('No Google OAuth credential was auto-attached. Connect one in Integrations or Credentials before live use.');
    sources.push({ source: 'node-registry://google_sheets', title: 'Google Sheets Node' });
  }

  // HTTP / API action
  if (/http|api|slack|discord|post to|fetch|call endpoint|sync/.test(text)) {
    const id = addNode('http_1', 'http_request', {
      label: 'HTTP Request',
      method: 'POST',
      url: 'https://httpbin.org/post',
      headers: [],
      body: JSON.stringify({ email: '{{trigger.email}}', message: '{{trigger.message}}' }, null, 2),
      retries: 1,
      timeoutMs: 10000,
    });
    edges.push({
      id: `e_${lastId}_${id}`,
      source: lastId,
      target: id,
      sourceHandle: branchNodeId && lastId === branchNodeId ? 'true' : 'out',
      targetHandle: 'in',
    });
    lastId = id;
    questions.push('What target HTTPS API endpoint should the HTTP Request node call?');
    sources.push({ source: 'node-registry://http_request', title: 'HTTP Request Node' });
  }

  // Email notification
  if (/email|notify|mail|send alert|support team/.test(text)) {
    const id = addNode('email_1', 'send_email', {
      label: 'Notify Team',
      to: 'support@example.com',
      subject: 'New workflow alert: {{trigger.name}}',
      body: 'Email: {{trigger.email}}\nMessage: {{trigger.message}}',
      credentialId: '',
    });
    edges.push({
      id: `e_${lastId}_${id}`,
      source: lastId,
      target: id,
      sourceHandle: branchNodeId && lastId === branchNodeId ? 'true' : 'out',
      targetHandle: 'in',
    });
    questions.push('What recipient email address should receive notifications?');
    sources.push({ source: 'node-registry://send_email', title: 'Send Email Node' });
  }

  const titleMatch = prompt.trim().slice(0, 60);
  const title = titleMatch.length > 0 ? titleMatch[0].toUpperCase() + titleMatch.slice(1) : 'AI Proposed Workflow';

  return {
    name: title.length > 56 ? `${title.slice(0, 53)}...` : title,
    description: `Draft automation generated from natural-language request: "${prompt.trim().slice(0, 180)}"`,
    definition: { schemaVersion: 1, nodes, edges },
    assumptions,
    warnings: [
      'Generated using ExecPath local grounded planner (Python AI service offline or no LLM key configured).',
      'Review all placeholders and attach real credentials before activating this workflow.',
    ],
    questions,
    sources,
    provider: 'local-grounded-planner',
    model: 'deterministic-v1',
  };
}

function buildLocalFailureExplanation(execution, nodeExecutions) {
  const failed = nodeExecutions.find((n) => n.status === 'failed' || n.status === 'timed_out');
  const err = failed?.error || execution.error;

  const facts = [];
  if (failed) {
    facts.push(`Node "${failed.nodeLabel || failed.nodeId}" (${failed.nodeType}) ended with status "${failed.status}" on attempt ${failed.attempt}.`);
  }
  if (err?.code) facts.push(`Error code: ${err.code}.`);
  if (err?.message) facts.push(`Observed message: ${err.message}`);
  if (err?.isTransient !== undefined) {
    facts.push(err.isTransient ? 'Classifier marked this error as likely transient.' : 'Classifier marked this error as permanent.');
  }

  let hypothesis = 'Review the failed node configuration and input payload.';
  const suggestions = [];

  if (err?.code === 'SSRF_BLOCKED') {
    hypothesis = 'The outbound HTTP node targeted a private, loopback, or metadata IP address blocked by SSRF security controls.';
    suggestions.push('Replace localhost/private IPs with a public HTTPS API URL.');
    suggestions.push('Only enable local allow-listing in controlled development environments.');
  } else if (err?.code === 'DATA_VALIDATION_FAILED') {
    hypothesis = 'Incoming trigger data did not satisfy one or more deterministic validation rules.';
    suggestions.push('Inspect the Validate Data node rules and verify the trigger payload includes matching field paths.');
    suggestions.push('Set "failOnError" to false if you want to handle invalid records with an If/Else branch.');
  } else if (err?.code?.startsWith('HTTP_')) {
    hypothesis = 'The remote HTTP API returned an error response or was unreachable.';
    suggestions.push('Verify the target URL, HTTP method, headers, and saved credential.');
    suggestions.push('Check if the upstream service enforces rate limits or expects a different JSON body.');
  } else if (err?.code === 'CREDENTIAL_NOT_FOUND' || err?.code === 'OAUTH_TOKEN_EXPIRED') {
    hypothesis = 'The referenced credential is missing, revoked, expired, or belongs to a different workspace.';
    suggestions.push('Open Credentials or Integrations, rotate/reconnect the credential, and select it in the node.');
  } else if (err?.code === 'NODE_TIMEOUT' || err?.code === 'REQUEST_TIMEOUT') {
    hypothesis = 'The external endpoint or node did not respond within the configured timeout.';
    suggestions.push('Confirm the endpoint is healthy or slightly increase the node timeout (up to 20s).');
  } else {
    suggestions.push('Open the failed node in the builder and compare its configuration with the upstream output.');
    suggestions.push('Run a new Test Run after applying your fix to verify the resolution.');
  }

  return {
    summary: failed
      ? `Execution failed at "${failed.nodeLabel || failed.nodeId}" (${err?.code || 'ERROR'}).`
      : 'Execution did not complete successfully.',
    failedNodeId: failed?.nodeId || err?.nodeId || null,
    facts,
    hypothesis,
    suggestions,
    provider: 'local-diagnostics',
    note: 'Applying suggestions does not guarantee resolution until a new execution succeeds.',
  };
}

export async function generateWorkflowProposal(prompt, currentWorkflow = null) {
  const nodeCatalog = getPublicNodeCatalog().map((n) => ({
    type: n.type,
    category: n.category,
    displayName: n.displayName,
    description: n.description,
    defaultConfig: n.defaultConfig,
    inputs: n.inputs,
    outputs: n.outputs,
  }));

  let proposal;
  try {
    proposal = await postToAiService('/internal/v1/workflows/generate', {
      prompt,
      currentWorkflow,
      nodeCatalog,
    });
  } catch {
    proposal = buildLocalWorkflowProposal(prompt);
  }

  // Always re-validate against the authoritative Node.js registry & DAG validator!
  const validation = validateWorkflowDefinition(proposal.definition, { requireTrigger: true });
  return {
    ...proposal,
    validation,
    requiresApproval: true,
  };
}

export async function recommendNodes(prompt, currentNodeTypes = []) {
  try {
    return await postToAiService('/internal/v1/nodes/recommend', {
      prompt,
      currentNodeTypes,
      nodeCatalog: getPublicNodeCatalog().map((n) => ({
        type: n.type,
        category: n.category,
        displayName: n.displayName,
        description: n.description,
      })),
    });
  } catch {
    const text = String(prompt || '').toLowerCase();
    const recommendations = getPublicNodeCatalog()
      .filter((n) => {
        const hay = `${n.type} ${n.displayName} ${n.description} ${n.category}`.toLowerCase();
        return text.split(/\s+/).some((w) => w.length > 2 && hay.includes(w));
      })
      .slice(0, 4)
      .map((n) => ({
        type: n.type,
        displayName: n.displayName,
        category: n.category,
        reason: n.description,
        required: !currentNodeTypes.includes(n.type),
      }));

    return {
      recommendations,
      provider: 'local-grounded-planner',
    };
  }
}

export async function explainExecutionFailure(execution, nodeExecutions) {
  const safeContext = {
    executionId: String(execution._id),
    status: execution.status,
    error: redactSensitive(execution.error),
    nodeExecutions: nodeExecutions.map((n) => ({
      nodeId: n.nodeId,
      nodeType: n.nodeType,
      nodeLabel: n.nodeLabel,
      status: n.status,
      attempt: n.attempt,
      durationMs: n.durationMs,
      error: redactSensitive(n.error),
    })),
  };

  try {
    return await postToAiService('/internal/v1/executions/explain', safeContext);
  } catch {
    return buildLocalFailureExplanation(execution, nodeExecutions);
  }
}
