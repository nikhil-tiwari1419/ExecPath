import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Blocks,
  ChevronDown,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { api, setAccessToken } from '../services/api';
import { disconnectSocket } from '../services/socket';
import { useAppStore } from '../stores/useAppStore';
import { cn } from '../lib/utils';
import { Button, Input, Modal } from '../components/ui';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/workflows', label: 'Workflows', icon: GitBranch },
  { to: '/executions', label: 'Executions', icon: Activity },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/integrations', label: 'Integrations', icon: Blocks },
  { to: '/credentials', label: 'Credentials', icon: KeyRound },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, workspaces, activeWorkspaceId, setActiveWorkspaceId, setUser, theme, toggleTheme, pushToast } =
    useAppStore();
  const [wsOpen, setWsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDesc, setNewWsDesc] = useState('');

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  const createWsMutation = useMutation({
    mutationFn: () => api.post<{ workspace: { id: string; name: string } }>('/workspaces', { name: newWsName, description: newWsDesc }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['workspaces'] });
      setActiveWorkspaceId(data.workspace.id);
      setCreateOpen(false);
      setNewWsName('');
      setNewWsDesc('');
      pushToast({ title: 'Workspace created', description: `Switched to ${data.workspace.name}`, variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Failed to create workspace', description: err.message, variant: 'error' }),
  });

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    setAccessToken(null);
    disconnectSocket();
    setUser(null);
    qc.clear();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-sm">
            <GitBranch className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-[var(--text-primary)]">
            ExecPath
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
            v1
          </span>
        </div>
        <button
          className="lg:hidden p-1 text-[var(--text-muted)]"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="p-3 relative border-b border-[var(--border-subtle)]">
        <button
          onClick={() => setWsOpen((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] transition-colors cursor-pointer text-left"
        >
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-medium">
              Workspace
            </div>
            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {activeWs?.name || 'Select workspace'}
            </div>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
        </button>

        {wsOpen && (
          <div className="absolute left-3 right-3 top-[68px] z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl p-1.5">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                onClick={() => {
                  setActiveWorkspaceId(ws.id);
                  setWsOpen(false);
                }}
                className={cn(
                  'w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors',
                  ws.id === activeWs?.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                )}
              >
                <span className="truncate">{ws.name}</span>
                <span className="text-[10px] uppercase opacity-70 ml-2">{ws.role}</span>
              </button>
            ))}
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              onClick={() => {
                setWsOpen(false);
                setCreateOpen(true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer font-medium"
            >
              <Plus className="h-3.5 w-3.5" /> New workspace
            </button>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors',
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer user + theme */}
      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
        <div className="flex items-center justify-between px-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
              {user?.username}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              aria-label="Toggle theme"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-base)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] h-full shadow-2xl">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile header */}
        <header className="lg:hidden h-12 px-4 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-lg text-[var(--text-secondary)]"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-semibold text-sm">ExecPath</span>
          <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[120px]">
            {activeWs?.name}
          </span>
        </header>

        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {/* Create Workspace Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Workspace"
        description="Isolate workflows, executions, integrations, and encrypted credentials."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newWsName.trim().length < 2) return;
            createWsMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Workspace name *
            </label>
            <Input
              placeholder="e.g. Growth Ops"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              required
              minLength={2}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Description (optional)
            </label>
            <Input
              placeholder="Automations for customer enquiries and reporting"
              value={newWsDesc}
              onChange={(e) => setNewWsDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createWsMutation.isPending}>
              Create workspace
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
