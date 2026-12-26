import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Lock, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, EmptyState, Input, Modal, Select } from '../../components/ui';
import { formatRelativeTime } from '../../lib/utils';
import type { CredentialMeta } from '../../types';

export function CredentialsPage() {
  const qc = useQueryClient();
  const { activeWorkspaceId, pushToast } = useAppStore();

  const [createOpen, setCreateOpen] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<CredentialMeta | null>(null);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('http');
  const [authType, setAuthType] = useState('bearer');
  const [secretValue, setSecretValue] = useState('');
  const [headerName, setHeaderName] = useState('X-API-Key');
  const [fromEmail, setFromEmail] = useState('');
  const [newSecret, setNewSecret] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['credentials', activeWorkspaceId],
    queryFn: () => api.get<{ credentials: CredentialMeta[] }>(`/workspaces/${activeWorkspaceId}/credentials`),
    enabled: Boolean(activeWorkspaceId),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const secretPayload =
        authType === 'bearer'
          ? { token: secretValue }
          : authType === 'api_key'
          ? { apiKey: secretValue }
          : authType === 'oauth2'
          ? { accessToken: secretValue }
          : { password: secretValue };

      return api.post(`/workspaces/${activeWorkspaceId}/credentials`, {
        name,
        provider,
        authType,
        secret: secretPayload,
        metadata: {
          headerName: authType === 'api_key' ? headerName : undefined,
          fromEmail: provider === 'email' ? fromEmail : undefined,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
      setCreateOpen(false);
      setName('');
      setSecretValue('');
      pushToast({ title: 'Credential encrypted & saved', description: 'Raw secret is never returned by the API.', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Failed to save credential', description: err.message, variant: 'error' }),
  });

  const rotateMutation = useMutation({
    mutationFn: () =>
      api.patch(`/credentials/${rotateTarget!.id}/rotate`, {
        secret: { value: newSecret, token: newSecret, apiKey: newSecret },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
      setRotateTarget(null);
      setNewSecret('');
      pushToast({ title: 'Credential rotated', variant: 'success' });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.del(`/credentials/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credentials', activeWorkspaceId] });
      pushToast({ title: 'Credential revoked', variant: 'success' });
    },
  });

  const creds = data?.credentials || [];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Credentials Vault</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Secrets are encrypted at rest with AES-256-GCM and decrypted only inside the trusted worker execution path.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add Credential
        </Button>
      </div>

      <div className="p-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-300">
        <Lock className="h-4 w-4 shrink-0 text-emerald-400" />
        Zero-leakage guarantee: API responses never return raw secrets after creation, and logs automatically redact tokens.
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-[var(--text-muted)]">Loading credential metadata...</div>
      ) : creds.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-5 w-5" />}
          title="No saved credentials"
          description="Add Bearer tokens, API keys, SMTP passwords, or OAuth tokens to reuse them securely across workflows."
          action={
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add your first credential
            </Button>
          }
        />
      ) : (
        <Card className="divide-y divide-[var(--border-subtle)]">
          {creds.map((c) => (
            <div key={c.id} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)] truncate">{c.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)] font-mono">
                    {c.provider} · {c.authType} · {c.metadata?.hint || '••••'} · key v{c.keyVersion} · rotated {formatRelativeTime(c.lastRotatedAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button variant="secondary" size="xs" onClick={() => setRotateTarget(c)}>
                  <RefreshCw className="h-3 w-3" /> Rotate
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-rose-400 hover:bg-rose-500/10"
                  onClick={() => revokeMutation.mutate(c.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Encrypted Credential"
        description="Stored with AES-256-GCM encryption and isolated to this workspace."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Name *</label>
            <Input placeholder="e.g. Production CRM API" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Provider</label>
              <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="http">HTTP / REST API</option>
                <option value="email">Email (SMTP)</option>
                <option value="google_sheets">Google Sheets</option>
                <option value="webhook">Webhook</option>
                <option value="custom">Custom</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Auth Type</label>
              <Select value={authType} onChange={(e) => setAuthType(e.target.value)}>
                <option value="bearer">Bearer Token</option>
                <option value="api_key">API Key Header</option>
                <option value="oauth2">OAuth2 Access Token</option>
                <option value="smtp">SMTP Password</option>
              </Select>
            </div>
          </div>
          {authType === 'api_key' && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Header Name</label>
              <Input value={headerName} onChange={(e) => setHeaderName(e.target.value)} placeholder="X-API-Key" />
            </div>
          )}
          {provider === 'email' && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Sender Email</label>
              <Input value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="alerts@company.com" />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Secret Value *</label>
            <Input
              type="password"
              placeholder="Paste token or API key"
              value={secretValue}
              onChange={(e) => setSecretValue(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={createMutation.isPending}>Encrypt & Save</Button>
          </div>
        </form>
      </Modal>

      {/* Rotate Modal */}
      <Modal
        open={Boolean(rotateTarget)}
        onClose={() => setRotateTarget(null)}
        title={`Rotate "${rotateTarget?.name}"`}
        description="Replaces the encrypted secret material while keeping existing workflow references intact."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            rotateMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            type="password"
            placeholder="Enter new secret value"
            value={newSecret}
            onChange={(e) => setNewSecret(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRotateTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={rotateMutation.isPending}>Rotate Secret</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
