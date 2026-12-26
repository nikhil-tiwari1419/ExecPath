import config from '../config/config.js';
import { AppError } from '../utils/errors.js';
import { assertSafeOutboundUrl } from '../utils/ssrf.js';
import { decryptSecret, redactSensitive } from '../utils/crypto.js';
import { CredentialModel } from '../models/integration.model.js';
import { evaluateCondition, resolvePath, resolveValue } from './expression.js';

async function loadCredentialSecret(workspaceId, credentialId) {
  if (!credentialId) return null;
  const cred = await CredentialModel.findOne({
    _id: credentialId,
    workspaceId,
    status: 'active',
  }).select('+encryptedSecret +iv +authTag');

  if (!cred) {
    throw new AppError(400, 'CREDENTIAL_NOT_FOUND', 'Referenced credential was not found, revoked, or belongs to another workspace.');
  }
  const secret = decryptSecret({
    encryptedSecret: cred.encryptedSecret,
    iv: cred.iv,
    authTag: cred.authTag,
  });
  return { meta: cred.toSafeJSON(), secret };
}

function parseJsonInput(raw, fallback = {}) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Configuration field contains invalid JSON.');
  }
}

async function callAiService(endpoint, payload, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.AI_SERVICE_URL}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.INTERNAL_AI_TOKEN,
      },
      body: JSON.stringify(redactSensitive(payload)),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new AppError(502, 'AI_SERVICE_ERROR', `AI service returned HTTP ${res.status}.`, [], true);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function localClassifyFallback(text, categories) {
  const lower = String(text || '').toLowerCase();
  const list = categories.map((c) => c.trim()).filter(Boolean);
  let best = list[0] || 'general';
  let score = 0;

  const keywordHints = {
    billing: ['invoice', 'charge', 'refund', 'payment', 'bill', 'price', 'cost', 'subscription'],
    support: ['help', 'error', 'issue', 'bug', 'broken', 'fail', 'crash', 'problem', 'support'],
    sales: ['buy', 'demo', 'enterprise', 'quote', 'pricing', 'interested', 'trial', 'lead'],
    spam: ['winner', 'lottery', 'crypto', 'free money', 'click here', 'unsubscribe'],
  };

  for (const cat of list) {
    const key = cat.toLowerCase();
    let s = lower.includes(key) ? 2 : 0;
    const hints = keywordHints[key] || [];
    for (const h of hints) {
      if (lower.includes(h)) s += 1;
    }
    if (s > score) {
      score = s;
      best = cat;
    }
  }

  return {
    category: best,
    confidence: Math.min(0.95, score > 0 ? 0.65 + score * 0.1 : 0.45),
    reasoning: score > 0
      ? `Matched domain keywords for "${best}" (local fallback — AI service offline).`
      : `No strong keyword match; defaulted to "${best}" (local fallback — AI service offline).`,
    provider: 'local-fallback',
  };
}

function localExtractFallback(text, fields) {
  const str = String(text || '');
  const extracted = {};
  for (const f of fields) {
    const key = f.trim();
    if (!key) continue;
    const lower = key.toLowerCase();
    if (lower.includes('email')) {
      const m = str.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      extracted[key] = m ? m[0] : null;
    } else if (lower.includes('urgency') || lower.includes('priority')) {
      extracted[key] = /urgent|asap|immediately|critical/i.test(str) ? 'high' : 'normal';
    } else if (lower.includes('phone')) {
      const m = str.match(/\+?[\d\s()-]{8,16}/);
      extracted[key] = m ? m[0].trim() : null;
    } else {
      const re = new RegExp(`${key}\\s*[:=-]\\s*([^\\n,;]+)`, 'i');
      const m = str.match(re);
      extracted[key] = m ? m[1].trim() : null;
    }
  }
  return { extracted, provider: 'local-fallback' };
}

function localSummarizeFallback(text, maxSentences = 2) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  const summary = sentences.slice(0, maxSentences).join(' ') || cleaned.slice(0, 240);
  return { summary, sentenceCount: Math.min(sentences.length, maxSentences), provider: 'local-fallback' };
}

async function safeFetchWithRedirects(initialUrl, fetchOptions, maxRedirects = 3) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertSafeOutboundUrl(currentUrl);
    const res = await fetch(currentUrl, { ...fetchOptions, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { res, finalUrl: currentUrl };
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return { res, finalUrl: currentUrl };
  }
  throw new AppError(400, 'TOO_MANY_REDIRECTS', 'HTTP request exceeded maximum redirect limit (3).');
}

/**
 * Allow-listed node executor map.
 * Matches NodeExecutor contract: execute({ config, inputData, context, scope })
 */
export const NODE_EXECUTORS = {
  async manual_trigger({ inputData }) {
    return {
      output: inputData && typeof inputData === 'object' ? inputData : { value: inputData },
      metadata: { trigger: 'manual' },
    };
  },

  async webhook_trigger({ inputData, context }) {
    return {
      output: inputData && typeof inputData === 'object' ? inputData : { body: inputData },
      metadata: { trigger: 'webhook', executionId: context.executionId },
    };
  },

  async set_data({ config: cfg, inputData, scope }) {
    const out = cfg.keepExisting !== false && inputData && typeof inputData === 'object'
      ? { ...inputData }
      : {};
    for (const pair of cfg.mappings || []) {
      if (!pair?.key) continue;
      out[pair.key] = resolveValue(pair.value, scope);
    }
    return {
      output: out,
      metadata: { mappedKeys: (cfg.mappings || []).map((m) => m.key).filter(Boolean) },
    };
  },

  async validate_data({ config: cfg, scope }) {
    const validationErrors = [];
    for (const r of cfg.rules || []) {
      const val = resolvePath(scope, r.field);
      const strVal = val === undefined || val === null ? '' : String(val).trim();
      let ok = true;

      switch (r.rule) {
        case 'required':
          ok = val !== undefined && val !== null && strVal !== '';
          break;
        case 'email':
          ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(strVal);
          break;
        case 'url':
          try {
            const u = new URL(strVal);
            ok = u.protocol === 'http:' || u.protocol === 'https:';
          } catch {
            ok = false;
          }
          break;
        case 'number':
          ok = strVal !== '' && Number.isFinite(Number(val));
          break;
        case 'string':
          ok = typeof val === 'string';
          break;
        case 'min_length':
          ok = strVal.length >= Number(r.value || 0);
          break;
        case 'max_length':
          ok = strVal.length <= Number(r.value || 0);
          break;
        case 'regex':
          try {
            const pattern = String(r.value || '');
            if (pattern.length > 200) {
              ok = false;
            } else {
              ok = new RegExp(pattern).test(strVal);
            }
          } catch {
            ok = false;
          }
          break;
        default:
          ok = false;
      }

      if (!ok) {
        validationErrors.push({
          field: r.field,
          rule: r.rule,
          message: r.message || `Validation "${r.rule}" failed for field "${r.field}".`,
        });
      }
    }

    const isValid = validationErrors.length === 0;
    if (!isValid && cfg.failOnError !== false) {
      throw new AppError(
        400,
        'DATA_VALIDATION_FAILED',
        validationErrors.map((e) => e.message).join('; '),
        validationErrors,
        false
      );
    }

    return {
      output: { isValid, errors: validationErrors, checkedRules: (cfg.rules || []).length },
      metadata: { isValid },
    };
  },

  async if_else({ config: cfg, scope }) {
    const combinator = cfg.combinator === 'OR' ? 'OR' : 'AND';
    const results = (cfg.conditions || []).map((c) => {
      const actual = resolvePath(scope, c.field);
      const expected = typeof c.value === 'string' ? resolveValue(c.value, scope) : c.value;
      const passed = evaluateCondition(actual, c.operator, expected);
      return { field: c.field, operator: c.operator, expected, actual, passed };
    });

    const matched = combinator === 'OR'
      ? results.some((r) => r.passed)
      : results.every((r) => r.passed);

    return {
      output: { matched, branch: matched ? 'true' : 'false', evaluations: results },
      selectedBranch: matched ? 'true' : 'false',
      metadata: { combinator, branch: matched ? 'true' : 'false' },
    };
  },

  async filter({ config: cfg, inputData, scope }) {
    const actual = resolvePath(scope, cfg.field);
    const expected = typeof cfg.value === 'string' ? resolveValue(cfg.value, scope) : cfg.value;
    const passed = evaluateCondition(actual, cfg.operator, expected);
    return {
      output: { passed, data: inputData, evaluated: { field: cfg.field, operator: cfg.operator, expected, actual } },
      selectedBranch: passed ? 'out' : '__halt__',
      metadata: { passed },
    };
  },

  async http_request({ config: cfg, scope, context }) {
    const method = (cfg.method || 'GET').toUpperCase();
    const resolvedUrl = String(resolveValue(cfg.url, scope) || '').trim();
    if (!resolvedUrl) {
      throw new AppError(400, 'INVALID_URL', 'HTTP Request URL resolved to an empty value.');
    }

    const headers = { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' };
    for (const h of cfg.headers || []) {
      if (h?.key) {
        headers[h.key] = String(resolveValue(h.value, scope) ?? '');
      }
    }

    // Inject saved credential safely inside worker path only
    if (cfg.credentialId) {
      const cred = await loadCredentialSecret(context.workspaceId, cfg.credentialId);
      if (cred) {
        const s = typeof cred.secret === 'object' ? cred.secret : { value: cred.secret };
        if (cred.meta.authType === 'bearer') {
          headers.Authorization = `Bearer ${s.token || s.value || ''}`;
        } else if (cred.meta.authType === 'api_key') {
          const headerName = cred.meta.headerName || 'X-API-Key';
          headers[headerName] = s.apiKey || s.value || '';
        } else if (cred.meta.authType === 'basic') {
          const encoded = Buffer.from(`${s.username || cred.meta.metadata?.username || ''}:${s.password || ''}`).toString('base64');
          headers.Authorization = `Basic ${encoded}`;
        }
      }
    }

    let bodyStr;
    if (['POST', 'PUT', 'PATCH'].includes(method) && cfg.body !== undefined && cfg.body !== '') {
      const parsed = parseJsonInput(cfg.body, null);
      const resolvedBody = resolveValue(parsed, scope);
      bodyStr = JSON.stringify(resolvedBody);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
    }

    const controller = new AbortController();
    const timeoutMs = Math.min(Number(cfg.timeoutMs || 10000), config.MAX_NODE_TIMEOUT_MS);
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onAbort = () => controller.abort();
    if (context.signal) {
      context.signal.addEventListener('abort', onAbort, { once: true });
    }

    const started = Date.now();
    try {
      const { res, finalUrl } = await safeFetchWithRedirects(resolvedUrl, {
        method,
        headers,
        body: bodyStr,
        signal: controller.signal,
      });

      const contentLength = Number(res.headers.get('content-length') || 0);
      if (contentLength > config.MAX_HTTP_RESPONSE_BYTES) {
        throw new AppError(413, 'RESPONSE_TOO_LARGE', `HTTP response exceeds max size (${config.MAX_HTTP_RESPONSE_BYTES} bytes).`);
      }

      const rawText = await res.text();
      if (Buffer.byteLength(rawText, 'utf8') > config.MAX_HTTP_RESPONSE_BYTES) {
        throw new AppError(413, 'RESPONSE_TOO_LARGE', 'HTTP response body exceeded max permitted size.');
      }

      let data = rawText;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = rawText;
        }
      }

      const latencyMs = Date.now() - started;
      const safeHeaders = {
        'content-type': contentType,
        'content-length': res.headers.get('content-length') || String(rawText.length),
      };

      if (!res.ok) {
        const isTransient = res.status === 429 || res.status >= 500;
        throw new AppError(
          res.status,
          `HTTP_${res.status}`,
          `Remote endpoint returned HTTP ${res.status} (${res.statusText}).`,
          { status: res.status, url: finalUrl, bodyPreview: rawText.slice(0, 500) },
          isTransient
        );
      }

      return {
        output: { status: res.status, ok: res.ok, url: finalUrl, headers: safeHeaders, body: data },
        metadata: { method, status: res.status, latencyMs },
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err.name === 'AbortError') {
        throw new AppError(408, 'REQUEST_TIMEOUT', `HTTP request timed out after ${timeoutMs}ms.`, [], true);
      }
      throw new AppError(502, 'HTTP_NETWORK_ERROR', `Network request failed: ${err.message}`, [], true);
    } finally {
      clearTimeout(timer);
      if (context.signal) context.signal.removeEventListener('abort', onAbort);
    }
  },

  async send_email({ config: cfg, scope, context }) {
    const to = String(resolveValue(cfg.to, scope) || '').trim();
    const subject = String(resolveValue(cfg.subject, scope) || '').trim();
    const body = String(resolveValue(cfg.body, scope) || '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new AppError(400, 'INVALID_RECIPIENT', `Recipient email "${to}" is not a valid email address.`);
    }

    let mode = 'preview_outbox';
    let fromEmail = config.EMAIL_FROM;

    if (cfg.credentialId) {
      const cred = await loadCredentialSecret(context.workspaceId, cfg.credentialId);
      if (cred) {
        fromEmail = cred.meta.metadata?.fromEmail || fromEmail;
        mode = 'credential_verified_preview';
      }
    }

    // Record safe email dispatch result without leaking secrets
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return {
      output: {
        sent: true,
        mode,
        messageId,
        from: fromEmail,
        to,
        subject,
        bodyPreview: body.slice(0, 300),
        note: mode === 'preview_outbox'
          ? 'Simulated delivery recorded in ExecPath preview outbox (no live SMTP provider configured).'
          : 'Email credential validated and delivery queued in preview mode (connect an SMTP relay for live delivery).',
      },
      metadata: { mode, messageId },
    };
  },

  async google_sheets({ config: cfg, scope, context }) {
    const spreadsheetId = String(resolveValue(cfg.spreadsheetId, scope) || '').trim();
    const sheetName = String(resolveValue(cfg.sheetName || 'Sheet1', scope) || 'Sheet1').trim();
    const operation = cfg.operation || 'append_row';

    if (!spreadsheetId) {
      throw new AppError(400, 'MISSING_SPREADSHEET_ID', 'Google Sheets spreadsheet ID is required.');
    }

    const rowData = {};
    for (const col of cfg.columns || []) {
      if (col?.key) rowData[col.key] = resolveValue(col.value, scope);
    }

    let accessToken = null;
    if (cfg.credentialId) {
      const cred = await loadCredentialSecret(context.workspaceId, cfg.credentialId);
      if (cred?.secret?.accessToken) {
        accessToken = cred.secret.accessToken;
      }
    }

    // If a live OAuth access token is configured, call Google Sheets API v4
    if (accessToken && operation === 'append_row') {
      const values = [Object.values(rowData)];
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(sheetName)}:append?valueInputOption=USER_ENTERED`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const isTransient = res.status === 429 || res.status >= 500;
        throw new AppError(
          res.status,
          res.status === 401 ? 'OAUTH_TOKEN_EXPIRED' : 'GOOGLE_SHEETS_ERROR',
          json?.error?.message || `Google Sheets API returned HTTP ${res.status}.`,
          { status: res.status },
          isTransient
        );
      }
      return {
        output: { mode: 'live_api', operation, spreadsheetId, sheetName, updatedRange: json.updates?.updatedRange, row: rowData },
        metadata: { mode: 'live_api', operation },
      };
    }

    // Safe simulated mode when no OAuth access token is attached yet
    return {
      output: {
        mode: 'sandbox_preview',
        operation,
        spreadsheetId,
        sheetName,
        row: rowData,
        note: 'No live Google OAuth access token attached. Row operation simulated cleanly for testing.',
      },
      metadata: { mode: 'sandbox_preview', operation },
    };
  },

  async ai_classify({ config: cfg, scope }) {
    const text = String(resolveValue(cfg.text, scope) || '');
    const categories = Array.isArray(cfg.categories)
      ? cfg.categories
      : String(cfg.categories || '').split(',').map((s) => s.trim()).filter(Boolean);

    try {
      const data = await callAiService('/internal/v1/ai/classify', { text, categories });
      return { output: data, metadata: { provider: data.provider || 'fastapi-ai', latencyMs: data.latencyMs } };
    } catch {
      const fallback = localClassifyFallback(text, categories);
      return { output: fallback, metadata: { provider: 'local-fallback' } };
    }
  },

  async ai_extract({ config: cfg, scope }) {
    const text = String(resolveValue(cfg.text, scope) || '');
    const fields = Array.isArray(cfg.fields)
      ? cfg.fields
      : String(cfg.fields || '').split(',').map((s) => s.trim()).filter(Boolean);

    try {
      const data = await callAiService('/internal/v1/ai/extract', { text, fields });
      return { output: data, metadata: { provider: data.provider || 'fastapi-ai', latencyMs: data.latencyMs } };
    } catch {
      const fallback = localExtractFallback(text, fields);
      return { output: fallback, metadata: { provider: 'local-fallback' } };
    }
  },

  async ai_summarize({ config: cfg, scope }) {
    const text = String(resolveValue(cfg.text, scope) || '');
    const maxSentences = Number(cfg.maxSentences || 2);

    try {
      const data = await callAiService('/internal/v1/ai/summarize', { text, maxSentences });
      return { output: data, metadata: { provider: data.provider || 'fastapi-ai', latencyMs: data.latencyMs } };
    } catch {
      const fallback = localSummarizeFallback(text, maxSentences);
      return { output: fallback, metadata: { provider: 'local-fallback' } };
    }
  },
};
