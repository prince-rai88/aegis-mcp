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

/**
 * Permissions taken away from a tool for one agent (tool ID to capabilities),
 * for example Gmail without Send External, as with a read-only scope.
 */
export type Revoked = Record<string, Capability[]>

export interface Evaluation {
  /** Connected tools, de-duplicated, in the order given. */
  tools: string[]
  /** Permissions removed from connected tools (only ones the tool really has). */
  revoked: Revoked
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

export type FixKind = 'revoke' | 'disconnect'

/**
 * One way to clear a finding. `revoke` keeps the tools and removes one
 * permission from them; `disconnect` removes the tools that supply the rule's
 * sink (the same choice the MCP server's apply_policy_fix makes).
 */
export interface FixOption {
  id: string
  kind: FixKind
  ruleId: string
  /** The permission the fix takes away. */
  capability: Capability
  /** For revoke, the tools that lose the permission; for disconnect, the tools removed. */
  tools: string[]
  /** The agent after the fix, as the engine sees it. */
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

/** Keep only revocations for connected tools and permissions those tools really grant. */
function cleanRevoked(tools: readonly string[], revoked: Revoked, catalog: Catalog): Revoked {
  const result: Revoked = {}
  for (const toolId of tools) {
    const granted = catalog.registry[toolId] ?? []
    const caps = granted.filter((cap) => revoked[toolId]?.includes(cap))
    if (caps.length > 0) result[toolId] = caps
  }
  return result
}

/** The catalog's registry with each tool's removed permissions taken out: what the engine sees. */
function effectiveRegistry(catalog: Catalog, revoked: Revoked): ToolRegistry {
  const registry: ToolRegistry = { ...catalog.registry }
  for (const [toolId, caps] of Object.entries(revoked)) {
    registry[toolId] = (registry[toolId] ?? []).filter((cap) => !caps.includes(cap))
  }
  return registry
}

/** Run the engine on a set of tool IDs. Throws on a tool ID the catalog doesn't know. */
export function evaluate(
  toolIds: readonly string[],
  catalog: Catalog = BUILT_IN_CATALOG,
  agentLabel: string = AGENT_LABEL,
  revokedPermissions: Revoked = {},
): Evaluation {
  const tools = [...new Set(toolIds)]
  const unknown = tools.filter((toolId) => !isKnownTool(toolId, catalog))
  if (unknown.length > 0) {
    throw new Error(`Unknown tool: ${unknown.join(', ')}. Known tools: ${listTools(catalog).join(', ')}`)
  }

  const { names } = catalog
  const revoked = cleanRevoked(tools, revokedPermissions, catalog)
  const registry = effectiveRegistry(catalog, revoked)
  const paths = detectPaths(capabilitySourcesOf(tools, registry))
  const graph = buildGraph(agentLabel, tools, registry)
  return {
    tools,
    revoked,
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

const agentLabelOf = (evaluation: Evaluation) => evaluation.graph.nodes.find((n) => n.type === 'agent')?.label

function withRevoked(revoked: Revoked, toolIds: readonly string[], cap: Capability): Revoked {
  const result: Revoked = { ...revoked }
  for (const toolId of toolIds) result[toolId] = [...new Set([...(result[toolId] ?? []), cap])]
  return result
}

/** The disconnect fix for one rule (what apply_policy_fix does). Null if the rule is not firing. */
function disconnectOption(before: Evaluation, ruleId: string): FixOption | null {
  const path = before.paths.find((p) => p.ruleId === ruleId)
  if (!path) return null
  const sink = path.sink as Capability
  // Tools that still supply the sink after any permissions already removed.
  const removed = toolsSupplyingSink(before.tools, sink, effectiveRegistry(before.catalog, before.revoked))
  const after = evaluate(
    before.tools.filter((toolId) => !removed.includes(toolId)),
    before.catalog,
    agentLabelOf(before),
    before.revoked,
  )
  return { id: `disconnect:${sink}`, kind: 'disconnect', ruleId, capability: sink, tools: removed, after }
}

/**
 * Every way to clear one finding, best first: lowest risk score after the fix,
 * then fewest findings left, then the least disruptive (removing a permission
 * before disconnecting a tool; the rule's sink before its source).
 * Empty if the rule is not firing. Nothing is changed.
 */
export function planFixes(before: Evaluation, ruleId: string): FixOption[] {
  const path = before.paths.find((p) => p.ruleId === ruleId)
  if (!path) return []
  const label = agentLabelOf(before)
  const caps = [...new Set([path.sink, path.source] as Capability[])]
  const options: FixOption[] = caps.map((cap) => {
    const tools = before.sources[cap] ?? []
    return {
      id: `revoke:${cap}`,
      kind: 'revoke',
      ruleId,
      capability: cap,
      tools,
      after: evaluate(before.tools, before.catalog, label, withRevoked(before.revoked, tools, cap)),
    }
  })
  const disconnect = disconnectOption(before, ruleId)
  if (disconnect) options.push(disconnect)
  const order = new Map(options.map((o, i) => [o.id, i]))
  return options.sort(
    (a, b) =>
      a.after.score - b.after.score ||
      a.after.paths.length - b.after.paths.length ||
      order.get(a.id)! - order.get(b.id)!,
  )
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
  const option = disconnectOption(evaluate(toolIds, catalog), ruleId)
  return option && { ruleId, sink: option.capability, removed: option.tools, after: option.after }
}
