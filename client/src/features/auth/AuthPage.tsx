import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, GitBranch, Lock, Sparkles, Zap } from 'lucide-react';
import { api, setAccessToken } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Input } from '../../components/ui';
import type { User } from '../../types';

export function AuthPage({ initialMode = 'login' }: { initialMode?: 'login' | 'register' }) {
  const navigate = useNavigate();
  const { setUser, pushToast } = useAppStore();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const body = mode === 'login' ? { email, password } : { username, email, password };
      const data = await api.post<{ user: User; accessToken: string }>(endpoint, body);
      setAccessToken(data.accessToken);
      setUser(data.user);
      pushToast({
        title: mode === 'login' ? 'Welcome back!' : 'Workspace ready!',
        description: mode === 'login' ? `Signed in as ${data.user.email}` : 'Your personal ExecPath workspace was created.',
        variant: 'success',
      });
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--bg-base)]">
      {/* Left showcase panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-[#0e0e16] via-[#121226] to-[#0a0a10] border-r border-[var(--border-subtle)] text-white relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(rgba(99,102,241,0.5) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg">
            <GitBranch className="h-5 w-5 text-white" />
          </div>
          <span className="text-lg font-bold tracking-tight">ExecPath</span>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="text-4xl font-bold leading-tight tracking-tight">
            Visual workflow automation built for reliability.
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Compose validated DAG workflows, run jobs asynchronously through background workers,
            protect credentials with AES-256-GCM encryption, and draft automations faster with RAG-grounded AI.
          </p>
          <div className="space-y-3 pt-2">
            {[
              { icon: Zap, text: 'Async DAG engine with retries, timeouts & cancellation' },
              { icon: Lock, text: 'Encrypted secrets vault & SSRF-protected HTTP nodes' },
              { icon: Sparkles, text: 'AI workflow proposals with strict schema validation' },
              { icon: CheckCircle2, text: 'Realtime Socket.IO node-level diagnostics' },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.text} className="flex items-center gap-3 text-sm text-zinc-300">
                  <div className="h-7 w-7 rounded-lg bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center shrink-0">
                    <Icon className="h-3.5 w-3.5 text-indigo-400" />
                  </div>
                  {feat.text}
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 text-xs text-zinc-500">
          ExecPath Platform v1.0 · Zero arbitrary code execution
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
              <GitBranch className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-base">ExecPath</span>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {mode === 'login' ? 'Sign in to ExecPath' : 'Create your account'}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {mode === 'login'
                ? 'Manage your workspaces, workflows, and execution history.'
                : 'Start automating in seconds with an isolated personal workspace.'}
            </p>
          </div>

          <div className="flex rounded-lg p-1 bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Full name
                </label>
                <Input
                  placeholder="Ada Lovelace"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Email address
              </label>
              <Input
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Password
              </label>
              <Input
                type="password"
                placeholder={mode === 'register' ? 'At least 8 characters with letters & numbers' : '••••••••'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'register' ? 8 : 1}
              />
            </div>
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
              {mode === 'login' ? 'Sign in' : 'Create account & workspace'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
