/**
 * Turns an engine Evaluation into React Flow nodes and edges, laid out left
 * to right with dagre: agent, then tools, then capabilities.
 *
 * Danger comes only from the engine: a tool-to-capability edge is a danger
 * edge exactly when the engine's capability graph flags it. Agent-to-tool
 * edges are drawn by the playground for structure (the engine graph has an
 * agent node but no edges to it) and are never danger edges.
 */
import dagre from '@dagrejs/dagre'
import type { Edge, Node } from '@xyflow/react'
import {
  CAP_LABELS,
  planFixes,
  type Capability,
  type Evaluation,
  type Severity,
} from '@/engine/adapter'
import { fixAction, highestSeverity, joinNames, ruleTitle } from '@/engine/copy'
import { edgeSeverity, pathsUsing } from '@/engine/derive'
import type { GraphFocus } from '@/state/playground'

/** normal: no focus. active: part of the focus. dimmed: unrelated. removing: the previewed fix removes it. */
export type Emphasis = 'normal' | 'active' | 'dimmed' | 'removing'

export type NodeKind = 'agent' | 'tool' | 'capability'

export interface AegisNodeData extends Record<string, unknown> {
  kind: NodeKind
  label: string
  /** Capability ID, for capability nodes. */
  capability?: Capability
  /** Worst severity among the node's danger edges, or null. */
  severity: Severity | null
  /** Tool count, for the agent node. */
  toolCount?: number
  emphasis: Emphasis
}

export interface AegisEdgeData extends Record<string, unknown> {
  /** The engine's danger flag (always false for agent-to-tool edges). */
  danger: boolean
  severity: Severity | null
  emphasis: Emphasis
}

export type AegisNode = Node<AegisNodeData, NodeKind>
export type AegisEdge = Edge<AegisEdgeData, 'danger' | 'plain'>

export interface Flow {
  nodes: AegisNode[]
  edges: AegisEdge[]
}

export const NODE_SIZE: Record<NodeKind, { width: number; height: number }> = {
  agent: { width: 168, height: 56 },
  tool: { width: 148, height: 52 },
  capability: { width: 208, height: 60 },
}

const toolIdOf = (nodeId: string) => nodeId.replace(/^tool:/, '')
const capOf = (nodeId: string) => nodeId.replace(/^cap:/, '') as Capability

export function buildFlow(evaluation: Evaluation): Flow {
  const { graph } = evaluation

  const edges: AegisEdge[] = [
    ...graph.nodes
      .filter((n) => n.type === 'tool')
      .map<AegisEdge>((n) => ({
        id: `agent->${n.id}`,
        source: 'agent',
        target: n.id,
        type: 'plain',
        data: { danger: false, severity: null, emphasis: 'normal' },
      })),
    ...graph.edges.map<AegisEdge>((e) => ({
      id: `${e.source}->${e.target}`,
      source: e.source,
      target: e.target,
      type: e.danger ? 'danger' : 'plain',
      className: e.danger ? 'aegis-edge aegis-edge--danger' : 'aegis-edge',
      data: {
        danger: e.danger,
        severity: e.danger ? edgeSeverity(evaluation, toolIdOf(e.source), capOf(e.target)) : null,
        emphasis: 'normal',
      },
    })),
  ]

  const layout = new dagre.graphlib.Graph()
  layout.setGraph({ rankdir: 'LR', nodesep: 18, ranksep: 72, marginx: 8, marginy: 8 })
  layout.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) layout.setNode(n.id, { ...NODE_SIZE[n.type] })
  for (const e of edges) layout.setEdge(e.source, e.target)
  dagre.layout(layout)

  const nodes = graph.nodes.map<AegisNode>((n) => {
    const { width, height } = NODE_SIZE[n.type]
    const { x, y } = layout.node(n.id) as { x: number; y: number }
    const dangerSeverities = edges
      .filter((e) => (e.source === n.id || e.target === n.id) && e.data?.danger)
      .map((e) => e.data?.severity)
      .filter((s): s is Severity => s != null)
    return {
      id: n.id,
      type: n.type,
      position: { x: x - width / 2, y: y - height / 2 },
      width,
      height,
      data: {
        kind: n.type,
        label: n.label,
        capability: n.type === 'capability' ? capOf(n.id) : undefined,
        severity: highestSeverity(dangerSeverities),
        toolCount: n.type === 'agent' ? evaluation.tools.length : undefined,
        emphasis: 'normal',
      },
    }
  })

  return { nodes, edges }
}

/** The fix option a focus previews: the one named, or the recommended one. */
function focusedFix(focus: Extract<GraphFocus, { kind: 'fix' }>, evaluation: Evaluation) {
  const options = planFixes(evaluation, focus.ruleId)
  return focus.optionId ? options.find((o) => o.id === focus.optionId) : options[0]
}

/** Node and edge IDs that a focus emphasises (or, for a fix, removes). */
function focusSets(flow: Flow, focus: GraphFocus, evaluation: Evaluation) {
  const nodeIds = new Set<string>()
  const edgeIds = new Set<string>()

  if (focus.kind === 'node') {
    if (focus.id === 'agent') return { mode: 'active' as const, nodeIds: new Set(flow.nodes.map((n) => n.id)), edgeIds }
    nodeIds.add(focus.id)
    for (const e of flow.edges) {
      if (e.source === focus.id) nodeIds.add(e.target)
      if (e.target === focus.id) nodeIds.add(e.source)
    }
    nodeIds.add('agent')
    return { mode: 'active' as const, nodeIds, edgeIds }
  }

  if (focus.kind === 'path') {
    const path = evaluation.paths.find((p) => p.ruleId === focus.ruleId)
    if (!path) return null
    nodeIds.add('agent')
    nodeIds.add(`cap:${path.source}`)
    nodeIds.add(`cap:${path.sink}`)
    for (const toolId of path.viaTools) nodeIds.add(`tool:${toolId}`)
    return { mode: 'active' as const, nodeIds, edgeIds }
  }

  const option = focusedFix(focus, evaluation)
  if (!option) return null
  if (option.kind === 'disconnect') {
    for (const toolId of option.tools) nodeIds.add(`tool:${toolId}`)
  } else {
    for (const toolId of option.tools) edgeIds.add(`tool:${toolId}->cap:${option.capability}`)
  }
  for (const cap of evaluation.capabilities) {
    if (!option.after.capabilities.includes(cap)) nodeIds.add(`cap:${cap}`)
  }
  return { mode: 'removing' as const, nodeIds, edgeIds }
}

/** Apply a focus: emphasise what it covers and dim the rest, or mark what a fix removes. */
export function applyFocus(flow: Flow, focus: GraphFocus | null, evaluation: Evaluation): Flow {
  const sets = focus ? focusSets(flow, focus, evaluation) : null
  if (!sets) return flow

  if (sets.mode === 'removing') {
    return {
      nodes: flow.nodes.map((n) => ({ ...n, data: { ...n.data, emphasis: sets.nodeIds.has(n.id) ? 'removing' : 'normal' } })),
      edges: flow.edges.map((e) => {
        const removing = sets.edgeIds.has(e.id) || sets.nodeIds.has(e.source) || sets.nodeIds.has(e.target)
        return { ...e, data: { ...e.data!, emphasis: removing ? 'removing' : 'normal' } }
      }),
    }
  }

  // An edge is active only if both ends are. For a path focus, a tool's edge
  // to an unrelated capability stays dimmed because that capability is not in the set.
  const onPath = focus?.kind === 'path'
  return {
    nodes: flow.nodes.map((n) => ({ ...n, data: { ...n.data, emphasis: sets.nodeIds.has(n.id) ? 'active' : 'dimmed' } })),
    edges: flow.edges.map((e) => {
      const active =
        sets.nodeIds.has(e.source) && sets.nodeIds.has(e.target) && (!onPath || e.source === 'agent' || e.data!.danger)
      return { ...e, data: { ...e.data!, emphasis: active ? 'active' : 'dimmed' } }
    }),
  }
}

/** One sentence describing the current focus, shown under the graph. */
export function describeFocus(focus: GraphFocus | null, evaluation: Evaluation): string | null {
  if (!focus) return null
  const name = (toolId: string) => evaluation.names[toolId] ?? toolId

  if (focus.kind === 'node') {
    if (focus.id === 'agent') {
      const n = evaluation.tools.length
      const agent = evaluation.graph.nodes.find((node) => node.type === 'agent')?.label ?? 'Agent'
      return `${agent}: ${n} ${n === 1 ? 'tool' : 'tools'} connected.`
    }
    if (focus.id.startsWith('tool:')) {
      const toolId = toolIdOf(focus.id)
      const caps = evaluation.graph.edges.filter((e) => e.source === focus.id).map((e) => CAP_LABELS[capOf(e.target)])
      return caps.length ? `${name(toolId)} grants ${joinNames(caps)}.` : `${name(toolId)} grants no permissions.`
    }
    const cap = capOf(focus.id)
    const from = joinNames((evaluation.sources[cap] ?? []).map(name))
    const rules = pathsUsing(evaluation, cap).map((p) => ruleTitle(p.ruleId))
    return `${CAP_LABELS[cap]} comes from ${from}.` + (rules.length ? ` Part of: ${joinNames(rules)}.` : '')
  }

  const path = evaluation.paths.find((p) => p.ruleId === focus.ruleId)
  if (!path) return null
  if (focus.kind === 'path') {
    return `${ruleTitle(path.ruleId)}: ${CAP_LABELS[path.source as Capability]} and ${CAP_LABELS[path.sink as Capability]} through ${joinNames(path.viaTools.map(name))}.`
  }
  const option = focusedFix(focus, evaluation)
  if (!option) return null
  const action = fixAction(option, evaluation.names)
  return `The fix would ${action.charAt(0).toLowerCase()}${action.slice(1)} (shown dashed).`
}
