/** A JSON report of one agent, built from the engine's evaluation. */
import { listRules, planFixes, type Evaluation } from '@/engine/adapter'
import { fixAction, ruleTitle } from '@/engine/copy'

export function buildReport(evaluation: Evaluation, agentName: string, generatedAt = new Date()) {
  const name = (id: string) => evaluation.names[id] ?? id
  return {
    format: 'aegis-report',
    version: 1,
    generatedAt: generatedAt.toISOString(),
    agent: agentName,
    riskScore: evaluation.score,
    note: 'Findings come from the rules listed below. No finding does not mean the agent is safe.',
    tools: evaluation.tools.map((id) => ({
      id,
      name: name(id),
      permissions: evaluation.graph.edges.filter((e) => e.source === `tool:${id}`).map((e) => e.target.slice(4)),
      removedPermissions: evaluation.revoked[id] ?? [],
    })),
    permissions: evaluation.capabilities,
    findings: evaluation.paths.map((p) => {
      const fix = planFixes(evaluation, p.ruleId)[0]
      return {
        ruleId: p.ruleId,
        title: ruleTitle(p.ruleId),
        severity: p.severity,
        source: p.source,
        sink: p.sink,
        tools: p.viaTools.map(name),
        message: p.message,
        recommendedFix: fix
          ? { action: fixAction(fix, evaluation.names), simulation: fix.kind === 'revoke', riskScoreAfter: fix.after.score }
          : null,
      }
    }),
    rules: listRules().map(({ id, severity, source, sink }) => ({ id, severity, source, sink })),
  }
}
