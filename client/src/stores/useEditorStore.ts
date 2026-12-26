import { create } from 'zustand';
import type {
  NodeExecutionStatus,
  ValidationResult,
  WorkflowDefinition,
  WorkflowEdgeDefinition,
  WorkflowNodeDefinition,
} from '../types';

interface Snapshot {
  nodes: WorkflowNodeDefinition[];
  edges: WorkflowEdgeDefinition[];
}

interface EditorState {
  nodes: WorkflowNodeDefinition[];
  edges: WorkflowEdgeDefinition[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  dirty: boolean;
  rightTab: 'config' | 'validate' | 'execution';
  validation: ValidationResult | null;
  nodeStatuses: Record<string, NodeExecutionStatus>;
  past: Snapshot[];
  future: Snapshot[];
  loadDefinition: (def: WorkflowDefinition, validation?: ValidationResult | null) => void;
  setNodesAndEdges: (nodes: WorkflowNodeDefinition[], edges: WorkflowEdgeDefinition[], recordHistory?: boolean) => void;
  addNode: (node: WorkflowNodeDefinition) => void;
  updateNodeConfig: (nodeId: string, config: Record<string, unknown>) => void;
  updateNodePosition: (nodeId: string, pos: { x: number; y: number }) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  deleteEdge: (edgeId: string) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  setRightTab: (tab: 'config' | 'validate' | 'execution') => void;
  setValidation: (v: ValidationResult | null) => void;
  setNodeStatus: (nodeId: string, status: NodeExecutionStatus) => void;
  clearNodeStatuses: () => void;
  markSaved: () => void;
  undo: () => void;
  redo: () => void;
}

const cloneDef = (nodes: WorkflowNodeDefinition[], edges: WorkflowEdgeDefinition[]): Snapshot => ({
  nodes: structuredClone(nodes),
  edges: structuredClone(edges),
});

export const useEditorStore = create<EditorState>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNodeId: null,
  selectedEdgeId: null,
  dirty: false,
  rightTab: 'config',
  validation: null,
  nodeStatuses: {},
  past: [],
  future: [],

  loadDefinition: (def, validation = null) =>
    set({
      nodes: structuredClone(def?.nodes || []),
      edges: structuredClone(def?.edges || []),
      selectedNodeId: null,
      selectedEdgeId: null,
      dirty: false,
      validation,
      nodeStatuses: {},
      past: [],
      future: [],
    }),

  setNodesAndEdges: (nodes, edges, recordHistory = true) =>
    set((state) => ({
      past: recordHistory ? [...state.past.slice(-24), cloneDef(state.nodes, state.edges)] : state.past,
      future: recordHistory ? [] : state.future,
      nodes,
      edges,
      dirty: true,
    })),

  addNode: (node) =>
    set((state) => ({
      past: [...state.past.slice(-24), cloneDef(state.nodes, state.edges)],
      future: [],
      nodes: [...state.nodes, node],
      selectedNodeId: node.id,
      selectedEdgeId: null,
      rightTab: 'config',
      dirty: true,
    })),

  updateNodeConfig: (nodeId, config) =>
    set((state) => ({
      nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, config } : n)),
      dirty: true,
    })),

  updateNodePosition: (nodeId, position) =>
    set((state) => ({
      nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, position } : n)),
      dirty: true,
    })),

  deleteNode: (nodeId) =>
    set((state) => ({
      past: [...state.past.slice(-24), cloneDef(state.nodes, state.edges)],
      future: [],
      nodes: state.nodes.filter((n) => n.id !== nodeId),
      edges: state.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      selectedNodeId: state.selectedNodeId === nodeId ? null : state.selectedNodeId,
      dirty: true,
    })),

  duplicateNode: (nodeId) => {
    const state = get();
    const orig = state.nodes.find((n) => n.id === nodeId);
    if (!orig) return;
    const newId = `${orig.type}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: WorkflowNodeDefinition = {
      ...structuredClone(orig),
      id: newId,
      position: { x: orig.position.x + 48, y: orig.position.y + 48 },
    };
    set({
      past: [...state.past.slice(-24), cloneDef(state.nodes, state.edges)],
      future: [],
      nodes: [...state.nodes, copy],
      selectedNodeId: newId,
      dirty: true,
    });
  },

  deleteEdge: (edgeId) =>
    set((state) => ({
      past: [...state.past.slice(-24), cloneDef(state.nodes, state.edges)],
      future: [],
      edges: state.edges.filter((e) => e.id !== edgeId),
      selectedEdgeId: state.selectedEdgeId === edgeId ? null : state.selectedEdgeId,
      dirty: true,
    })),

  selectNode: (id) =>
    set((state) => ({
      selectedNodeId: id,
      selectedEdgeId: null,
      rightTab: id ? 'config' : state.rightTab,
    })),

  selectEdge: (id) => set({ selectedEdgeId: id, selectedNodeId: null }),
  setRightTab: (rightTab) => set({ rightTab }),
  setValidation: (validation) => set({ validation }),
  setNodeStatus: (nodeId, status) =>
    set((state) => ({ nodeStatuses: { ...state.nodeStatuses, [nodeId]: status } })),
  clearNodeStatuses: () => set({ nodeStatuses: {} }),
  markSaved: () => set({ dirty: false }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        future: [cloneDef(state.nodes, state.edges), ...state.future.slice(0, 24)],
        nodes: prev.nodes,
        edges: prev.edges,
        dirty: true,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        future: state.future.slice(1),
        past: [...state.past.slice(-24), cloneDef(state.nodes, state.edges)],
        nodes: next.nodes,
        edges: next.edges,
        dirty: true,
      };
    }),
}));
