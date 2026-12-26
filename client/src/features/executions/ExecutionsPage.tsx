import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, RefreshCw, Search } from 'lucide-react';
import { api } from '../../services/api';
import { connectSocket } from '../../services/socket';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, EmptyState, Input, Select, StatusBadge } from '../../components/ui';
import { formatDuration, formatRelativeTime } from '../../lib/utils';
import type { Execution } from '../../types';

export function ExecutionsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { activeWorkspaceId } = useAppStore();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (search.trim()) params.set('search', search.trim());

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['executions', activeWorkspaceId, status, search],
    queryFn: () => api.get<{ executions: Execution[] }>(`/workspaces/${activeWorkspaceId}/executions?${params.toString()}`),
    enabled: Boolean(activeWorkspaceId),
    refetchInterval: 10000,
  });

  // Realtime workspace updates
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const socket = connectSocket();
    socket.emit('subscribe:workspace', activeWorkspaceId);
    const refresh = () => qc.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
    socket.on('execution:started', refresh);
    socket.on('execution:succeeded', refresh);
    socket.on('execution:failed', refresh);
    socket.on('execution:cancelled', refresh);
    return () => {
      socket.off('execution:started', refresh);
      socket.off('execution:succeeded', refresh);
      socket.off('execution:failed', refresh);
      socket.off('execution:cancelled', refresh);
    };
  }, [activeWorkspaceId, qc]);

  const executions = data?.executions || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Execution History</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Inspect every workflow run, node timing, redacted payload summary, and retry relationship.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
          <Input
            placeholder="Search by workflow name or execution ID..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="all">All statuses</option>
          <option value="queued">Queued</option>
          <option value="running">Running</option>
          <option value="succeeded">Succeeded</option>
          <option value="failed">Failed</option>
          <option value="timed_out">Timed out</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-[var(--text-muted)]">Loading executions...</div>
        ) : executions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Activity className="h-5 w-5" />}
              title="No matching executions"
              description="Run a workflow manually or via webhook to inspect execution logs here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <th className="py-2.5 px-4 font-medium">Workflow</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Trigger</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium">Duration</th>
                  <th className="py-2.5 px-4 font-medium">Queue Wait</th>
                  <th className="py-2.5 px-4 font-medium">Summary</th>
                  <th className="py-2.5 px-4 font-medium">Started</th>
                </tr>
              </thead>
              <tbody>
                {executions.map((ex) => (
                  <tr
                    key={ex.id}
                    onClick={() => navigate(`/executions/${ex.id}`)}
                    className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-elevated)]/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-[var(--text-primary)]">
                      {ex.workflowName}
                      <div className="text-[10px] font-mono text-[var(--text-muted)]">{ex.id.slice(-8)}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={ex.status} />
                    </td>
                    <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">
                      {ex.triggerType}
                      {ex.isTestRun && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400">
                          test
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">v{ex.versionNumber}</td>
                    <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{formatDuration(ex.durationMs)}</td>
                    <td className="py-3 px-4 font-mono text-[var(--text-muted)]">{formatDuration(ex.queueWaitMs)}</td>
                    <td className="py-3 px-4 text-[var(--text-secondary)] max-w-xs truncate">{ex.summary || '—'}</td>
                    <td className="py-3 px-4 text-[var(--text-muted)] whitespace-nowrap">{formatRelativeTime(ex.queuedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
