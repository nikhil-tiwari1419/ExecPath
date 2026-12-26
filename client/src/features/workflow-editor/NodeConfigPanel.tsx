import { useState } from 'react';
import { BookOpen, Copy, Plus, Trash2 } from 'lucide-react';
import type { CredentialMeta, NodeCatalogEntry, WorkflowNodeDefinition } from '../../types';
import { Button, Input, Select, Textarea } from '../../components/ui';

interface Props {
  node: WorkflowNodeDefinition;
  catalog: NodeCatalogEntry;
  credentials: CredentialMeta[];
  onChangeConfig: (next: Record<string, unknown>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function NodeConfigPanel({
  node,
  catalog,
  credentials,
  onChangeConfig,
  onDuplicate,
  onDelete,
}: Props) {
  const [showDocs, setShowDocs] = useState(false);
  const cfg = node.config || {};

  const updateField = (key: string, value: unknown) => {
    onChangeConfig({ ...cfg, [key]: value });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
            {String(cfg.label || catalog.displayName)}
          </div>
          <div className="text-[10px] font-mono text-[var(--text-muted)]">
            {node.id} · v{node.version}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setShowDocs((v) => !v)}
            title="Toggle node docs"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onDuplicate}
            title="Duplicate node"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onDelete}
            title="Delete node"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {showDocs && (
          <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-[11px] text-[var(--text-secondary)] space-y-1.5">
            <div className="font-semibold text-[var(--accent)]">Node Documentation</div>
            <p className="leading-relaxed">{catalog.docs}</p>
            <div className="pt-1 text-[10px] text-[var(--text-muted)]">
              Variables: <code className="font-mono text-[var(--text-primary)]">{'{{trigger.field}}'}</code>,{' '}
              <code className="font-mono text-[var(--text-primary)]">{'{{nodes.id.field}}'}</code>
            </div>
          </div>
        )}

        {catalog.configFields.map((field) => {
          const val = cfg[field.key];

          if (field.type === 'text') {
            return (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {field.label} {field.required && <span className="text-rose-400">*</span>}
                </label>
                <Input
                  value={String(val ?? '')}
                  placeholder={field.placeholder}
                  onChange={(e) => updateField(field.key, e.target.value)}
                />
                {field.help && <p className="mt-1 text-[10px] text-[var(--text-muted)]">{field.help}</p>}
              </div>
            );
          }

          if (field.type === 'number') {
            return (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {field.label}
                </label>
                <Input
                  type="number"
                  value={val !== undefined && val !== null ? String(val) : ''}
                  onChange={(e) => updateField(field.key, e.target.value === '' ? undefined : Number(e.target.value))}
                />
              </div>
            );
          }

          if (field.type === 'textarea' || field.type === 'json') {
            const textVal =
              typeof val === 'object' && val !== null ? JSON.stringify(val, null, 2) : String(val ?? '');
            return (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {field.label} {field.required && <span className="text-rose-400">*</span>}
                </label>
                <Textarea
                  rows={field.type === 'json' ? 5 : 3}
                  className={field.type === 'json' ? 'font-mono text-xs' : 'text-xs'}
                  value={textVal}
                  placeholder={field.placeholder}
                  onChange={(e) => updateField(field.key, e.target.value)}
                />
                {field.help && <p className="mt-1 text-[10px] text-[var(--text-muted)]">{field.help}</p>}
              </div>
            );
          }

          if (field.type === 'boolean') {
            return (
              <label key={field.key} className="flex items-start gap-2.5 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => updateField(field.key, e.target.checked)}
                  className="mt-0.5 rounded accent-indigo-500"
                />
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">{field.label}</div>
                  {field.help && <div className="text-[10px] text-[var(--text-muted)]">{field.help}</div>}
                </div>
              </label>
            );
          }

          if (field.type === 'select') {
            return (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {field.label} {field.required && <span className="text-rose-400">*</span>}
                </label>
                <Select value={String(val ?? field.options?.[0] ?? '')} onChange={(e) => updateField(field.key, e.target.value)}>
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              </div>
            );
          }

          if (field.type === 'credential') {
            const matching = credentials.filter((c) => !field.provider || c.provider === field.provider);
            return (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  {field.label}
                </label>
                <Select value={String(val ?? '')} onChange={(e) => updateField(field.key, e.target.value)}>
                  <option value="">None (use preview / unauthenticated)</option>
                  {matching.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.authType} · {c.metadata?.hint || 'encrypted'})
                    </option>
                  ))}
                </Select>
                <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                  Secrets remain encrypted and are never stored in workflow JSON.
                </p>
              </div>
            );
          }

          if (field.type === 'key_value_list') {
            const list = Array.isArray(val) ? (val as { key: string; value: string }[]) : [];
            return (
              <div key={field.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">{field.label}</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => updateField(field.key, [...list, { key: '', value: '' }])}
                  >
                    <Plus className="h-3 w-3" /> Add
                  </Button>
                </div>
                {list.map((pair, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <Input
                      placeholder="key"
                      value={pair.key}
                      className="h-8 text-xs font-mono"
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...pair, key: e.target.value };
                        updateField(field.key, next);
                      }}
                    />
                    <Input
                      placeholder="value or {{trigger.x}}"
                      value={String(pair.value ?? '')}
                      className="h-8 text-xs font-mono"
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = { ...pair, value: e.target.value };
                        updateField(field.key, next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => updateField(field.key, list.filter((_, i) => i !== idx))}
                      className="p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {field.help && <p className="text-[10px] text-[var(--text-muted)]">{field.help}</p>}
              </div>
            );
          }

          if (field.type === 'validation_rules') {
            const rules = Array.isArray(val) ? (val as { field: string; rule: string; value?: string; message?: string }[]) : [];
            return (
              <div key={field.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">{field.label}</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => updateField(field.key, [...rules, { field: 'trigger.email', rule: 'required', message: '' }])}
                  >
                    <Plus className="h-3 w-3" /> Add rule
                  </Button>
                </div>
                {rules.map((r, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="trigger.email"
                        value={r.field}
                        className="h-8 text-xs font-mono"
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, field: e.target.value };
                          updateField(field.key, next);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => updateField(field.key, rules.filter((_, i) => i !== idx))}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <Select
                      className="h-8 text-xs"
                      value={r.rule}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, rule: e.target.value };
                        updateField(field.key, next);
                      }}
                    >
                      {['required', 'email', 'url', 'number', 'string', 'min_length', 'max_length', 'regex'].map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </Select>
                    {['min_length', 'max_length', 'regex'].includes(r.rule) && (
                      <Input
                        placeholder="Rule value"
                        value={String(r.value ?? '')}
                        className="h-8 text-xs font-mono"
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, value: e.target.value };
                          updateField(field.key, next);
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            );
          }

          if (field.type === 'conditions') {
            const conditions = Array.isArray(val) ? (val as { field: string; operator: string; value?: string }[]) : [];
            return (
              <div key={field.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">{field.label}</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => updateField(field.key, [...conditions, { field: 'trigger.email', operator: 'is_not_empty', value: '' }])}
                  >
                    <Plus className="h-3 w-3" /> Add
                  </Button>
                </div>
                {conditions.map((c, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="trigger.field"
                        value={c.field}
                        className="h-8 text-xs font-mono"
                        onChange={(e) => {
                          const next = [...conditions];
                          next[idx] = { ...c, field: e.target.value };
                          updateField(field.key, next);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => updateField(field.key, conditions.filter((_, i) => i !== idx))}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <Select
                      className="h-8 text-xs"
                      value={c.operator}
                      onChange={(e) => {
                        const next = [...conditions];
                        next[idx] = { ...c, operator: e.target.value };
                        updateField(field.key, next);
                      }}
                    >
                      {['equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with', 'gt', 'gte', 'lt', 'lte', 'exists', 'is_empty', 'is_not_empty', 'is_true', 'is_false'].map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </Select>
                    {!['exists', 'is_empty', 'is_not_empty', 'is_true', 'is_false'].includes(c.operator) && (
                      <Input
                        placeholder="Expected value"
                        value={String(c.value ?? '')}
                        className="h-8 text-xs"
                        onChange={(e) => {
                          const next = [...conditions];
                          next[idx] = { ...c, value: e.target.value };
                          updateField(field.key, next);
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
}
