import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChangeset,
  type EdgeChangeset,
} from '@xyflow/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  History,
  KeyRound,
  Play,
  Redo2,
  Rocket,
  Save,
  Search,
  ShieldCheck,
  Undo2,
  Webhook,
} from 'lucide-react';
import { api } from '../../services/api';
import { connectSocket } from '../../services/socket';
import { useAppStore } from '../../stores/useAppStore';
import { useEditorStore } from '../../stores/useEditorStore';
import { CATEGORY_META, formatDateTime, formatDuration } from '../../lib/utils';
import { Button, Input, Modal, StatusBadge, Textarea } from '../../components/ui';
import { WorkflowNodeCard, type WorkflowNodeData } from './WorkflowNodeCard';
import { NodeConfigPanel } from './NodeConfigPanel';
import type {
  CredentialMeta,
  Execution,
  NodeCatalogEntry,
  NodeExecutionStatus,
  ValidationResult,
  Workflow,
  WorkflowEdgeDefinition,
  WorkflowNodeDefinition,
} from '../../types';

const nodeTypes = { execNode: WorkflowNodeCard };

function EditorCanvasInner() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const { pushToast } = useAppStore();

  const {
    nodes,
    edges,
    selectedNodeId,
    dirty,
    rightTab,
    validation,
    nodeStatuses,
    past,
    future,
    loadDefinition,
    setNodesAndEdges,
    addNode,
    updateNodeConfig,
    updateNodePosition,
    deleteNode,
    duplicateNode,
    selectNode,
    selectEdge,
    setRightTab,
    setValidation,
    setNodeStatus,
    clearNodeStatuses,
    markSaved,
    undo,
    redo,
  } = useEditorStore();

  const [workflowName, setWorkflowName] = useState('');
  const [paletteSearch, setPaletteSearch] = useState('');
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [runPayload, setRunPayload] = useState(
    '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com",\n  "message": "We need enterprise pricing and onboarding help."\n}'
  );
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const loadedWfIdRef = useRef<string | null>(null);

  const wfQuery = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => api.get<{ workflow: Workflow; validation: ValidationResult }>(`/workflows/${workflowId}`),
    enabled: Boolean(workflowId),
  });

  const nodesCatalogQuery = useQuery({
    queryKey: ['node-catalog'],
    queryFn: () => api.get<{ nodes: NodeCatalogEntry[] }>('/nodes'),
    staleTime: 5 * 60 * 1000,
  });

  const wf = wfQuery.data?.workflow;

  const credsQuery = useQuery({
    queryKey: ['credentials', wf?.workspaceId],
    queryFn: () => api.get<{ credentials: CredentialMeta[] }>(`/workspaces/${wf?.workspaceId}/credentials`),
    enabled: Boolean(wf?.workspaceId),
  });

  const versionsQuery = useQuery({
    queryKey: ['workflow-versions', workflowId],
    queryFn: () =>
      api.get<{
        versions: { id: string; version: number; summary: string; nodeCount: number; edgeCount: number; publishedBy: { username: string } | null; createdAt: string }[];
      }>(`/workflows/${workflowId}/versions`),
    enabled: Boolean(workflowId) && versionsOpen,
  });

  const activeExecQuery = useQuery({
    queryKey: ['execution-live', activeExecutionId],
    queryFn: () => api.get<{ execution: Execution; nodeExecutions: { nodeId: string; status: NodeExecutionStatus; nodeLabel: string; durationMs: number | null; error: { message: string } | null }[] }>(`/executions/${activeExecutionId}`),
    enabled: Boolean(activeExecutionId),
    refetchInterval: (query) => {
      const st = query.state.data?.execution?.status;
      return st === 'queued' || st === 'running' ? 1200 : false;
    },
  });

  // Load definition into Zustand once per workflow load
  useEffect(() => {
    if (wf && loadedWfIdRef.current !== wf.id) {
      loadedWfIdRef.current = wf.id;
      setWorkflowName(wf.name);
      loadDefinition(wf.draftDefinition, wfQuery.data?.validation || null);
      const trigger = wf.draftDefinition?.nodes?.find((n) => n.type === 'manual_trigger');
      if (trigger?.config?.samplePayload) {
        setRunPayload(
          typeof trigger.config.samplePayload === 'string'
            ? trigger.config.samplePayload
            : JSON.stringify(trigger.config.samplePayload, null, 2)
        );
      }
      setTimeout(() => fitView({ padding: 0.2 }), 80);
    }
  }, [wf, wfQuery.data?.validation, loadDefinition, fitView]);

  // Warn on unsaved changes when leaving tab
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Live Socket.IO updates for active test run
  useEffect(() => {
    if (!activeExecutionId) return;
    const socket = connectSocket();
    socket.emit('subscribe:execution', activeExecutionId);

    const onNodeEvent = (payload: { nodeId?: string; status?: NodeExecutionStatus }) => {
      if (payload.nodeId && payload.status) {
        setNodeStatus(payload.nodeId, payload.status);
      }
      qc.invalidateQueries({ queryKey: ['execution-live', activeExecutionId] });
    };
    const onExecDone = () => {
      qc.invalidateQueries({ queryKey: ['execution-live', activeExecutionId] });
      qc.invalidateQueries({ queryKey: ['workflow', workflowId] });
      qc.invalidateQueries({ queryKey: ['executions'] });
    };

    socket.on('node:started', onNodeEvent);
    socket.on('node:succeeded', onNodeEvent);
    socket.on('node:failed', onNodeEvent);
    socket.on('node:skipped', onNodeEvent);
    socket.on('execution:succeeded', onExecDone);
    socket.on('execution:failed', onExecDone);
    socket.on('execution:cancelled', onExecDone);

    return () => {
      socket.emit('unsubscribe:execution', activeExecutionId);
      socket.off('node:started', onNodeEvent);
      socket.off('node:succeeded', onNodeEvent);
      socket.off('node:failed', onNodeEvent);
      socket.off('node:skipped', onNodeEvent);
      socket.off('execution:succeeded', onExecDone);
      socket.off('execution:failed', onExecDone);
      socket.off('execution:cancelled', onExecDone);
    };
  }, [activeExecutionId, qc, setNodeStatus, workflowId]);

  // Sync polled node statuses as Socket disconnect fallback
  useEffect(() => {
    const list = activeExecQuery.data?.nodeExecutions;
    if (!list) return;
    for (const ne of list) {
      setNodeStatus(ne.nodeId, ne.status);
    }
  }, [activeExecQuery.data?.nodeExecutions, setNodeStatus]);

  const catalogMap = useMemo(() => {
    const m = new Map<string, NodeCatalogEntry>();
    for (const entry of nodesCatalogQuery.data?.nodes || []) m.set(entry.type, entry);
    return m;
  }, [nodesCatalogQuery.data?.nodes]);

  // Save draft mutation (with optimistic concurrency revision check!)
  const saveMutation = useMutation({
    mutationFn: () =>
      api.patch<{ workflow: Workflow; validation: ValidationResult }>(`/workflows/${workflowId}`, {
        name: workflowName.trim() || wf?.name,
        definition: { schemaVersion: 1, nodes, edges },
        expectedRevision: wf?.revision,
      }),
    onSuccess: (res) => {
      qc.setQueryData(['workflow', workflowId], res);
      setValidation(res.validation);
      markSaved();
      pushToast({ title: 'Workflow saved', description: `Revision ${res.workflow.revision}`, variant: 'success' });
    },
    onError: (err: Error) => {
      pushToast({ title: 'Save failed', description: err.message, variant: 'error' });
    },
  });

  // Validate mutation
  const validateMutation = useMutation({
    mutationFn: () =>
      api.post<ValidationResult>('/workflows/validate', {
        definition: { schemaVersion: 1, nodes, edges },
        requireTrigger: true,
      }),
    onSuccess: (res) => {
      setValidation(res);
      setRightTab('validate');
      pushToast({
        title: res.valid ? 'Workflow is valid' : 'Validation errors found',
        description: res.valid ? `${res.stats.nodeCount} nodes ready to run.` : `${res.errors.length} error(s) need attention.`,
        variant: res.valid ? 'success' : 'warning',
      });
    },
  });

  // Publish immutable version mutation
  const publishMutation = useMutation({
    mutationFn: async () => {
      if (dirty) {
        await api.patch(`/workflows/${workflowId}`, {
          name: workflowName.trim() || wf?.name,
          definition: { schemaVersion: 1, nodes, edges },
        });
        markSaved();
      }
      return api.post<{ workflow: Workflow; version: { version: number } }>(`/workflows/${workflowId}/publish`, {
        activate: true,
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['workflow', workflowId] });
      qc.invalidateQueries({ queryKey: ['workflows'] });
      pushToast({
        title: `Published v${res.version.version}`,
        description: 'Workflow is now Active and locked to this immutable version.',
        variant: 'success',
      });
    },
    onError: (err: Error) => pushToast({ title: 'Publish failed', description: err.message, variant: 'error' }),
  });

  // Test Run mutation
  const runMutation = useMutation({
    mutationFn: async (inputObj: Record<string, unknown>) => {
      if (dirty) {
        await api.patch(`/workflows/${workflowId}`, {
          name: workflowName.trim() || wf?.name,
          definition: { schemaVersion: 1, nodes, edges },
        });
        markSaved();
      }
      return api.post<{ executionId: string }>(`/workflows/${workflowId}/runs`, {
        input: inputObj,
        isTestRun: true,
        useDraft: true,
      });
    },
    onSuccess: (res) => {
      clearNodeStatuses();
      setActiveExecutionId(res.executionId);
      setRunModalOpen(false);
      setRightTab('execution');
      pushToast({ title: 'Test execution queued', description: 'Streaming live node status...', variant: 'success' });
    },
    onError: (err: Error) => pushToast({ title: 'Failed to start run', description: err.message, variant: 'error' }),
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (versionId: string) =>
      api.post<{ workflow: Workflow; restoredVersion: number }>(`/workflows/${workflowId}/restore/${versionId}`),
    onSuccess: (res) => {
      qc.setQueryData(['workflow', workflowId], { workflow: res.workflow, validation });
      loadDefinition(res.workflow.draftDefinition);
      setVersionsOpen(false);
      pushToast({
        title: `Restored v${res.restoredVersion}`,
        description: 'Loaded into a new draft revision without erasing version history.',
        variant: 'success',
      });
    },
  });

  const rotateSecretMutation = useMutation({
    mutationFn: () => api.post<{ secret: string; webhookUrl: string }>(`/workflows/${workflowId}/webhook/rotate`),
    onSuccess: (res) => {
      setRotatedSecret(res.secret);
      qc.invalidateQueries({ queryKey: ['workflow', workflowId] });
      pushToast({ title: 'Webhook secret rotated', description: 'Copy it now — it will not be shown again.', variant: 'warning' });
    },
  });

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveMutation.mutate();
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (!inInput && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saveMutation, undo, redo]);

  // Convert domain nodes/edges to React Flow format
  const errorByNode = useMemo(() => {
    const m = new Map<string, string>();
    for (const err of validation?.errors || []) {
      if (err.nodeId) m.set(err.nodeId, err.message);
    }
    return m;
  }, [validation]);

  const rfNodes: Node<WorkflowNodeData>[] = useMemo(
    () =>
      nodes.map((n) => {
        const cat = catalogMap.get(n.type);
        return {
          id: n.id,
          type: 'execNode',
          position: n.position,
          selected: n.id === selectedNodeId,
          data: {
            nodeType: n.type,
            label: String(n.config?.label || cat?.displayName || n.type),
            catalog: cat,
            hasError: errorByNode.has(n.id),
            errorText: errorByNode.get(n.id),
            execStatus: nodeStatuses[n.id],
          },
        };
      }),
    [nodes, catalogMap, selectedNodeId, errorByNode, nodeStatuses]
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle || undefined,
        targetHandle: e.targetHandle || undefined,
        animated: nodeStatuses[e.source] === 'running' || nodeStatuses[e.target] === 'running',
        label: e.sourceHandle === 'true' ? 'true' : e.sourceHandle === 'false' ? 'false' : undefined,
        style:
          e.sourceHandle === 'true'
            ? { stroke: '#10b981' }
            : e.sourceHandle === 'false'
            ? { stroke: '#f59e0b' }
            : undefined,
      })),
    [edges, nodeStatuses]
  );

  const handleNodesChange = useCallback(
    (changeset: NodeChangeset<Node<WorkflowNodeData>>) => {
      const list = changeset.toArray();
      const updated = changeset.applyTo(rfNodes);
      for (const ch of list) {
        if (ch.type === 'position' && ch.position && !ch.dragging) {
          updateNodePosition(ch.id, ch.position);
        } else if (ch.type === 'remove') {
          deleteNode(ch.id);
        } else if (ch.type === 'select' && ch.selected) {
          selectNode(ch.id);
        }
      }
      // Keep live dragging smooth by syncing position changes
      if (list.some((c) => c.type === 'position' && c.dragging && c.position)) {
        const nextNodes: WorkflowNodeDefinition[] = nodes.map((n) => {
          const rf = updated.find((u) => u.id === n.id);
          return rf ? { ...n, position: rf.position } : n;
        });
        setNodesAndEdges(nextNodes, edges, false);
      }
    },
    [rfNodes, nodes, edges, updateNodePosition, deleteNode, selectNode, setNodesAndEdges]
  );

  const handleEdgesChange = useCallback(
    (changeset: EdgeChangeset<Edge>) => {
      const list = changeset.toArray();
      const nextRf = changeset.applyTo(rfEdges);
      if (list.some((c) => c.type === 'remove')) {
        const nextEdges: WorkflowEdgeDefinition[] = nextRf.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle || null,
          targetHandle: e.targetHandle || null,
        }));
        setNodesAndEdges(nodes, nextEdges, true);
      }
    },
    [rfEdges, nodes, setNodesAndEdges]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      const newEdge: Edge = {
        ...conn,
        id: `e_${conn.source}_${conn.sourceHandle || 'out'}_${conn.target}`,
      };
      const merged = addEdge(newEdge, rfEdges).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle || null,
        targetHandle: e.targetHandle || null,
      }));
      setNodesAndEdges(nodes, merged, true);
    },
    [rfEdges, nodes, setNodesAndEdges]
  );

  const spawnNode = useCallback(
    (entry: NodeCatalogEntry, position?: { x: number; y: number }) => {
      const id = `${entry.type}_${Math.random().toString(36).slice(2, 6)}`;
      const fallbackPos = { x: 180 + (nodes.length % 4) * 70, y: 120 + (nodes.length % 5) * 65 };
      addNode({
        id,
        type: entry.type,
        version: entry.version,
        position: position || fallbackPos,
        config: structuredClone(entry.defaultConfig),
      });
    },
    [addNode, nodes.length]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const nodeType = e.dataTransfer.getData('application/execpath-node');
      const entry = catalogMap.get(nodeType);
      if (!entry) return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      spawnNode(entry, pos);
    },
    [catalogMap, screenToFlowPosition, spawnNode]
  );

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedCatalog = selectedNode ? catalogMap.get(selectedNode.type) || null : null;

  const groupedPalette = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    const groups: Record<string, NodeCatalogEntry[]> = {};
    for (const entry of nodesCatalogQuery.data?.nodes || []) {
      if (q && !`${entry.displayName} ${entry.description} ${entry.category}`.toLowerCase().includes(q)) continue;
      if (!groups[entry.category]) groups[entry.category] = [];
      groups[entry.category].push(entry);
    }
    return groups;
  }, [nodesCatalogQuery.data?.nodes, paletteSearch]);

  if (wfQuery.isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[var(--bg-base)] text-xs text-[var(--text-muted)]">
        Loading visual workflow builder...
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[var(--bg-base)] overflow-hidden">
      {/* Top Toolbar */}
      <header className="h-14 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="xs" onClick={() => navigate('/workflows')} title="Back to Workflows">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <input
            value={workflowName}
            onChange={(e) => {
              setWorkflowName(e.target.value);
              useEditorStore.setState({ dirty: true });
            }}
            className="bg-transparent text-sm font-semibold text-[var(--text-primary)] px-2 py-1 rounded hover:bg-[var(--bg-elevated)] focus:bg-[var(--bg-base)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] min-w-[140px] max-w-[260px]"
            aria-label="Workflow name"
          />
          {wf && <StatusBadge status={wf.status} />}
          {wf && wf.currentVersion > 0 && (
            <span className="hidden sm:inline text-[11px] font-mono text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)]">
              v{wf.currentVersion}
            </span>
          )}
          {dirty && (
            <span className="text-[10px] font-medium text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-full">
              Unsaved
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="xs" onClick={undo} disabled={past.length === 0} title="Undo (Ctrl+Z)">
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="xs" onClick={redo} disabled={future.length === 0} title="Redo (Ctrl+Y)">
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
          <div className="h-5 w-px bg-[var(--border-subtle)] mx-1 hidden sm:block" />
          <Button variant="ghost" size="xs" onClick={() => setWebhookOpen(true)} title="Webhook Endpoint">
            <Webhook className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setVersionsOpen(true)} title="Version History">
            <History className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={validateMutation.isPending}
            onClick={() => validateMutation.mutate()}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> <span className="hidden md:inline">Validate</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            <Save className="h-3.5 w-3.5" /> <span className="hidden md:inline">Save</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setRunModalOpen(true)}>
            <Play className="h-3.5 w-3.5 text-emerald-400" /> Test Run
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={publishMutation.isPending}
            onClick={() => publishMutation.mutate()}
          >
            <Rocket className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Publish</span>
          </Button>
        </div>
      </header>

      {/* Main 3-column workbench */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Node Palette */}
        <aside className="w-60 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[var(--border-subtle)]">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
              <Input
                placeholder="Search nodes..."
                className="pl-8 h-8 text-xs"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
              />
            </div>
            <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">Click or drag onto canvas</p>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {Object.entries(groupedPalette).map(([cat, entries]) => {
              const meta = CATEGORY_META[cat];
              return (
                <div key={cat}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta?.color || '#6366f1' }} />
                    {meta?.label || cat}
                  </div>
                  <div className="space-y-1.5">
                    {entries.map((entry) => (
                      <button
                        key={entry.type}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/execpath-node', entry.type);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={() => spawnNode(entry)}
                        className="w-full text-left p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] transition-colors cursor-grab active:cursor-grabbing"
                      >
                        <div className="text-xs font-medium text-[var(--text-primary)]">{entry.displayName}</div>
                        <div className="text-[10px] text-[var(--text-muted)] line-clamp-1">{entry.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center React Flow Canvas */}
        <div
          className="flex-1 relative bg-[var(--bg-canvas)]"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={onDrop}
        >
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onPaneClick={() => {
              selectNode(null);
              selectEdge(null);
            }}
            snapToGrid
            snapGrid={[16, 16]}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--grid-dot)" />
            <Controls showInteractive={false} />
            <MiniMap
              nodeColor={(n) => ((n.data as WorkflowNodeData)?.catalog?.color || '#6366f1')}
              maskColor="rgba(0,0,0,0.35)"
            />
          </ReactFlow>
        </div>

        {/* Right Inspector Drawer */}
        <aside className="w-80 shrink-0 border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col overflow-hidden">
          <div className="flex border-b border-[var(--border-subtle)] shrink-0">
            {[
              { id: 'config', label: 'Config' },
              {
                id: 'validate',
                label: `Checks${validation?.errors.length ? ` (${validation.errors.length})` : ''}`,
              },
              { id: 'execution', label: 'Run Log' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setRightTab(tab.id as 'config' | 'validate' | 'execution')}
                className={`flex-1 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  rightTab === tab.id
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {rightTab === 'config' &&
              (selectedNode && selectedCatalog ? (
                <NodeConfigPanel
                  node={selectedNode}
                  catalog={selectedCatalog}
                  credentials={credsQuery.data?.credentials || []}
                  onChangeConfig={(cfg) => updateNodeConfig(selectedNode.id, cfg)}
                  onDuplicate={() => duplicateNode(selectedNode.id)}
                  onDelete={() => deleteNode(selectedNode.id)}
                />
              ) : (
                <div className="p-6 text-center text-xs text-[var(--text-muted)] space-y-2 mt-10">
                  <p className="font-medium text-[var(--text-secondary)]">Select a node on the canvas</p>
                  <p>Click any node to configure its parameters, credentials, and template expressions.</p>
                </div>
              ))}

            {rightTab === 'validate' && (
              <div className="p-4 overflow-y-auto h-full space-y-3">
                {!validation ? (
                  <p className="text-xs text-[var(--text-muted)]">Click Validate to inspect the workflow DAG.</p>
                ) : (
                  <>
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                        validation.valid
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {validation.valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                      <span className="font-medium">
                        {validation.valid ? 'DAG passed all checks' : `${validation.errors.length} error(s) found`}
                      </span>
                    </div>

                    {validation.errors.map((err, i) => (
                      <button
                        key={i}
                        onClick={() => err.nodeId && selectNode(err.nodeId)}
                        className="w-full text-left p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <div className="font-mono text-[10px] text-rose-400">{err.code}</div>
                        <div className="mt-0.5">{err.message}</div>
                      </button>
                    ))}

                    {validation.warnings.map((w, i) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex gap-2"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                        <div>
                          <div className="font-mono text-[10px] text-amber-400">{w.code}</div>
                          <div>{w.message}</div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {rightTab === 'execution' && (
              <div className="p-4 overflow-y-auto h-full space-y-3">
                {!activeExecutionId ? (
                  <div className="text-center py-8 text-xs text-[var(--text-muted)] space-y-3">
                    <p>Run a Test Run to watch live node execution status and jump into detailed logs.</p>
                    <Button variant="primary" size="sm" onClick={() => setRunModalOpen(true)}>
                      <Play className="h-3.5 w-3.5" /> Start Test Run
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <StatusBadge status={activeExecQuery.data?.execution?.status || 'queued'} />
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">
                        {formatDuration(activeExecQuery.data?.execution?.durationMs)}
                      </span>
                    </div>
                    {activeExecQuery.data?.execution?.summary && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {activeExecQuery.data.execution.summary}
                      </p>
                    )}
                    <div className="space-y-2 pt-1">
                      {(activeExecQuery.data?.nodeExecutions || []).map((ne, idx) => (
                        <div
                          key={`${ne.nodeId}-${idx}`}
                          onClick={() => selectNode(ne.nodeId)}
                          className="p-2.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] cursor-pointer hover:border-[var(--border-strong)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {ne.nodeLabel || ne.nodeId}
                            </span>
                            <StatusBadge status={ne.status} />
                          </div>
                          {ne.error?.message && (
                            <p className="mt-1 text-[11px] text-rose-400">{ne.error.message}</p>
                          )}
                          <div className="mt-1 text-[10px] font-mono text-[var(--text-muted)]">
                            {formatDuration(ne.durationMs)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      onClick={() => navigate(`/executions/${activeExecutionId}`)}
                    >
                      Inspect Full Execution Logs
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Test Run Modal */}
      <Modal
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title="Test Run Workflow"
        description="Provide a JSON trigger payload. Executes asynchronously in the background worker."
      >
        <div className="space-y-4">
          <Textarea
            rows={8}
            className="font-mono text-xs"
            value={runPayload}
            onChange={(e) => setRunPayload(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRunModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={runMutation.isPending}
              onClick={() => {
                try {
                  const parsed = runPayload.trim() ? JSON.parse(runPayload) : {};
                  runMutation.mutate(parsed);
                } catch {
                  pushToast({ title: 'Invalid JSON payload', description: 'Check your syntax and try again.', variant: 'error' });
                }
              }}
            >
              <Play className="h-3.5 w-3.5" /> Run now
            </Button>
          </div>
        </div>
      </Modal>

      {/* Version History Modal */}
      <Modal
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        title="Version History"
        description="Executions always reference an immutable workflow snapshot. Restoring creates a new draft revision."
      >
        <div className="space-y-2">
          {(versionsQuery.data?.versions || []).length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4 text-center">No published versions yet. Click Publish or Test Run to snapshot v1.</p>
          ) : (
            versionsQuery.data?.versions.map((v) => (
              <div
                key={v.id}
                className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    v{v.version} — {v.summary}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {v.nodeCount} nodes · {v.edgeCount} edges · {formatDateTime(v.createdAt)}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  loading={restoreVersionMutation.isPending}
                  onClick={() => restoreVersionMutation.mutate(v.id)}
                >
                  Restore
                </Button>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Webhook Info Modal */}
      <Modal
        open={webhookOpen}
        onClose={() => {
          setWebhookOpen(false);
          setRotatedSecret(null);
        }}
        title="Inbound Webhook Endpoint"
        description="Send authenticated POST requests to trigger this workflow when Active."
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Endpoint URL</label>
            <div className="flex gap-2">
              <Input readOnly value={wf?.webhookUrl || ''} className="font-mono text-[11px]" />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (wf?.webhookUrl) {
                    navigator.clipboard.writeText(wf.webhookUrl);
                    pushToast({ title: 'Copied webhook URL', variant: 'success' });
                  }
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-indigo-400" /> Verification Secret
              </span>
              <Button
                variant="secondary"
                size="xs"
                loading={rotateSecretMutation.isPending}
                onClick={() => rotateSecretMutation.mutate()}
              >
                {wf?.webhookSecretPrefix ? 'Rotate Secret' : 'Generate Secret'}
              </Button>
            </div>
            {rotatedSecret ? (
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 font-mono text-[11px] text-amber-300 break-all">
                {rotatedSecret}
                <div className="text-[10px] font-sans text-amber-400 mt-1">
                  Send this in the <code>x-webhook-secret</code> header. Shown only once!
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[var(--text-muted)]">
                {wf?.webhookSecretPrefix
                  ? `Active secret prefix: ${wf.webhookSecretPrefix}`
                  : 'No secret generated yet. Click Generate Secret to secure this webhook.'}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function WorkflowEditorPage() {
  return (
    <ReactFlowProvider>
      <EditorCanvasInner />
    </ReactFlowProvider>
  );
}
