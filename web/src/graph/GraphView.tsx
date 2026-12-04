import '@xyflow/react/dist/style.css'
import { useEffect, useMemo } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type OnNodesChange,
} from '@xyflow/react'
import { Button } from '@/components/ui/button'
import { formatScore } from '@/engine/copy'
import { useGraphEvaluation, useLastFix, usePlayground, type GraphFocus } from '@/state/playground'
import { DangerEdge, PlainEdge } from './edges'
import { applyFocus, buildFlow, describeFocus, type AegisNode } from './flow'
import { AgentNode, CapabilityNode, ToolNode } from './nodes'

const nodeTypes = { agent: AgentNode, tool: ToolNode, capability: CapabilityNode }
const edgeTypes = { danger: DangerEdge, plain: PlainEdge }

// Pixel padding leaves room for the zoom controls (bottom right); maxZoom stops
// a two-node graph from being blown up to fill the canvas.
const FIT = { padding: { top: '24px', bottom: '24px', left: '24px', right: '64px' }, maxZoom: 1.1 } as const

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The focus the graph applies. Findings and fixes describe the agent as it is
 * now, so while the graph shows the agent before a fix only a selected node counts.
 */
function useFocus(showingBefore: boolean): GraphFocus | null {
  const pinned = usePlayground((s) => s.pinned)
  const preview = usePlayground((s) => s.preview)
  if (showingBefore) return pinned?.kind === 'node' ? pinned : null
  return preview ?? pinned
}

function Canvas() {
  const { evaluation, showingBefore } = useGraphEvaluation()
  const focus = useFocus(showingBefore)
  const pinned = usePlayground((s) => s.pinned)
  const setPinned = usePlayground((s) => s.setPinned)
  const { fitView } = useReactFlow()

  const base = useMemo(() => buildFlow(evaluation), [evaluation])
  const { nodes, edges } = useMemo(() => {
    const flow = applyFocus(base, focus, evaluation)
    const selectedId = pinned?.kind === 'node' ? pinned.id : null
    return { nodes: flow.nodes.map((n) => ({ ...n, selected: n.id === selectedId })), edges: flow.edges }
  }, [base, focus, pinned, evaluation])

  // Refit whenever the set of nodes changes (a tool added, removed or fixed).
  const nodeKey = base.nodes.map((n) => n.id).join('|')
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void fitView({ ...FIT, duration: reducedMotion() ? 0 : 250 })
    })
    return () => cancelAnimationFrame(frame)
  }, [nodeKey, fitView])

  // Selection is kept in app state, so clicks, Enter/Space and Escape on nodes
  // all go through React Flow's select changes. Deselects first, then selects.
  const onNodesChange: OnNodesChange<AegisNode> = (changes) => {
    const selects = changes.getByType('select')
    for (const c of selects.filter((c) => !c.selected)) {
      const current = usePlayground.getState().pinned
      if (current?.kind === 'node' && current.id === c.id) setPinned(null)
    }
    for (const c of selects.filter((c) => c.selected)) setPinned({ kind: 'node', id: c.id })
  }

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onPaneClick={() => setPinned(null)}
      nodesDraggable={false}
      nodesConnectable={false}
      edgesFocusable={false}
      zoomOnScroll={false}
      preventScrolling={false}
      minZoom={0.3}
      maxZoom={1.5}
      fitView
      fitViewOptions={FIT}
      attributionPosition="bottom-left"
      aria-label="Capability graph"
    >
      <Background variant={BackgroundVariant.Dots} gap={18} size={1.25} />
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
  )
}

function Legend() {
  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <li className="inline-flex items-center gap-1.5">
        <svg aria-hidden="true" width="28" height="6">
          <line x1="0" y1="3" x2="28" y2="3" className="aegis-legend-line aegis-danger-path--critical" />
        </svg>
        Critical path
      </li>
      <li className="inline-flex items-center gap-1.5">
        <svg aria-hidden="true" width="28" height="6">
          <line x1="0" y1="3" x2="28" y2="3" className="aegis-legend-line aegis-danger-path--high" />
        </svg>
        High path
      </li>
      <li className="inline-flex items-center gap-1.5">
        <svg aria-hidden="true" width="28" height="6">
          <line x1="0" y1="3" x2="28" y2="3" className="aegis-legend-line aegis-plain-path" />
        </svg>
        Grant
      </li>
    </ul>
  )
}

/** After a fix: switch the graph between the agent before the fix and now. */
function BeforeAfterToggle() {
  const shows = usePlayground((s) => s.graphShows)
  const setGraphShows = usePlayground((s) => s.setGraphShows)
  return (
    <div role="group" aria-label="Compare with before the fix" className="inline-flex rounded-md border p-0.5">
      {(['before', 'after'] as const).map((value) => (
        <Button
          key={value}
          size="xs"
          variant={shows === value ? 'default' : 'ghost'}
          aria-pressed={shows === value}
          onClick={() => setGraphShows(value)}
        >
          {value === 'before' ? 'Before fix' : 'After fix'}
        </Button>
      ))}
    </div>
  )
}

export function GraphView() {
  const { evaluation, showingBefore } = useGraphEvaluation()
  const lastFix = useLastFix()
  const focus = useFocus(showingBefore)
  const pinned = usePlayground((s) => s.pinned)
  const setPinned = usePlayground((s) => s.setPinned)
  const described = describeFocus(focus, evaluation)
  const n = evaluation.paths.length
  const caption =
    described ??
    (showingBefore
      ? `Showing the agent before the fix: risk score ${formatScore(evaluation.score)}, ${n} attack ${n === 1 ? 'path' : 'paths'}.`
      : null)

  return (
    <section aria-labelledby="graph-title" data-tour="graph" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 id="graph-title" className="font-display text-lg font-semibold">
          Capability graph
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {lastFix && <BeforeAfterToggle />}
          <Legend />
        </div>
      </div>
      <p className="px-4 pt-1 text-sm text-muted-foreground">
        Select a tool or permission to see what it connects to. The list below has the same information as text.
      </p>
      <div className="aegis-flow mt-3 h-[380px] border-y min-[900px]:h-[440px]">
        <ReactFlowProvider>
          <Canvas />
        </ReactFlowProvider>
      </div>
      <div className="flex min-h-12 flex-wrap items-center gap-3 px-4 py-2 text-sm">
        <p className="text-muted-foreground">
          {caption ?? (evaluation.tools.length === 0 ? 'Add a tool to see its permissions here.' : 'Nothing selected.')}
        </p>
        {pinned && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPinned(null)}>
            Clear selection
          </Button>
        )}
      </div>
    </section>
  )
}
