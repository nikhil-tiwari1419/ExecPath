import { create } from 'zustand';
import type { User, Workspace } from '../types';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error' | 'warning';
}

interface AppState {
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  theme: 'dark' | 'light';
  toasts: ToastItem[];
  setUser: (user: User | null) => void;
  setWorkspaces: (workspaces: Workspace[]) => void;
  setActiveWorkspaceId: (id: string | null) => void;
  toggleTheme: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const savedTheme = (() => {
  try {
    return (localStorage.getItem('execpath_theme') as 'dark' | 'light') || 'dark';
  } catch {
    return 'dark';
  }
})();

const savedWs = (() => {
  try {
    return localStorage.getItem('execpath_workspace_id');
  } catch {
    return null;
  }
})();

export const useAppStore = create<AppState>((set) => ({
  user: null,
  workspaces: [],
  activeWorkspaceId: savedWs,
  theme: savedTheme,
  toasts: [],

  setUser: (user) => set({ user }),
  setWorkspaces: (workspaces) =>
    set((state) => {
      const stillValid = workspaces.some((w) => w.id === state.activeWorkspaceId);
      const nextId = stillValid ? state.activeWorkspaceId : workspaces[0]?.id || null;
      try {
        if (nextId) localStorage.setItem('execpath_workspace_id', nextId);
      } catch {
        // ignore
      }
      return { workspaces, activeWorkspaceId: nextId };
    }),
  setActiveWorkspaceId: (id) => {
    try {
      if (id) localStorage.setItem('execpath_workspace_id', id);
      else localStorage.removeItem('execpath_workspace_id');
    } catch {
      // ignore
    }
    set({ activeWorkspaceId: id });
  },
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem('execpath_theme', next);
      } catch {
        // ignore
      }
      return { theme: next };
    }),
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
