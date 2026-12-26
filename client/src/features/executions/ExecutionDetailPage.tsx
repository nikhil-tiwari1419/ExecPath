import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import { api } from '../../services/api';
import { connectSocket } from '../../services/socket';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, Modal, StatusBadge } from '../../components/ui';
import { formatDateTime, formatDuration } from '../../lib/utils';
import type { AiFailureExplanation, Execution, NodeExecution } from '../../types';

export function ExecutionDetailPage() {
  const { executionId } = useParams<{ executionId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pushToast } = useAppStore();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [retryConfirmOpen, setRetryConfirmOpen] = useState(false);
  const [explanation, setExplanation] = useState<AiFailureExplanation | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['execution-detail', executionId],
    queryFn: () =>
      api.get<{ execution: Execution; nodeExecutions: NodeExecution[] }>(`/executions/${executionId}`),
    enabled: Boolean(executionId),
    refetchInterval: (q) => {
      const s = q.state.data?.execution?.status;
      return s === 'queued' || s === 'running' ? 1500 : false;
    },
  });

  useEffect(() => {
    if (!executionId) return;
    const socket = connectSocket();
    socket.emit('subscribe:execution', executionId);
    const refresh = () => qc.invalidateQueries({ queryKey: ['execution-detail', executionId] });
    socket.on('node:started', refresh);
    socket.on('node:succeeded', refresh);
    socket.on('node:failed', refresh);
    socket.on('node:skipped', refresh);
    socket.on('execution:succeeded', refresh);
    socket.on('execution:failed', refresh);
    socket.on('execution:cancelled', refresh);
    return () => {
      socket.emit('unsubscribe:execution', executionId);
      socket.off('node:started', refresh);
      socket.off('node:succeeded', refresh);
      socket.off('node:failed', refresh);
      socket.off('node:skipped', refresh);
      socket.off('execution:succeeded', refresh);
      socket.off('execution:failed', refresh);
      socket.off('execution:cancelled', refresh);
    };
  }, [executionId, qc]);

  const retryMutation = useMutation({
    mutationFn: () => api.post<{ executionId: string }>(`/executions/${executionId}/retry`),
    onSuccess: (res) => {
      setRetryConfirmOpen(false);
      pushToast({ title: 'Retry execution queued', variant: 'success' });
      navigate(`/executions/${res.executionId}`);
    },
    onError: (err: Error) => pushToast({ title: 'Retry failed', description: err.message, variant: 'error' }),
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.post(`/executions/${executionId}/cancel`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['execution-detail', executionId] });
      pushToast({ title: 'Cancellation requested', variant: 'warning' });
    },
  });

  const explainMutation = useMutation({
    mutationFn: () => api.post<{ explanation: AiFailureExplanation }>(`/ai/executions/${executionId}/explain`),
    onSuccess: (res) => setExplanation(res.explanation),
    onError: (err: Error) => pushToast({ title: 'AI explain failed', description: err.message, variant: 'error' }),
  });

  if (isLoading || !data) {
    return (
      <div className="p-8 text-center text-xs text-[var(--text-muted)]">Loading execution diagnostics...</div>
    );
  }

  const { execution, nodeExecutions } = data;
  const activeNode =
    nodeExecutions.find((n) => n.id === selectedNodeId) ||
    nodeExecutions.find((n) => n.status === 'failed' || n.status === 'timed_out') ||
    nodeExecutions[0] ||
    null;

  const isFailed = execution.status === 'failed' || execution.status === 'timed_out';
  const isActive = execution.status === 'queued' || execution.status === 'running';

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => navigate('/executions')}
            className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Executions
          </button>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {execution.workflowName}
            </h1>
            <StatusBadge status={execution.status} />
            <span className="text-[11px] font-mono text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)]">
              v{execution.versionNumber}
            </span>
          </div>
          <div className="text-xs text-[var(--text-muted)] font-mono">
            ID: {execution.id} · Trigger: {execution.triggerType} · Duration: {formatDuration(execution.durationMs)} · Queue wait: {formatDuration(execution.queueWaitMs)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/workflows/${execution.workflowId}`}>
            <Button variant="secondary" size="sm">Open in Builder</Button>
          </Link>
          {isFailed && (
            <Button
              variant="secondary"
              size="sm"
              loading={explainMutation.isPending}
              onClick={() => explainMutation.mutate()}
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-400" /> AI Explain Failure
            </Button>
          )}
          {isActive ? (
            <Button variant="danger" size="sm" loading={cancelMutation.isPending} onClick={() => cancelMutation.mutate()}>
              <Square className="h-3.5 w-3.5" /> Cancel
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => setRetryConfirmOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" /> Retry / Rerun
            </Button>
          )}
        </div>
      </div>

      {/* Parent retry link */}
      {execution.parentExecutionId && (
        <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
          Retry of execution{' '}
          <Link to={`/executions/${execution.parentExecutionId}`} className="font-mono text-[var(--accent)] hover:underline">
            {execution.parentExecutionId}
          </Link>
        </div>
      )}

      {/* Error banner */}
      {execution.error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-xs">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-rose-300">
              {execution.error.code}
              {execution.error.nodeId && <span className="ml-2 font-mono text-[11px] opacity-80">node: {execution.error.nodeId}</span>}
              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 uppercase">
                {execution.error.isTransient ? 'Transient' : 'Permanent'}
              </span>
            </div>
            <p className="text-rose-200/90">{execution.error.message}</p>
          </div>
        </div>
      )}

      {/* AI Explanation Card */}
      {explanation && (
        <Card className="p-5 border-purple-500/35 bg-purple-500/5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-purple-300 flex items-center gap-2">
              <Sparkles className="h-4 w-4" /> AI Failure Diagnosis
            </h2>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">{explanation.provider}</span>
          </div>
          <p className="text-xs font-medium text-[var(--text-primary)]">{explanation.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Observed Facts
              </div>
              <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                {explanation.facts.map((f, i) => (
                  <li key={i}>• {f}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Suggested Fixes
              </div>
              <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                {explanation.suggestions.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
            <strong className="text-[var(--text-secondary)]">Hypothesis:</strong> {explanation.hypothesis}
            {explanation.note && <span className="block mt-1 italic">{explanation.note}</span>}
          </div>
        </Card>
      )}

      {/* 2-column Node Timeline + I/O Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
            Node Timeline ({nodeExecutions.length})
          </h2>
          {nodeExecutions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">Waiting for worker to start...</p>
          ) : (
            nodeExecutions.map((n) => (
              <button
                key={n.id}
                onClick={() => setSelectedNodeId(n.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  activeNode?.id === n.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-base)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {n.nodeLabel || n.nodeId}
                  </span>
                  <StatusBadge status={n.status} />
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                  <span>{n.nodeType} · attempt {n.attempt}/{n.maxAttempts}</span>
                  <span>{formatDuration(n.durationMs)}</span>
                </div>
              </button>
            ))
          )}
        </Card>

        <Card className="p-5 lg:col-span-2 space-y-4">
          {activeNode ? (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {activeNode.nodeLabel || activeNode.nodeId}
                  </h3>
                  <div className="text-[11px] font-mono text-[var(--text-muted)]">
                    {activeNode.nodeId} ({activeNode.nodeType}) · {formatDateTime(activeNode.startedAt)}
                  </div>
                </div>
                <StatusBadge status={activeNode.status} />
              </div>

              {activeNode.error && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
                  <span className="font-mono font-semibold">{activeNode.error.code}:</span> {activeNode.error.message}
                </div>
              )}

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Input Summary (redacted)
                </div>
                <pre className="p-3 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto max-h-56 text-[var(--text-secondary)]">
                  {activeNode.inputSummary !== null
                    ? JSON.stringify(activeNode.inputSummary, null, 2)
                    : 'No input recorded'}
                </pre>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Output Summary (redacted)
                </div>
                <pre className="p-3 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto max-h-64 text-[var(--text-primary)]">
                  {activeNode.outputSummary !== null
                    ? JSON.stringify(activeNode.outputSummary, null, 2)
                    : activeNode.status === 'skipped'
                    ? 'Node was skipped due to branch routing.'
                    : 'No output produced'}
                </pre>
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--text-muted)] py-10 text-center">Select a node on the left to inspect its logs.</p>
          )}
        </Card>
      </div>

      {/* Retry Confirmation Modal */}
      <Modal
        open={retryConfirmOpen}
        onClose={() => setRetryConfirmOpen(false)}
        title="Confirm Workflow Rerun"
        description="Creates a new linked execution using the same immutable workflow version."
      >
        <p className="text-xs text-[var(--text-secondary)] mb-5">
          If this workflow sends emails, writes spreadsheet rows, or calls mutating external APIs,
          rerunning may repeat those external side effects. Continue?
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRetryConfirmOpen(false)}>Cancel</Button>
          <Button variant="primary" loading={retryMutation.isPending} onClick={() => retryMutation.mutate()}>
            Confirm & Rerun
          </Button>
        </div>
      </Modal>
    </div>
  );
}
