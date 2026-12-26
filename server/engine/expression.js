const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Safely resolve a dot-separated path (e.g. "trigger.customer.email" or "nodes.n1.items.0.name")
 * without allowing prototype traversal or arbitrary code execution.
 */
export function resolvePath(scope, rawPath) {
  const path = String(rawPath || '').trim();
  if (!path) return undefined;

  const segments = path.split('.').map((s) => s.trim()).filter(Boolean);
  let current = scope;

  for (const segment of segments) {
    if (FORBIDDEN_KEYS.has(segment)) return undefined;
    if (current === null || current === undefined) return undefined;
    if (typeof current !== 'object') return undefined;

    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return undefined;
      current = current[idx];
    } else if (Object.prototype.hasOwnProperty.call(current, segment)) {
      current = current[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

const TEMPLATE_REGEX = /\{\{\s*([^}]+?)\s*\}\}/g;
const EXACT_TEMPLATE_REGEX = /^\{\{\s*([^}]+?)\s*\}\}$/;

/**
 * Resolve template expressions in strings, arrays, or plain objects.
 * - If a string is purely "{{path}}", preserves the native value type (object/number/boolean/array).
 * - If embedded inside text ("Hello {{trigger.name}}"), stringifies safely.
 */
export function resolveValue(value, scope, depth = 0) {
  if (depth > 10) return value;
  if (typeof value === 'string') {
    const exactMatch = value.match(EXACT_TEMPLATE_REGEX);
    if (exactMatch) {
      const resolved = resolvePath(scope, exactMatch[1]);
      return resolved === undefined ? '' : resolved;
    }
    return value.replace(TEMPLATE_REGEX, (_full, expr) => {
      const resolved = resolvePath(scope, expr);
      if (resolved === undefined || resolved === null) return '';
      if (typeof resolved === 'object') {
        try {
          return JSON.stringify(resolved);
        } catch {
          return '[object]';
        }
      }
      return String(resolved);
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveValue(item, scope, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      out[k] = resolveValue(v, scope, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Deterministic condition evaluator for If/Else and Filter nodes.
 */
export function evaluateCondition(actual, operator, expected) {
  const strActual = actual === undefined || actual === null ? '' : String(actual);
  const strExpected = expected === undefined || expected === null ? '' : String(expected);
  const numActual = Number(actual);
  const numExpected = Number(expected);

  switch (operator) {
    case 'equals':
      return strActual === strExpected || (typeof actual === 'boolean' && strExpected === String(actual));
    case 'not_equals':
      return strActual !== strExpected;
    case 'contains':
      return strActual.toLowerCase().includes(strExpected.toLowerCase());
    case 'not_contains':
      return !strActual.toLowerCase().includes(strExpected.toLowerCase());
    case 'starts_with':
      return strActual.toLowerCase().startsWith(strExpected.toLowerCase());
    case 'ends_with':
      return strActual.toLowerCase().endsWith(strExpected.toLowerCase());
    case 'gt':
      return Number.isFinite(numActual) && Number.isFinite(numExpected) && numActual > numExpected;
    case 'gte':
      return Number.isFinite(numActual) && Number.isFinite(numExpected) && numActual >= numExpected;
    case 'lt':
      return Number.isFinite(numActual) && Number.isFinite(numExpected) && numActual < numExpected;
    case 'lte':
      return Number.isFinite(numActual) && Number.isFinite(numExpected) && numActual <= numExpected;
    case 'exists':
      return actual !== undefined && actual !== null;
    case 'is_empty':
      if (actual === undefined || actual === null) return true;
      if (typeof actual === 'string') return actual.trim() === '';
      if (Array.isArray(actual)) return actual.length === 0;
      if (typeof actual === 'object') return Object.keys(actual).length === 0;
      return false;
    case 'is_not_empty':
      return !evaluateCondition(actual, 'is_empty', expected);
    case 'is_true':
      return actual === true || strActual.toLowerCase() === 'true';
    case 'is_false':
      return actual === false || strActual.toLowerCase() === 'false';
    default:
      return false;
  }
}

export function buildScope({ executionId, workflowId, versionNumber, triggerInput, nodeOutputs, lastOutput }) {
  return {
    trigger: triggerInput || {},
    nodes: nodeOutputs || {},
    input: lastOutput || triggerInput || {},
    prev: lastOutput || triggerInput || {},
    env: {
      executionId: String(executionId || ''),
      workflowId: String(workflowId || ''),
      versionNumber: versionNumber || 0,
    },
  };
}
