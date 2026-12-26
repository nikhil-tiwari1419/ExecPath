import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  Plus,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, EmptyState, StatusBadge } from '../../components/ui';
import { formatDuration, formatRelativeTime } from '../../lib/utils';

interface WorkspaceStats {
  range: string;
  workflows: { total: number; draft: number; active: number; paused: number; archived: number };
  executions: {
    total: number;
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    cancelled: number;
    timed_out: number;
    successRate: number | null;
    avgDurationMs: number;
    avgQueueWaitMs: number;
  };
  timeSeries: { label: string; succeeded: number; failed: number; other: number }[];
  failingWorkflows: { workflowId: string; workflowName: string; failures: number }[];
  recentExecutions: {
    id: string;
    workflowId: string;
    workflowName: string;
    versionNumber: number;
    triggerType: string;
    status: string;
    durationMs: number | null;
    queuedAt: string;
    summary: string;
    errorCode: string | null;
  }[];
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { activeWorkspaceId, workspaces } = useAppStore();
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('7d');
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);

  const { data, isLoading } = useQuery({
    queryKey: ['workspace-stats', activeWorkspaceId, range],
    queryFn: () => api.get<WorkspaceStats>(`/workspaces/${activeWorkspaceId}/stats?range=${range}`),
    enabled: Boolean(activeWorkspaceId),
    refetchInterval: 15000,
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            {activeWs?.name || 'Workspace'} Dashboard
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Monitor workflow health, execution throughput, and recent runs ({range} window).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg p-0.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {(['24h', '7d', '30d'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  range === r
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('/ai-assistant')}>
            <Sparkles className="h-3.5 w-3.5 text-purple-400" /> AI Build
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/workflows')}>
            <Plus className="h-3.5 w-3.5" /> New Workflow
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            Total Workflows
            <GitBranch className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {isLoading ? '—' : data?.workflows.total ?? 0}
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            {data?.workflows.active ?? 0} active · {data?.workflows.draft ?? 0} draft · {data?.workflows.paused ?? 0} paused
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            Executions ({range})
            <Activity className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {isLoading ? '—' : data?.executions.total ?? 0}
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            {data?.executions.succeeded ?? 0} succeeded · {data?.executions.failed ?? 0} failed · {data?.executions.running ?? 0} running
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            Success Rate
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {isLoading
              ? '—'
              : data?.executions.successRate === null || data?.executions.successRate === undefined
              ? 'N/A'
              : `${data.executions.successRate}%`}
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            {data?.executions.total ? 'Derived from completed runs' : 'Run a workflow to collect metrics'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            Avg Execution Duration
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {isLoading ? '—' : formatDuration(data?.executions.avgDurationMs)}
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Avg queue wait: {formatDuration(data?.executions.avgQueueWaitMs)}
          </div>
        </Card>
      </div>

      {/* Chart + Failing Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Execution Activity</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Succeeded vs failed runs over the last {range}</p>
            </div>
          </div>
          {data && data.timeSeries.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="succeeded" name="Succeeded" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-lg">
              No execution records in this time range yet.
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Frequently Failing</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Workflows needing attention ({range})</p>
            </div>
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          </div>
          {data && data.failingWorkflows.length > 0 ? (
            <div className="space-y-2.5">
              {data.failingWorkflows.map((f) => (
                <Link
                  key={f.workflowId}
                  to={`/workflows/${f.workflowId}`}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] transition-colors"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate pr-2">
                    {f.workflowName}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400">
                    {f.failures} fail{f.failures === 1 ? '' : 's'}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              <CheckCircle2 className="h-7 w-7 mx-auto text-emerald-500/60 mb-2" />
              Zero failing workflows in the last {range}.
            </div>
          )}
        </Card>
      </div>

      {/* Recent Executions */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Recent Executions</h2>
          <Link to="/executions" className="text-xs text-[var(--accent)] hover:underline inline-flex items-center gap-1">
            View all <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {data && data.recentExecutions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                  <th className="py-2.5 px-4 font-medium">Workflow</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Trigger</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium">Duration</th>
                  <th className="py-2.5 px-4 font-medium">Started</th>
                </tr>
              </thead>
              <tbody>
                {data.recentExecutions.map((ex) => (
                  <tr
                    key={ex.id}
                    onClick={() => navigate(`/executions/${ex.id}`)}
                    className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-elevated)]/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{ex.workflowName}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={ex.status} />
                    </td>
                    <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">{ex.triggerType}</td>
                    <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">v{ex.versionNumber}</td>
                    <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{formatDuration(ex.durationMs)}</td>
                    <td className="py-3 px-4 text-[var(--text-muted)]">{formatRelativeTime(ex.queuedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={<Activity className="h-5 w-5" />}
              title="No executions yet"
              description="Create a workflow and run a Test Run to see live execution metrics and logs here."
              action={
                <Button variant="primary" size="sm" onClick={() => navigate('/workflows')}>
                  Go to Workflows
                </Button>
              }
            />
          </div>
        )}
      </Card>
    </div>
  );
}
