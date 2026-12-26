import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  AlertCircle,
  Braces,
  CheckCircle2,
  FileText,
  Filter,
  GitBranch,
  Globe,
  Loader2,
  Mail,
  Play,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Table,
  Webhook,
  XCircle,
} from 'lucide-react';
import type { NodeCatalogEntry, NodeExecutionStatus } from '../../types';
import { cn } from '../../lib/utils';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Play,
  Webhook,
  SlidersHorizontal,
  ShieldCheck,
  GitBranch,
  Filter,
  Globe,
  Mail,
  Table,
  Sparkles,
  Braces,
  FileText,
};

export interface WorkflowNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  catalog?: NodeCatalogEntry;
  hasError?: boolean;
  errorText?: string;
  execStatus?: NodeExecutionStatus;
}

export function WorkflowNodeCard({ data, selected }: NodeProps) {
  const nd = data as WorkflowNodeData;
  const catalog = nd.catalog;
  const Icon = (catalog?.icon && ICON_MAP[catalog.icon]) || SlidersHorizontal;
  const color = catalog?.color || '#6366f1';
  const inputs = catalog?.inputs || (nd.nodeType?.includes('trigger') ? [] : [{ id: 'in', label: 'In' }]);
  const outputs =
    catalog?.outputs ||
    (nd.nodeType === 'if_else'
      ? [
          { id: 'true', label: 'True' },
          { id: 'false', label: 'False' },
        ]
      : [{ id: 'out', label: 'Out' }]);

  const statusRing =
    nd.execStatus === 'running'
      ? 'ring-2 ring-indigo-500 border-indigo-500 shadow-indigo-500/20'
      : nd.execStatus === 'succeeded'
      ? 'border-emerald-500/70'
      : nd.execStatus === 'failed' || nd.execStatus === 'timed_out'
      ? 'border-rose-500/80'
      : nd.hasError
      ? 'border-rose-500/70'
      : selected
      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30'
      : 'border-[var(--border-strong)]';

  return (
    <div
      className={cn(
        'w-56 rounded-xl bg-[var(--bg-surface)] border shadow-lg transition-all relative',
        statusRing
      )}
    >
      {/* Top category accent bar */}
      <div className="h-1.5 w-full rounded-t-[11px]" style={{ backgroundColor: color }} />

      {/* Input Handles */}
      {inputs.map((inp) => (
        <Handle
          key={inp.id}
          type="target"
          position={Position.Left}
          id={inp.id}
          title={inp.label}
        />
      ))}

      {/* Body */}
      <div className="px-3.5 py-2.5 flex items-start gap-2.5">
        <div
          className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border border-white/10"
          style={{ backgroundColor: `${color}20`, color }}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
            {nd.label || catalog?.displayName || nd.nodeType}
          </div>
          <div className="text-[10px] text-[var(--text-muted)] font-mono truncate">
            {catalog?.displayName || nd.nodeType}
          </div>
        </div>

        {/* Status / Validation Icon */}
        <div className="shrink-0 mt-0.5">
          {nd.execStatus === 'running' && <Loader2 className="h-3.5 w-3.5 text-indigo-400 animate-spin" />}
          {nd.execStatus === 'succeeded' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
          {(nd.execStatus === 'failed' || nd.execStatus === 'timed_out') && (
            <XCircle className="h-3.5 w-3.5 text-rose-400" />
          )}
          {nd.execStatus === 'skipped' && <SkipForward className="h-3.5 w-3.5 text-zinc-400" />}
          {!nd.execStatus && nd.hasError && (
            <span title={nd.errorText || 'Configuration error'}>
              <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
            </span>
          )}
        </div>
      </div>

      {/* Multi-branch labels (e.g. If/Else) */}
      {outputs.length > 1 ? (
        <div className="px-3.5 pb-2 pt-0.5 flex flex-col items-end gap-1.5 border-t border-[var(--border-subtle)]/60">
          {outputs.map((out) => (
            <div key={out.id} className="relative w-full flex items-center justify-end pr-1 text-[10px] font-medium">
              <span className={out.id === 'true' ? 'text-emerald-400' : 'text-amber-400'}>
                {out.label}
              </span>
              <Handle
                type="source"
                position={Position.Right}
                id={out.id}
                style={{
                  right: -14,
                  background: out.id === 'true' ? '#10b981' : '#f59e0b',
                }}
                title={out.label}
              />
            </div>
          ))}
        </div>
      ) : (
        outputs.map((out) => (
          <Handle
            key={out.id}
            type="source"
            position={Position.Right}
            id={out.id}
            title={out.label}
          />
        ))
      )}
    </div>
  );
}
