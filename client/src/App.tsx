import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { api } from './services/api';
import { useAppStore } from './stores/useAppStore';
import { AppLayout } from './app/Layout';
import { AuthPage } from './features/auth/AuthPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { WorkflowsPage } from './features/workflows/WorkflowsPage';
import { WorkflowEditorPage } from './features/workflow-editor/WorkflowEditorPage';
import { ExecutionsPage } from './features/executions/ExecutionsPage';
import { ExecutionDetailPage } from './features/executions/ExecutionDetailPage';
import { IntegrationsPage } from './features/integrations/IntegrationsPage';
import { CredentialsPage } from './features/credentials/CredentialsPage';
import { AiAssistantPage } from './features/ai-assistant/AiAssistantPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { ToastContainer } from './components/ui';
import type { User, Workspace } from './types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedShell({ children }: { children: React.ReactNode }) {
  const { user, setUser, setWorkspaces } = useAppStore();
  const [checked, setChecked] = useState(Boolean(user));

  useEffect(() => {
    if (user) {
      setChecked(true);
      return;
    }
    api
      .get<{ user: User }>('/users/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setChecked(true));
  }, [user, setUser]);

  const wsQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api.get<{ workspaces: Workspace[] }>('/workspaces'),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (wsQuery.data?.workspaces) {
      setWorkspaces(wsQuery.data.workspaces);
    }
  }, [wsQuery.data?.workspaces, setWorkspaces]);

  if (!checked) {
    return (
      <div className="h-screen flex items-center justify-center bg-[var(--bg-base)] text-xs text-[var(--text-muted)]">
        Loading ExecPath...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function App() {
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage initialMode="login" />} />
          <Route path="/register" element={<AuthPage initialMode="register" />} />

          {/* Full-screen Visual Workflow Builder */}
          <Route
            path="/workflows/:workflowId"
            element={
              <ProtectedShell>
                <WorkflowEditorPage />
              </ProtectedShell>
            }
          />

          {/* Sidebar Workbench Layout */}
          <Route
            element={
              <ProtectedShell>
                <AppLayout />
              </ProtectedShell>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/workflows" element={<WorkflowsPage />} />
            <Route path="/executions" element={<ExecutionsPage />} />
            <Route path="/executions/:executionId" element={<ExecutionDetailPage />} />
            <Route path="/ai-assistant" element={<AiAssistantPage />} />
            <Route path="/integrations" element={<IntegrationsPage />} />
            <Route path="/credentials" element={<CredentialsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        <ToastContainer />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
