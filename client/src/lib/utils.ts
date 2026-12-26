import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(ms?: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return `${m}m ${rem}s`;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) return 'Just now';
  const s = Math.floor(diff / 1000);
  if (s < 60) return 'Just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

export const CATEGORY_META: Record<
  string,
  { label: string; color: string; bgClass: string; textClass: string }
> = {
  trigger: {
    label: 'Trigger',
    color: '#6366f1',
    bgClass: 'bg-indigo-500/12 border-indigo-500/25',
    textClass: 'text-indigo-400',
  },
  data: {
    label: 'Data',
    color: '#0ea5e9',
    bgClass: 'bg-sky-500/12 border-sky-500/25',
    textClass: 'text-sky-400',
  },
  logic: {
    label: 'Logic',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/12 border-amber-500/25',
    textClass: 'text-amber-400',
  },
  action: {
    label: 'Action',
    color: '#10b981',
    bgClass: 'bg-emerald-500/12 border-emerald-500/25',
    textClass: 'text-emerald-400',
  },
  ai: {
    label: 'AI',
    color: '#a855f7',
    bgClass: 'bg-purple-500/12 border-purple-500/25',
    textClass: 'text-purple-400',
  },
};
