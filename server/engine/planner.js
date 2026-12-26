/**
 * Deterministic DAG topological planner.
 * Computes execution order and tracks incoming/outgoing edges for branch gating.
 */
export function buildExecutionPlan(definition) {
  const nodes = Array.isArray(definition?.nodes) ? definition.nodes : [];
  const edges = Array.isArray(definition?.edges) ? definition.edges : [];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const incomingEdges = new Map(nodes.map((n) => [n.id, []]));
  const outgoingEdges = new Map(nodes.map((n) => [n.id, []]));
  const inDegree = new Map(nodes.map((n) => [n.id, 0]));

  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    incomingEdges.get(edge.target).push(edge);
    outgoingEdges.get(edge.source).push(edge);
    inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
  }

  // Deterministic tie-breaking by node position (top-to-bottom, left-to-right), then id
  const compareNodes = (aId, bId) => {
    const a = nodeMap.get(aId);
    const b = nodeMap.get(bId);
    const ay = a?.position?.y ?? 0;
    const by = b?.position?.y ?? 0;
    if (ay !== by) return ay - by;
    const ax = a?.position?.x ?? 0;
    const bx = b?.position?.x ?? 0;
    if (ax !== bx) return ax - bx;
    return aId.localeCompare(bId);
  };

  const queue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  queue.sort(compareNodes);

  const order = [];
  while (queue.length > 0) {
    const id = queue.shift();
    order.push(id);
    const nextList = [];
    for (const edge of outgoingEdges.get(id) || []) {
      const deg = (inDegree.get(edge.target) || 0) - 1;
      inDegree.set(edge.target, deg);
      if (deg === 0) nextList.push(edge.target);
    }
    if (nextList.length > 0) {
      queue.push(...nextList);
      queue.sort(compareNodes);
    }
  }

  return {
    order,
    nodeMap,
    incomingEdges,
    outgoingEdges,
  };
}
