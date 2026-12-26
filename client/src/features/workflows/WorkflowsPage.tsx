import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  GitBranch,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../stores/useAppStore';
import { Button, Card, EmptyState, Input, Modal, Select, StatusBadge } from '../../components/ui';
import { formatRelativeTime } from '../../lib/utils';
import type { Workflow, WorkflowDefinition } from '../../types';

const STARTER_TEMPLATES: { name: string; description: string; definition: WorkflowDefinition }[] = [
  {
    name: 'Blank Manual Workflow',
    description: 'Start fresh with a single Manual Trigger node.',
    definition: {
      schemaVersion: 1,
      nodes: [
        {
          id: 'trigger_1',
          type: 'manual_trigger',
          version: 1,
          position: { x: 120, y: 180 },
          config: {
            label: 'Manual Trigger',
            samplePayload: JSON.stringify(
              { name: 'Ada Lovelace', email: 'ada@example.com', message: 'Hello from ExecPath!' },
              null,
              2
            ),
          },
        },
      ],
      edges: [],
    },
  },
  {
    name: 'Customer Enquiry Triage',
    description: 'Validate email, classify intent with AI, branch with If/Else, and notify team.',
    definition: {
      schemaVersion: 1,
      nodes: [
        {
          id: 'trigger_1',
          type: 'manual_trigger',
          version: 1,
          position: { x: 40, y: 180 },
          config: {
            label: 'Enquiry Received',
            samplePayload: JSON.stringify(
              { name: 'Maya Patel', email: 'maya@acme.io', message: 'We need enterprise pricing and onboarding help.' },
              null,
              2
            ),
          },
        },
        {
          id: 'validate_1',
          type: 'validate_data',
          version: 1,
          position: { x: 300, y: 180 },
          config: {
            label: 'Validate Email',
            failOnError: false,
            rules: [{ field: 'trigger.email', rule: 'email', message: 'Valid customer email required' }],
          },
        },
        {
          id: 'ai_1',
          type: 'ai_classify',
          version: 1,
          position: { x: 560, y: 180 },
          config: {
            label: 'Classify Enquiry',
            text: '{{trigger.message}}',
            categories: 'sales, support, billing, spam',
          },
        },
        {
          id: 'if_1',
          type: 'if_else',
          version: 1,
          position: { x: 820, y: 180 },
          config: {
            label: 'Valid Email?',
            combinator: 'AND',
            conditions: [{ field: 'nodes.validate_1.isValid', operator: 'is_true', value: '' }],
          },
        },
        {
          id: 'email_1',
          type: 'send_email',
          version: 1,
          position: { x: 1100, y: 90 },
          config: {
            label: 'Notify Team',
            to: 'support@example.com',
            subject: '[{{nodes.ai_1.category}}] New enquiry from {{trigger.name}}',
            body: 'From: {{trigger.email}}\nCategory: {{nodes.ai_1.category}}\nMessage: {{trigger.message}}',
            credentialId: '',
          },
        },
        {
          id: 'set_skip',
          type: 'set_data',
          version: 1,
          position: { x: 1100, y: 270 },
          config: {
            label: 'Log Invalid Enquiry',
            keepExisting: false,
            mappings: [
              { key: 'status', value: 'rejected_invalid_email' },
              { key: 'rawEmail', value: '{{trigger.email}}' },
            ],
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger_1', target: 'validate_1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e2', source: 'validate_1', target: 'ai_1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e3', source: 'ai_1', target: 'if_1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e4', source: 'if_1', target: 'email_1', sourceHandle: 'true', targetHandle: 'in' },
        { id: 'e5', source: 'if_1', target: 'set_skip', sourceHandle: 'false', targetHandle: 'in' },
      ],
    },
  },
  {
    name: 'API Data Fetch & Transform',
    description: 'Calls a public HTTPS JSON endpoint and reshapes the output deterministically.',
    definition: {
      schemaVersion: 1,
      nodes: [
        {
          id: 'trigger_1',
          type: 'manual_trigger',
          version: 1,
          position: { x: 80, y: 180 },
          config: { label: 'Manual Trigger', samplePayload: '{\n  "todoId": 1\n}' },
        },
        {
          id: 'http_1',
          type: 'http_request',
          version: 1,
          position: { x: 350, y: 180 },
          config: {
            label: 'Fetch Todo API',
            method: 'GET',
            url: 'https://jsonplaceholder.typicode.com/todos/{{trigger.todoId}}',
            headers: [],
            body: '',
            retries: 1,
            timeoutMs: 10000,
          },
        },
        {
          id: 'set_1',
          type: 'set_data',
          version: 1,
          position: { x: 630, y: 180 },
          config: {
            label: 'Format Result',
            keepExisting: false,
            mappings: [
              { key: 'title', value: '{{nodes.http_1.body.title}}' },
              { key: 'completed', value: '{{nodes.http_1.body.completed}}' },
              { key: 'httpStatus', value: '{{nodes.http_1.status}}' },
            ],
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trigger_1', target: 'http_1', sourceHandle: 'out', targetHandle: 'in' },
        { id: 'e2', source: 'http_1', target: 'set_1', sourceHandle: 'out', targetHandle: 'in' },
      ],
    },
  },
];

export function WorkflowsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { activeWorkspaceId, pushToast } = useAppStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState<'updatedAt' | 'name'>('updatedAt');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set('search', search.trim());
  if (statusFilter !== 'all') queryParams.set('status', statusFilter);
  queryParams.set('sort', sort);
  if (statusFilter === 'archived') queryParams.set('includeArchived', 'true');

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', activeWorkspaceId, search, statusFilter, sort],
    queryFn: () => api.get<{ workflows: Workflow[] }>(`/workspaces/${activeWorkspaceId}/workflows?${queryParams.toString()}`),
    enabled: Boolean(activeWorkspaceId),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const tpl = STARTER_TEMPLATES[selectedTemplateIdx] || STARTER_TEMPLATES[0];
      return api.post<{ workflow: Workflow }>(`/workspaces/${activeWorkspaceId}/workflows`, {
        name: name.trim() || tpl.name,
        description: description.trim() || tpl.description,
        definition: tpl.definition,
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['workflows'] });
      setCreateOpen(false);
      setName('');
      setDescription('');
      pushToast({ title: 'Workflow created', variant: 'success' });
      navigate(`/workflows/${res.workflow.id}`);
    },
    onError: (err: Error) => pushToast({ title: 'Could not create workflow', description: err.message, variant: 'error' }),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.post<{ workflow: Workflow }>(`/workflows/${id}/duplicate`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows'] });
      pushToast({ title: 'Workflow duplicated', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Duplicate failed', description: err.message, variant: 'error' }),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.post(`/workflows/${id}/status`, { status: 'archived' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows'] });
      pushToast({ title: 'Workflow archived', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Archive failed', description: err.message, variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.del(`/workflows/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows'] });
      setDeleteTarget(null);
      pushToast({ title: 'Workflow deleted', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Delete failed', description: err.message, variant: 'error' }),
  });

  const workflows = data?.workflows || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Workflows</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Design, validate, version, and execute automations in your workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('/ai-assistant')}>
            <Sparkles className="h-3.5 w-3.5 text-purple-400" /> Generate with AI
          </Button>
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New Workflow
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
          <Input
            placeholder="Search workflows by name..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
            <option value="all">All active</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="archived">Archived</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as 'updatedAt' | 'name')} className="w-40">
            <option value="updatedAt">Recently updated</option>
            <option value="name">Name (A–Z)</option>
          </Select>
        </div>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse" />
          ))}
        </div>
      ) : workflows.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="No workflows yet"
          description="Create your first automation from a starter template or describe it to the AI Assistant."
          action={
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => navigate('/ai-assistant')}>
                <Sparkles className="h-3.5 w-3.5 text-purple-400" /> AI Assistant
              </Button>
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Create workflow
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {workflows.map((wf) => (
            <Card key={wf.id} className="p-4 flex flex-col justify-between hover:border-[var(--border-strong)] transition-colors group">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button
                    onClick={() => navigate(`/workflows/${wf.id}`)}
                    className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors text-left cursor-pointer truncate"
                  >
                    {wf.name}
                  </button>
                  <StatusBadge status={wf.status} />
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-secondary)] line-clamp-2 min-h-[32px]">
                  {wf.description || 'No description provided.'}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>
                    {wf.draftDefinition?.nodes?.length || 0} nodes · {wf.currentVersion > 0 ? `v${wf.currentVersion}` : 'Unpublished'}
                  </span>
                  <span>Updated {formatRelativeTime(wf.updatedAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {wf.lastExecutionStatus ? (
                      <StatusBadge status={wf.lastExecutionStatus} />
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">No runs yet</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="xs" onClick={() => duplicateMutation.mutate(wf.id)} title="Duplicate">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    {wf.status !== 'archived' && (
                      <Button variant="ghost" size="xs" onClick={() => archiveMutation.mutate(wf.id)} title="Archive">
                        <Archive className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      className="hover:text-rose-400"
                      onClick={() => setDeleteTarget(wf)}
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="secondary" size="xs" onClick={() => navigate(`/workflows/${wf.id}`)}>
                      Open
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Workflow"
        description="Start from a blank canvas or a pre-wired ExecPath starter template."
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">Template</label>
            <div className="space-y-2">
              {STARTER_TEMPLATES.map((tpl, idx) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => {
                    setSelectedTemplateIdx(idx);
                    if (!name) setName(tpl.name);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    selectedTemplateIdx === idx
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-base)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{tpl.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{tpl.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Name *</label>
            <Input
              placeholder="e.g. Customer Enquiry Triage"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Description</label>
            <Input
              placeholder="What does this automation do?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createMutation.isPending}>
              Create & Open Builder
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Workflow"
        description="This permanently removes the workflow, its versions, and execution history."
      >
        <p className="text-xs text-[var(--text-secondary)] mb-5">
          Are you sure you want to delete <strong className="text-[var(--text-primary)]">{deleteTarget?.name}</strong>?
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
          >
            Delete permanently
          </Button>
        </div>
      </Modal>
    </div>
  );
}
