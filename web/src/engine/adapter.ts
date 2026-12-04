/**
 * Browser-facing wrapper around the real Aegis engine (src/modules/governance).
 *
 * Everything here is a pure function of its inputs ("these tools in, these
 * findings out"), built on the engine's pure functions (capabilitiesOf,
 * capabilitySourcesOf, detectPaths, buildGraph, toolsSupplyingSink). The
 * engine's per-agent store is never touched, so undo, multiple agents and
 * custom tools cannot leak into each other.
 *
 * A Catalog is the set of tools an agent can use: the engine's built-in
 * registry plus any custom tools from the user's workspace.
 *
 * Only capability.ts, policies.ts, detector.ts, graph.ts and remediation.ts may
 * be imported here. The other governance files pull in NitroStack, Groq and
 * Node built-ins (enforced by imports.test.ts).
 */
import {
  TOOL_REGISTRY,
  capabilitiesOf,
  capabilitySourcesOf,
  type Capability,
  type ToolRegistry,
} from '@engine/capability'
import { computeRiskScore, detectPaths, type AttackPath } from '@engine/detector'
import { buildGraph, CAP_LABELS, toolLabel } from '@engine/graph'
import { POLICY_RULES, type PolicyRule, type Severity } from '@engine/policies'
import { toolsSupplyingSink } from '@engine/remediation'

export type { AttackPath, Capability, PolicyRule, Severity, ToolRegistry }
export { CAP_LABELS, toolLabel }

type EngineGraph = ReturnType<typeof buildGraph>
export type GraphNode = EngineGraph['nodes'][number]
export type GraphEdge = EngineGraph['edges'][number]

/** Default label for the agent node (the engine labels it with the agent ID). */
export const AGENT_LABEL = 'Sample agent'

/** Every capability the engine knows, in display order. */
export const ALL_CAPABILITIES = Object.keys(CAP_LABELS) as Capability[]

export interface ToolDef {
  id: string
  name: string
  capabilities: Capability[]
  builtIn: boolean
}

export interface Catalog {
  /** Built-in tools first (registry order), then custom tools. */
  tools: ToolDef[]
  registry: ToolRegistry
  names: Record<string, string>
}

export const BUILT_IN_TOOLS: ToolDef[] = Object.entries(TOOL_REGISTRY).map(([id, capabilities]) => ({
  id,
  name: toolLabel(id),
  capabilities: [...capabilities],
  builtIn: true,
}))

export function makeCatalog(customTools: readonly ToolDef[] = []): Catalog {
  const tools = [...BUILT_IN_TOOLS, ...customTools.filter((t) => !Object.hasOwn(TOOL_REGISTRY, t.id))]
  return {
    tools,
    registry: Object.fromEntries(tools.map((t) => [t.id, [...t.capabilities]])),
    names: Object.fromEntries(tools.map((t) => [t.id, t.name])),
  }
}

export const BUILT_IN_CATALOG = makeCatalog()

export interface Evaluation {
  /** Connected tools, de-duplicated, in the order given. */
  tools: string[]
  /** Display names for the catalog's tools. */
  names: Record<string, string>
  /** The catalog this evaluation used (for follow-up calls such as planDisconnectFix). */
  catalog: Catalog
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

/** Tool IDs in the catalog, built-ins first. */
export function listTools(catalog: Catalog = BUILT_IN_CATALOG): string[] {
  return catalog.tools.map((t) => t.id)
}

export function isKnownTool(toolId: string, catalog: Catalog = BUILT_IN_CATALOG): boolean {
  return Object.hasOwn(catalog.registry, toolId)
}

/** Capabilities a tool grants, or an empty list for an unknown tool. */
export function toolCapabilities(toolId: string, catalog: Catalog = BUILT_IN_CATALOG): Capability[] {
  return isKnownTool(toolId, catalog) ? [...(catalog.registry[toolId] ?? [])] : []
}

/** The engine's toxic-combination rules. */
export function listRules(): PolicyRule[] {
  return POLICY_RULES.map((rule) => ({ ...rule }))
}

/** Run the engine on a set of tool IDs. Throws on a tool ID the catalog doesn't know. */
export function evaluate(
  toolIds: readonly string[],
  catalog: Catalog = BUILT_IN_CATALOG,
  agentLabel: string = AGENT_LABEL,
): Evaluation {
  const tools = [...new Set(toolIds)]
  const unknown = tools.filter((toolId) => !isKnownTool(toolId, catalog))
  if (unknown.length > 0) {
    throw new Error(`Unknown tool: ${unknown.join(', ')}. Known tools: ${listTools(catalog).join(', ')}`)
  }

  const { registry, names } = catalog
  const paths = detectPaths(capabilitySourcesOf(tools, registry))
  const graph = buildGraph(agentLabel, tools, registry)
  return {
    tools,
    names,
    catalog,
    capabilities: capabilitiesOf(tools, registry),
    sources: Object.fromEntries(capabilitySourcesOf(tools, registry)),
    paths,
    score: computeRiskScore(paths),
    graph: {
      nodes: graph.nodes.map((node) => (node.type === 'tool' ? { ...node, label: names[node.id.slice(5)] ?? node.label } : node)),
      edges: graph.edges,
    },
  }
}

/**
 * What the engine's disconnect fix (apply_policy_fix) would do to these tools
 * for one rule, without changing anything. Null if the rule is not firing.
 */
export function planDisconnectFix(
  toolIds: readonly string[],
  ruleId: string,
  catalog: Catalog = BUILT_IN_CATALOG,
): FixPlan | null {
  const before = evaluate(toolIds, catalog)
  const agentLabel = before.graph.nodes.find((n) => n.type === 'agent')?.label
  const path = before.paths.find((p) => p.ruleId === ruleId)
  if (!path) return null
  const sink = path.sink as Capability
  const removed = toolsSupplyingSink(before.tools, sink, catalog.registry)
  const after = evaluate(
    before.tools.filter((toolId) => !removed.includes(toolId)),
    catalog,
    agentLabel,
  )
  return { ruleId, sink, removed, after }
}
