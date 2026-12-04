/**
 * Browser-facing wrapper around the real Aegis engine (src/modules/governance).
 *
 * The engine keeps connected tools in a module-level store keyed by agent ID.
 * The playground needs a pure function instead ("these tools in, these findings
 * out") so that undo, before/after and share links never depend on hidden state.
 * evaluate() therefore builds a scratch agent, asks the engine, and clears the
 * scratch agent again before returning.
 *
 * Only capability.ts, policies.ts, detector.ts, graph.ts and remediation.ts may
 * be imported here. The other governance files pull in NitroStack, Groq and
 * Node built-ins (enforced by imports.test.ts).
 */
import {
  TOOL_REGISTRY,
  connectTool,
  disconnectTool,
  getAgentTools,
  getCapabilitySources,
  getEffectiveCapabilities,
  type Capability,
} from '@engine/capability'
import { computeRiskScore, detectAttackPaths, type AttackPath } from '@engine/detector'
import { buildCapabilityGraph, CAP_LABELS, toolLabel } from '@engine/graph'
import { POLICY_RULES, type PolicyRule, type Severity } from '@engine/policies'
import { toolsSupplyingSink } from '@engine/remediation'

export type { AttackPath, Capability, PolicyRule, Severity }
export { CAP_LABELS, toolLabel }

type EngineGraph = ReturnType<typeof buildCapabilityGraph>
export type GraphNode = EngineGraph['nodes'][number]
export type GraphEdge = EngineGraph['edges'][number]

/** Label for the playground's agent node (the engine labels it with the agent ID). */
export const AGENT_LABEL = 'Sample agent'

export interface Evaluation {
  /** Connected tools, de-duplicated, in the order given. */
  tools: string[]
  /** Union of the connected tools' capabilities. */
  capabilities: Capability[]
  /** For each capability the agent has, the connected tools that supply it. */
  sources: Partial<Record<Capability, string[]>>
  /** Toxic combinations found by the engine's policy rules. */
  paths: AttackPath[]
  /** Engine risk score, 0 to 1. */
  score: number
  /** The engine's capability graph. Edge `danger` flags come from the engine. */
  graph: { nodes: GraphNode[]; edges: GraphEdge[] }
}

export interface FixPlan {
  ruleId: string
  /** The rule's riskier capability, which the fix removes. */
  sink: Capability
  /** Tools the fix disconnects (the same choice apply_policy_fix makes). */
  removed: string[]
  /** The agent after the fix. */
  after: Evaluation
}

const SCRATCH_AGENT = '__aegis-web-playground__'

function clearScratchAgent(): void {
  for (const toolId of getAgentTools(SCRATCH_AGENT)) {
    disconnectTool(SCRATCH_AGENT, toolId)
  }
}

/** Tool IDs the engine knows, in registry order. */
export function listTools(): string[] {
  return Object.keys(TOOL_REGISTRY)
}

export function isKnownTool(toolId: string): boolean {
  return Object.hasOwn(TOOL_REGISTRY, toolId)
}

/** Capabilities a tool grants, or an empty list for an unknown tool. */
export function toolCapabilities(toolId: string): Capability[] {
  return isKnownTool(toolId) ? [...(TOOL_REGISTRY[toolId] ?? [])] : []
}

/** The engine's toxic-combination rules. */
export function listRules(): PolicyRule[] {
  return POLICY_RULES.map((rule) => ({ ...rule }))
}

/**
 * Run the engine on a set of tool IDs. Throws on an unknown tool ID, before
 * touching any engine state.
 */
export function evaluate(toolIds: readonly string[]): Evaluation {
  const tools = [...new Set(toolIds)]
  const unknown = tools.filter((toolId) => !isKnownTool(toolId))
  if (unknown.length > 0) {
    throw new Error(`Unknown tool: ${unknown.join(', ')}. Known tools: ${listTools().join(', ')}`)
  }

  clearScratchAgent()
  try {
    for (const toolId of tools) {
      connectTool(SCRATCH_AGENT, toolId)
    }
    const paths = detectAttackPaths(SCRATCH_AGENT)
    const graph = buildCapabilityGraph(SCRATCH_AGENT)
    return {
      tools: getAgentTools(SCRATCH_AGENT),
      capabilities: getEffectiveCapabilities(SCRATCH_AGENT),
      sources: Object.fromEntries(getCapabilitySources(SCRATCH_AGENT)),
      paths,
      score: computeRiskScore(paths),
      graph: {
        nodes: graph.nodes.map((node) => (node.type === 'agent' ? { ...node, label: AGENT_LABEL } : node)),
        edges: graph.edges,
      },
    }
  } finally {
    clearScratchAgent()
  }
}

/**
 * What the engine's disconnect fix (apply_policy_fix) would do to these tools
 * for one rule, without changing anything. Null if the rule is not firing.
 */
export function planDisconnectFix(toolIds: readonly string[], ruleId: string): FixPlan | null {
  const before = evaluate(toolIds)
  const path = before.paths.find((p) => p.ruleId === ruleId)
  if (!path) return null
  const sink = path.sink as Capability
  const removed = toolsSupplyingSink(before.tools, sink)
  const after = evaluate(before.tools.filter((toolId) => !removed.includes(toolId)))
  return { ruleId, sink, removed, after }
}
