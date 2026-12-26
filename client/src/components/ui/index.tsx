import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  PauseCircle,
  SkipForward,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../stores/useAppStore';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', loading, disabled, children, ...props }, ref) => {
    const variants: Record<string, string> = {
      primary:
        'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-sm border border-transparent',
      secondary:
        'bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)]',
      outline:
        'bg-transparent hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]',
      ghost: 'bg-transparent hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent',
      danger: 'bg-rose-600 hover:bg-rose-500 text-white border border-transparent',
    };
    const sizes: Record<string, string> = {
      xs: 'h-7 px-2.5 text-xs rounded-md gap-1.5',
      sm: 'h-8 px-3 text-xs font-medium rounded-lg gap-1.5',
      md: 'h-9 px-4 text-sm font-medium rounded-lg gap-2',
      lg: 'h-10 px-5 text-sm font-semibold rounded-lg gap-2',
    };
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full h-9 px-3 text-sm rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors',
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors resize-y',
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full h-9 px-3 text-sm rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm',
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const map: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
    active: {
      label: 'Active',
      cls: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
      icon: <CheckCircle2 className="h-3 w-3" />,
    },
    connected: {
      label: 'Connected',
      cls: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
      icon: <CheckCircle2 className="h-3 w-3" />,
    },
    succeeded: {
      label: 'Succeeded',
      cls: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
      icon: <CheckCircle2 className="h-3 w-3" />,
    },
    draft: {
      label: 'Draft',
      cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
      icon: <FileEdit className="h-3 w-3" />,
    },
    disconnected: {
      label: 'Disconnected',
      cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
      icon: <PauseCircle className="h-3 w-3" />,
    },
    paused: {
      label: 'Paused',
      cls: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
      icon: <PauseCircle className="h-3 w-3" />,
    },
    queued: {
      label: 'Queued',
      cls: 'bg-sky-500/12 text-sky-400 border-sky-500/25',
      icon: <Clock className="h-3 w-3" />,
    },
    pending: {
      label: 'Pending',
      cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
      icon: <Clock className="h-3 w-3" />,
    },
    running: {
      label: 'Running',
      cls: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
      icon: <Loader2 className="h-3 w-3 animate-spin" />,
    },
    failed: {
      label: 'Failed',
      cls: 'bg-rose-500/12 text-rose-400 border-rose-500/25',
      icon: <XCircle className="h-3 w-3" />,
    },
    timed_out: {
      label: 'Timed Out',
      cls: 'bg-orange-500/12 text-orange-400 border-orange-500/25',
      icon: <AlertTriangle className="h-3 w-3" />,
    },
    expired: {
      label: 'Expired',
      cls: 'bg-orange-500/12 text-orange-400 border-orange-500/25',
      icon: <AlertTriangle className="h-3 w-3" />,
    },
    needs_attention: {
      label: 'Needs Attention',
      cls: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
      icon: <AlertCircle className="h-3 w-3" />,
    },
    cancelled: {
      label: 'Cancelled',
      cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
      icon: <XCircle className="h-3 w-3" />,
    },
    skipped: {
      label: 'Skipped',
      cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
      icon: <SkipForward className="h-3 w-3" />,
    },
    archived: {
      label: 'Archived',
      cls: 'bg-zinc-500/12 text-zinc-500 border-zinc-500/25',
      icon: <Archive className="h-3 w-3" />,
    },
  };
  const cfg = map[status] || {
    label: status,
    cls: 'bg-zinc-500/12 text-zinc-400 border-zinc-500/25',
    icon: null,
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-full border capitalize',
        cfg.cls,
        className
      )}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 border border-dashed border-[var(--border-subtle)] rounded-xl bg-[var(--bg-surface)]/50">
      <div className="h-11 w-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-sm">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ToastContainer() {
  const { toasts, dismissToast } = useAppStore();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
      {toasts.map((t) => {
        const border =
          t.variant === 'success'
            ? 'border-emerald-500/40'
            : t.variant === 'error'
            ? 'border-rose-500/40'
            : t.variant === 'warning'
            ? 'border-amber-500/40'
            : 'border-[var(--border-strong)]';
        return (
          <div
            key={t.id}
            className={cn(
              'p-3.5 rounded-xl bg-[var(--bg-surface)] border shadow-xl flex items-start gap-2.5 text-xs',
              border
            )}
          >
            <div className="mt-0.5 shrink-0">
              {t.variant === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              {t.variant === 'error' && <XCircle className="h-4 w-4 text-rose-400" />}
              {t.variant === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-400" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-[var(--text-primary)]">{t.title}</div>
              {t.description && (
                <div className="mt-0.5 text-[var(--text-secondary)]">{t.description}</div>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
