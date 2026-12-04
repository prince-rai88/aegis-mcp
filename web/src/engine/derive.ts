import type { Capability, Evaluation, Severity } from './adapter'
import { highestSeverity } from './copy'

/**
 * Whether a tool's capability is part of an attack path, and how severe the
 * worst such path is. Danger itself is the engine's own edge flag; the
 * severity only picks a colour and label for it.
 */
export function edgeSeverity(evaluation: Evaluation, toolId: string, capability: Capability): Severity | null {
  const edge = evaluation.graph.edges.find((e) => e.source === `tool:${toolId}` && e.target === `cap:${capability}`)
  if (!edge?.danger) return null
  const severities = evaluation.paths
    .filter((p) => (p.source === capability || p.sink === capability) && p.viaTools.includes(toolId))
    .map((p) => p.severity)
  return highestSeverity(severities)
}

/** The paths a capability takes part in, as the readable or the riskier side. */
export function pathsUsing(evaluation: Evaluation, capability: Capability) {
  return evaluation.paths.filter((p) => p.source === capability || p.sink === capability)
}
