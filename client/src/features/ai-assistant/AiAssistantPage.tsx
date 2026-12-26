import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, Textarea } from '../../components/ui';
import { CATEGORY_META } from '../../lib/utils';
import type { AiWorkflowProposal, Workflow } from '../../types';

const EXAMPLE_PROMPTS = [
  'When a customer enquiry webhook arrives, validate the email, classify the message, add the details to Google Sheets, and email the support team.',
  'Fetch data from an external REST API, check if it is valid, and notify the team by email.',
  'Summarize an incoming support message, extract urgency and email, and route using an if/else branch.',
];

export function AiAssistantPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { activeWorkspaceId, pushToast } = useAppStore();
  const [prompt, setPrompt] = useState('');
  const [proposal, setProposal] = useState<AiWorkflowProposal | null>(null);

  const generateMutation = useMutation({
    mutationFn: (p: string) => api.post<{ proposal: AiWorkflowProposal }>('/ai/workflows/generate', { prompt: p }),
    onSuccess: (res) => {
      setProposal(res.proposal);
      pushToast({
        title: 'Workflow proposal ready',
        description: res.proposal.validation.valid
          ? 'Schema-validated and ready for your review.'
          : 'Review validation warnings before saving.',
        variant: res.proposal.validation.valid ? 'success' : 'warning',
      });
    },
    onError: (err: Error) =>
      pushToast({ title: 'AI generation failed', description: err.message, variant: 'error' }),
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!proposal) throw new Error('No proposal to save.');
      return api.post<{ workflow: Workflow }>(`/workspaces/${activeWorkspaceId}/workflows`, {
        name: proposal.name,
        description: proposal.description,
        definition: proposal.definition,
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['workflows'] });
      pushToast({
        title: 'Saved as draft workflow',
        description: 'Review credentials and run a Test Run before activating.',
        variant: 'success',
      });
      navigate(`/workflows/${res.workflow.id}`);
    },
    onError: (err: Error) => pushToast({ title: 'Could not save workflow', description: err.message, variant: 'error' }),
  });

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-400" /> AI Workflow Assistant
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Describe an automation in plain language. ExecPath generates a strict schema-validated proposal grounded in supported node docs — nothing runs or activates without your approval.
          </p>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          What would you like to automate?
        </label>
        <Textarea
          rows={4}
          placeholder="e.g. When a new customer enquiry arrives, validate the email, classify the message, add details to Google Sheets, and notify the support team."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {EXAMPLE_PROMPTS.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPrompt(ex)}
              className="text-[11px] px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-purple-500/40 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer text-left"
            >
              Example {i + 1}: {ex.slice(0, 58)}...
            </button>
          ))}
        </div>
        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={prompt.trim().length < 5}
            loading={generateMutation.isPending}
            onClick={() => generateMutation.mutate(prompt)}
          >
            <Sparkles className="h-3.5 w-3.5" /> Generate Proposal
          </Button>
        </div>
      </Card>

      {proposal && (
        <Card className="p-5 space-y-5 border-purple-500/30">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">{proposal.name}</h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/25 font-medium">
                  {proposal.provider}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{proposal.description}</p>
            </div>
            <Button
              variant="primary"
              loading={approveMutation.isPending}
              onClick={() => approveMutation.mutate()}
            >
              Approve & Save as Draft <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Validation Status */}
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              proposal.validation.valid
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            {proposal.validation.valid ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">
                {proposal.validation.valid
                  ? `Valid DAG (${proposal.validation.stats.nodeCount} nodes, ${proposal.validation.stats.edgeCount} edges)`
                  : `Validation found ${proposal.validation.errors.length} issue(s)`}
              </div>
              {proposal.validation.errors.map((e, i) => (
                <div key={i} className="mt-1 opacity-90">• {e.message}</div>
              ))}
            </div>
          </div>

          {/* Proposed Nodes Pipeline */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-3">
              Proposed Execution Graph
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {proposal.definition.nodes.map((n, idx) => {
                const catKey =
                  n.type.includes('trigger')
                    ? 'trigger'
                    : n.type.startsWith('ai_')
                    ? 'ai'
                    : n.type === 'if_else' || n.type === 'filter'
                    ? 'logic'
                    : n.type === 'set_data' || n.type === 'validate_data'
                    ? 'data'
                    : 'action';
                const cat = CATEGORY_META[catKey];
                return (
                  <React.Fragment key={n.id}>
                    <div className="px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: cat.color }} />
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {String(n.config?.label || n.type)}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                        {n.type} · {n.id}
                      </div>
                    </div>
                    {idx < proposal.definition.nodes.length - 1 && (
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Assumptions / Questions / Warnings / Sources */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {proposal.assumptions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)]">
                <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2">Assumptions</h4>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  {proposal.assumptions.map((a, i) => (
                    <li key={i}>• {a}</li>
                  ))}
                </ul>
              </div>
            )}

            {proposal.questions.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/25">
                <h4 className="text-xs font-semibold text-amber-400 mb-2 flex items-center gap-1.5">
                  <HelpCircle className="h-3.5 w-3.5" /> Follow-up Questions
                </h4>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  {proposal.questions.map((q, i) => (
                    <li key={i}>• {q}</li>
                  ))}
                </ul>
              </div>
            )}

            {proposal.warnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)]">
                <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> Safety Notes
                </h4>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  {proposal.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}

            {proposal.sources.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)]">
                <h4 className="text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-400" /> Grounded Sources (RAG)
                </h4>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  {proposal.sources.map((s, i) => (
                    <li key={i} className="font-mono text-[11px]">
                      {s.title} <span className="text-[var(--text-muted)]">({s.source})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
