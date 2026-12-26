import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, Trash2, UserPlus } from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, Input, Select } from '../../components/ui';
import { formatDateTime } from '../../lib/utils';

export function SettingsPage() {
  const qc = useQueryClient();
  const { activeWorkspaceId, workspaces, user, setUser, pushToast } = useAppStore();
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);

  const [tab, setTab] = useState<'workspace' | 'members' | 'audit' | 'profile'>('workspace');
  const [wsName, setWsName] = useState(activeWs?.name || '');
  const [wsDesc, setWsDesc] = useState(activeWs?.description || '');
  const [timezone, setTimezone] = useState(activeWs?.settings?.timezone || 'UTC');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [profileName, setProfileName] = useState(user?.username || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');

  const membersQuery = useQuery({
    queryKey: ['members', activeWorkspaceId],
    queryFn: () =>
      api.get<{
        members: { id: string; username: string; email: string; role: string; joinedAt: string }[];
      }>(`/workspaces/${activeWorkspaceId}/members`),
    enabled: Boolean(activeWorkspaceId) && tab === 'members',
  });

  const auditQuery = useQuery({
    queryKey: ['audit', activeWorkspaceId],
    queryFn: () =>
      api.get<{
        events: { id: string; action: string; resourceType: string; actor: { username: string; email: string } | null; createdAt: string; requestId: string }[];
      }>(`/workspaces/${activeWorkspaceId}/audit`),
    enabled: Boolean(activeWorkspaceId) && tab === 'audit',
  });

  const updateWsMutation = useMutation({
    mutationFn: () =>
      api.patch(`/workspaces/${activeWorkspaceId}`, {
        name: wsName,
        description: wsDesc,
        settings: { timezone },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workspaces'] });
      pushToast({ title: 'Workspace settings updated', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Update failed', description: err.message, variant: 'error' }),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post(`/workspaces/${activeWorkspaceId}/invitations`, { email: inviteEmail, role: inviteRole }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['members', activeWorkspaceId] });
      setInviteEmail('');
      pushToast({ title: 'Member added to workspace', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Invite failed', description: err.message, variant: 'error' }),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => api.del(`/workspaces/${activeWorkspaceId}/members/${memberId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['members', activeWorkspaceId] });
      pushToast({ title: 'Member removed', variant: 'success' });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: () => api.patch<{ user: typeof user }>('/users/me', { username: profileName, jobTitle }),
    onSuccess: (res) => {
      if (res.user) setUser(res.user);
      pushToast({ title: 'Profile updated', variant: 'success' });
    },
  });

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Settings</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Manage workspace configuration, team permissions, audit logs, and your profile.
        </p>
      </div>

      <div className="flex gap-1 border-b border-[var(--border-subtle)]">
        {[
          { id: 'workspace', label: 'Workspace' },
          { id: 'members', label: 'Team & Roles' },
          { id: 'audit', label: 'Audit Log' },
          { id: 'profile', label: 'My Profile' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'workspace' && (
        <Card className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Workspace name</label>
            <Input value={wsName} onChange={(e) => setWsName(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
            <Input value={wsDesc} onChange={(e) => setWsDesc(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Timezone</label>
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {['UTC', 'Asia/Kolkata', 'America/New_York', 'America/Los_Angeles', 'Europe/London'].map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" loading={updateWsMutation.isPending} onClick={() => updateWsMutation.mutate()}>
              Save Changes
            </Button>
          </div>
        </Card>
      )}

      {tab === 'members' && (
        <div className="space-y-4">
          <Card className="p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <Input
                placeholder="Registered user email..."
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
                className="flex-1"
              />
              <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="w-32">
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="operator">Operator</option>
                <option value="viewer">Viewer</option>
              </Select>
              <Button type="submit" variant="primary" size="sm" loading={inviteMutation.isPending}>
                <UserPlus className="h-3.5 w-3.5" /> Add
              </Button>
            </form>
          </Card>

          <Card className="divide-y divide-[var(--border-subtle)]">
            {(membersQuery.data?.members || []).map((m) => (
              <div key={m.id} className="p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-[var(--text-primary)]">{m.username}</div>
                  <div className="text-xs text-[var(--text-muted)]">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] uppercase font-medium px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                    {m.role}
                  </span>
                  {m.role !== 'owner' && (
                    <Button variant="ghost" size="xs" className="text-rose-400" onClick={() => removeMemberMutation.mutate(m.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'audit' && (
        <Card className="divide-y divide-[var(--border-subtle)]">
          {(auditQuery.data?.events || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">No audit events recorded yet.</div>
          ) : (
            auditQuery.data?.events.map((ev) => (
              <div key={ev.id} className="p-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Shield className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                  <div className="truncate">
                    <span className="font-mono font-medium text-[var(--text-primary)]">{ev.action}</span>
                    {ev.actor && (
                      <span className="text-[var(--text-muted)]"> by {ev.actor.username}</span>
                    )}
                  </div>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">{formatDateTime(ev.createdAt)}</span>
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'profile' && (
        <Card className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Email</label>
            <Input value={user?.email || ''} disabled className="opacity-70" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Display name</label>
            <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Role / Title</label>
            <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Automation Engineer" />
          </div>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" loading={updateProfileMutation.isPending} onClick={() => updateProfileMutation.mutate()}>
              Save Profile
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
