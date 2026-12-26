import config from '../config/config.js';
import { getNodeDefinition } from './nodeRegistry.js';

/**
 * 12-step server-authoritative workflow DAG validator.
 * Returns { valid, errors, warnings, stats }.
 */
export function validateWorkflowDefinition(definition, options = {}) {
  const errors = [];
  const warnings = [];
  const requireTrigger = options.requireTrigger ?? true;
  const maxNodes = options.maxNodes ?? config.MAX_WORKFLOW_NODES;
  const maxEdges = options.maxEdges ?? config.MAX_WORKFLOW_EDGES;

  if (!definition || typeof definition !== 'object') {
    return {
      valid: false,
      errors: [{ code: 'INVALID_DEFINITION', message: 'Workflow definition must be an object.' }],
      warnings,
      stats: { nodeCount: 0, edgeCount: 0, triggerCount: 0 },
    };
  }

  const schemaVersion = definition.schemaVersion ?? 1;
  if (schemaVersion !== 1) {
    errors.push({
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `Schema version "${schemaVersion}" is not supported. Expected version 1.`,
    });
  }

  const nodes = Array.isArray(definition.nodes) ? definition.nodes : [];
  const edges = Array.isArray(definition.edges) ? definition.edges : [];

  // Step 2: Graph size limits
  if (nodes.length > maxNodes) {
    errors.push({
      code: 'MAX_NODES_EXCEEDED',
      message: `Workflow has ${nodes.length} nodes, exceeding the maximum allowed (${maxNodes}).`,
    });
  }
  if (edges.length > maxEdges) {
    errors.push({
      code: 'MAX_EDGES_EXCEEDED',
      message: `Workflow has ${edges.length} edges, exceeding the maximum allowed (${maxEdges}).`,
    });
  }

  // Step 3: Unique node IDs & Step 6/7: Registered types + config validation
  const nodeMap = new Map();
  const triggers = [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !node.id.trim()) {
      errors.push({ code: 'INVALID_NODE_ID', message: 'Every node must have a non-empty string ID.' });
      continue;
    }
    if (nodeMap.has(node.id)) {
      errors.push({
        code: 'DUPLICATE_NODE_ID',
        nodeId: node.id,
        message: `Duplicate node ID "${node.id}".`,
      });
      continue;
    }

    const def = getNodeDefinition(node.type);
    if (!def) {
      errors.push({
        code: 'UNKNOWN_NODE_TYPE',
        nodeId: node.id,
        message: `Node "${node.id}" uses unregistered type "${node.type}".`,
      });
      nodeMap.set(node.id, node);
      continue;
    }

    if (node.version !== undefined && node.version !== def.version) {
      errors.push({
        code: 'UNSUPPORTED_NODE_VERSION',
        nodeId: node.id,
        message: `Node "${node.id}" (${node.type}) version ${node.version} is not supported (expected v${def.version}).`,
      });
    }

    // Validate config against node Zod schema
    const parsedConfig = def.schema.safeParse(node.config || {});
    if (!parsedConfig.success) {
      for (const issue of parsedConfig.error.issues) {
        errors.push({
          code: 'INVALID_NODE_CONFIG',
          nodeId: node.id,
          field: issue.path.join('.'),
          message: `${def.displayName}: ${issue.message}`,
        });
      }
    }

    if (def.isTrigger) {
      triggers.push(node);
    }
    nodeMap.set(node.id, node);
  }

  // Step 3b/4/5: Unique edge IDs, existing source/target, handle compatibility
  const edgeIds = new Set();
  const adj = new Map();
  const inDegree = new Map();
  for (const id of nodeMap.keys()) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of edges) {
    if (!edge || typeof edge !== 'object' || typeof edge.id !== 'string' || !edge.id.trim()) {
      errors.push({ code: 'INVALID_EDGE_ID', message: 'Every edge must have a non-empty string ID.' });
      continue;
    }
    if (edgeIds.has(edge.id)) {
      errors.push({ code: 'DUPLICATE_EDGE_ID', edgeId: edge.id, message: `Duplicate edge ID "${edge.id}".` });
      continue;
    }
    edgeIds.add(edge.id);

    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src) {
      errors.push({
        code: 'MISSING_EDGE_SOURCE',
        edgeId: edge.id,
        message: `Edge "${edge.id}" references missing source node "${edge.source}".`,
      });
      continue;
    }
    if (!tgt) {
      errors.push({
        code: 'MISSING_EDGE_TARGET',
        edgeId: edge.id,
        message: `Edge "${edge.id}" references missing target node "${edge.target}".`,
      });
      continue;
    }
    if (edge.source === edge.target) {
      errors.push({
        code: 'SELF_LOOP',
        edgeId: edge.id,
        nodeId: edge.source,
        message: `Node "${edge.source}" cannot connect to itself.`,
      });
      continue;
    }

    const srcDef = getNodeDefinition(src.type);
    const tgtDef = getNodeDefinition(tgt.type);

    if (tgtDef?.isTrigger) {
      errors.push({
        code: 'INVALID_TARGET_TRIGGER',
        edgeId: edge.id,
        nodeId: tgt.id,
        message: `Trigger node "${tgtDef.displayName}" cannot receive incoming edges.`,
      });
    }

    if (srcDef && edge.sourceHandle) {
      const validOut = srcDef.outputs.some((h) => h.id === edge.sourceHandle);
      if (!validOut) {
        errors.push({
          code: 'INVALID_SOURCE_HANDLE',
          edgeId: edge.id,
          nodeId: src.id,
          message: `Source handle "${edge.sourceHandle}" does not exist on "${srcDef.displayName}".`,
        });
      }
    }

    if (tgtDef && edge.targetHandle) {
      const validIn = tgtDef.inputs.some((h) => h.id === edge.targetHandle);
      if (!validIn) {
        errors.push({
          code: 'INVALID_TARGET_HANDLE',
          edgeId: edge.id,
          nodeId: tgt.id,
          message: `Target handle "${edge.targetHandle}" does not exist on "${tgtDef.displayName}".`,
        });
      }
    }

    // Step 11: Branch semantics hint
    if (srcDef?.type === 'if_else' && edge.sourceHandle && edge.sourceHandle !== 'true' && edge.sourceHandle !== 'false') {
      errors.push({
        code: 'INVALID_BRANCH_HANDLE',
        edgeId: edge.id,
        nodeId: src.id,
        message: 'If/Else edges must originate from the "true" or "false" handle.',
      });
    }

    adj.get(edge.source).push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
  }

  // Step 8: Trigger rules
  if (requireTrigger && nodes.length > 0 && triggers.length === 0) {
    errors.push({
      code: 'MISSING_TRIGGER',
      message: 'Workflow must contain at least one trigger node (Manual Trigger or Webhook Trigger).',
    });
  }
  if (nodes.length === 0) {
    warnings.push({
      code: 'EMPTY_WORKFLOW',
      message: 'Workflow has no nodes yet. Add a trigger node to get started.',
    });
  }

  // Step 9: Cycle detection using Kahn's algorithm
  const queue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  let visited = 0;
  const tempDeg = new Map(inDegree);
  while (queue.length > 0) {
    const u = queue.shift();
    visited++;
    for (const v of adj.get(u) || []) {
      const next = (tempDeg.get(v) || 0) - 1;
      tempDeg.set(v, next);
      if (next === 0) queue.push(v);
    }
  }
  if (visited !== nodeMap.size) {
    const cyclicNodes = [];
    for (const [id, deg] of tempDeg.entries()) {
      if (deg > 0) cyclicNodes.push(id);
    }
    errors.push({
      code: 'CYCLE_DETECTED',
      message: `Unsupported cycle detected involving nodes: ${cyclicNodes.join(', ')}. ExecPath requires a directed acyclic graph (DAG).`,
      nodeIds: cyclicNodes,
    });
  }

  // Step 10: Reachability warnings from trigger nodes
  if (triggers.length > 0) {
    const reachable = new Set();
    const bfs = triggers.map((t) => t.id);
    for (const id of bfs) reachable.add(id);
    while (bfs.length > 0) {
      const curr = bfs.shift();
      for (const next of adj.get(curr) || []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          bfs.push(next);
        }
      }
    }
    for (const id of nodeMap.keys()) {
      if (!reachable.has(id)) {
        warnings.push({
          code: 'DISCONNECTED_NODE',
          nodeId: id,
          message: `Node "${id}" is not connected to any trigger and will be skipped during execution.`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      triggerCount: triggers.length,
    },
  };
}
