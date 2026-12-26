import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Globe, Mail, Sparkles, Table, Webhook } from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, StatusBadge } from '../../components/ui';
import { formatRelativeTime } from '../../lib/utils';
import type { IntegrationItem } from '../../types';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  webhook: Webhook,
  http: Globe,
  email: Mail,
  google_sheets: Table,
  ai: Sparkles,
};

export function IntegrationsPage() {
  const qc = useQueryClient();
  const { activeWorkspaceId, pushToast } = useAppStore();

  const { data, isLoading } = useQuery({
    queryKey: ['integrations', activeWorkspaceId],
    queryFn: () => api.get<{ integrations: IntegrationItem[] }>(`/workspaces/${activeWorkspaceId}/integrations`),
    enabled: Boolean(activeWorkspaceId),
  });

  const connectMutation = useMutation({
    mutationFn: (provider: string) =>
      api.post(`/workspaces/${activeWorkspaceId}/integrations/${provider}/connect`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations', activeWorkspaceId] });
      pushToast({ title: 'Integration connected', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Connection failed', description: err.message, variant: 'error' }),
  });

  const testMutation = useMutation({
    mutationFn: (connectionId: string) => api.post(`/integrations/${connectionId}/test`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations', activeWorkspaceId] });
      pushToast({ title: 'Connection test passed', variant: 'success' });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (connectionId: string) => api.del(`/integrations/${connectionId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations', activeWorkspaceId] });
      pushToast({ title: 'Integration disconnected', variant: 'success' });
    },
  });

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Integrations</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Manage external service connections scoped strictly to your active workspace.
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.integrations || []).map((item) => {
            const Icon = ICONS[item.provider] || Globe;
            return (
              <Card key={item.provider} className="p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.name}</h3>
                        <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">
                          {item.provider}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{item.description}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {item.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                      >
                        <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" /> {cap}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] italic">{item.setupGuide}</p>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {item.lastTestedAt ? `Tested ${formatRelativeTime(item.lastTestedAt)}` : 'Built-in / Ready'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {item.connectionId ? (
                      <>
                        <Button variant="secondary" size="xs" onClick={() => testMutation.mutate(item.connectionId!)}>
                          Test
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="text-rose-400 hover:bg-rose-500/10"
                          onClick={() => disconnectMutation.mutate(item.connectionId!)}
                        >
                          Disconnect
                        </Button>
                      </>
                    ) : (
                      <Button variant="primary" size="xs" onClick={() => connectMutation.mutate(item.provider)}>
                        Connect
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
