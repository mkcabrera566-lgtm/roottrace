"use client";

import { useMemo } from "react";
import {
  Background, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider,
  type Edge, type Node, type NodeProps,
} from "@xyflow/react";
import { ArrowRight, Workflow } from "lucide-react";
import type { CourseModule, DiagnosisType, RetestVerdict } from "@/lib/types";

export type NodeStatus = "UNVISITED" | DiagnosisType | RetestVerdict;

const statusLabels: Record<NodeStatus, string> = {
  UNVISITED: "Unvisited",
  PREREQUISITE_GAP: "Prerequisite gap",
  CONCEPT_CONFUSION: "Concept confusion",
  VERIFIED_EXPLANATION: "Verified explanation",
  NEEDS_REVIEW: "Needs review",
  FIXED: "Fixed",
  UNVERIFIED: "Unverified",
};

export function StatusPill({ status }: { status: NodeStatus }) {
  return <span className="status-pill" data-status={status}>{statusLabels[status]}</span>;
}

type ConceptNode = Node<{ title: string; status: NodeStatus; active: boolean }, "concept">;

function ConceptNodeCard({ data }: NodeProps<ConceptNode>) {
  return (
    <div className="graph-node" data-active={data.active}>
      <Handle type="target" position={Position.Top} />
      <Handle type="target" position={Position.Right} id="side-in" />
      <strong>{data.title}</strong>
      <StatusPill status={data.status} />
      <Handle type="source" position={Position.Bottom} />
      <Handle type="source" position={Position.Right} id="side-out" />
    </div>
  );
}

const nodeTypes = { concept: ConceptNodeCard };
const fitViewOptions = { padding: 0.25, maxZoom: 1 };

export function ConceptDagPanel({ course, nodeStates, currentNodeId, gapTargetId, onSelect }: {
  course: CourseModule;
  nodeStates: Record<string, NodeStatus>;
  currentNodeId: string;
  gapTargetId?: string | null;
  onSelect: (nodeId: string) => void;
}) {
  const nodes = useMemo(() => {
    const levelCounts = new Map<number, number>();
    return course.nodes.map<ConceptNode>(node => {
      const column = levelCounts.get(node.level) ?? 0;
      levelCounts.set(node.level, column + 1);
      return {
        id: node.id,
        type: "concept",
        position: { x: column * 250, y: node.level * 82 },
        data: { title: node.title, status: nodeStates[node.id] ?? "UNVISITED", active: node.id === currentNodeId },
      };
    });
  }, [course, currentNodeId, nodeStates]);
  const edges = useMemo(() => course.nodes.flatMap(node => node.prereq_ids.map<Edge>(source => {
    const active = source === gapTargetId && node.id === currentNodeId;
    const sourceLevel = course.nodes.find(candidate => candidate.id === source)?.level ?? node.level;
    const skipsLevel = node.level - sourceLevel > 1;
    const color = active ? "#be4b43" : "#756e68";
    return {
      id: `${source}:${node.id}`,
      source,
      target: node.id,
      sourceHandle: skipsLevel ? "side-out" : undefined,
      targetHandle: skipsLevel ? "side-in" : undefined,
      type: "smoothstep",
      animated: active,
      zIndex: active ? 1 : 0,
      className: active ? "gap-edge" : undefined,
      style: { stroke: color, strokeWidth: active ? 3 : 1.5 },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    };
  })), [course, currentNodeId, gapTargetId]);

  return (
    <aside className="panel concept-panel" aria-labelledby="concept-heading">
      <div className="panel-heading">
        <Workflow size={18} aria-hidden="true" />
        <h2 id="concept-heading">Concept map</h2>
      </div>
      <p className="panel-description">{course.title}</p>
      <div className="graph" aria-label="Interactive prerequisite graph">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => onSelect(node.id)}
            fitView
            fitViewOptions={fitViewOptions}
            minZoom={0.3}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            zoomOnScroll={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={15} color="#d9d1c9" />
          </ReactFlow>
          <Controls orientation="horizontal" showInteractive={false} fitViewOptions={fitViewOptions} />
        </ReactFlowProvider>
      </div>
      <nav className="node-navigator" aria-labelledby="navigator-heading">
        <h3 id="navigator-heading">Node Navigator</h3>
        <ul>
          {course.nodes.map(node => (
            <li key={node.id}>
              <button type="button" aria-current={node.id === currentNodeId ? "true" : undefined}
                onClick={() => onSelect(node.id)}>
                <span className="node-level">L{node.level}<span className="sr-only">, level {node.level}</span></span>
                <span className="node-label">
                  <span>{node.title}</span>
                  <StatusPill status={nodeStates[node.id] ?? "UNVISITED"} />
                </span>
                {node.id === currentNodeId && <ArrowRight size={15} aria-hidden="true" />}
              </button>
              {node.prereq_ids.length > 0 && <span className="sr-only">
                Prerequisites: {node.prereq_ids.map(id => course.nodes.find(candidate => candidate.id === id)?.title ?? id).join(", ")}
              </span>}
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
