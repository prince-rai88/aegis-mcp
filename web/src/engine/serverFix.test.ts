import { describe, expect, it } from 'vitest'
import {
  connectTool,
  disconnectTool,
  getAgentRegistry,
  getAgentTools,
  getRemovedPermissions,
  removePermission,
  withoutPermissions,
  type Capability,
} from '@engine/capability'
import { computeRiskScore, detectAttackPaths } from '@engine/detector'
import { buildCapabilityGraph } from '@engine/graph'
import { permissionsToRemove } from '@engine/remediation'
import { evaluate, listTools, planFixes } from './adapter'

/** Every subset of the built-in tools, as tool ID lists. */
function allToolSets(): string[][] {
  const ids = listTools()
  return Array.from({ length: 2 ** ids.length }, (_, mask) => ids.filter((_, i) => mask & (1 << i)))
}

/** What apply_policy_fix does with fix 'remove_sink_permission' or 'remove_source_permission'. */
function removeFix(agentId: string, capability: Capability) {
  for (const { toolId } of permissionsToRemove(getAgentTools(agentId), capability, getAgentRegistry(agentId))) {
    removePermission(agentId, toolId, capability)
  }
}

describe("the MCP server's remove-permission fix", () => {
  it('takes removed permissions out of a registry', () => {
    const registry = {
      gmail: ['SEND_EXTERNAL', 'READ_PRIVATE_DATA'] as Capability[],
      slack: ['WRITE_PUBLIC'] as Capability[],
    }
    expect(withoutPermissions(registry, { gmail: ['SEND_EXTERNAL'] })).toEqual({
      gmail: ['READ_PRIVATE_DATA'],
      slack: ['WRITE_PUBLIC'],
    })
    expect(registry.gmail).toEqual(['SEND_EXTERNAL', 'READ_PRIVATE_DATA'])
  })

  it('matches the playground for every tool set, rule and side', () => {
    let checked = 0
    allToolSets().forEach((tools, set) => {
      const before = evaluate(tools)
      for (const path of before.paths) {
        for (const side of ['sink', 'source'] as const) {
          const capability = path[side] as Capability
          const agentId = `match-${set}-${path.ruleId}-${side}`
          for (const toolId of tools) connectTool(agentId, toolId)
          removeFix(agentId, capability)

          const option = planFixes(before, path.ruleId).find((o) => o.id === `revoke:${capability}`)
          expect(option, `${tools.join('+')} ${path.ruleId} ${side}`).toBeDefined()
          const server = detectAttackPaths(agentId)
          expect(server.map((p) => p.ruleId)).toEqual(option!.after.paths.map((p) => p.ruleId))
          expect(computeRiskScore(server)).toBe(option!.after.score)
          expect(server.some((p) => p.ruleId === path.ruleId)).toBe(false)
          expect(getAgentTools(agentId)).toEqual(tools)
          for (const toolId of tools) disconnectTool(agentId, toolId)
          checked++
        }
      }
    })
    expect(checked).toBeGreaterThan(100)
  })

  it('lists removed permissions on the graph, and connecting the tool again restores them', () => {
    connectTool('restore', 'gmail')
    connectTool('restore', 'dropbox')
    expect(buildCapabilityGraph('restore')).not.toHaveProperty('removedPermissions')

    removeFix('restore', 'SEND_EXTERNAL')
    const graph = buildCapabilityGraph('restore')
    expect(graph.riskScore).toBe(0)
    expect(graph).toHaveProperty('removedPermissions', [
      { toolId: 'gmail', capability: 'SEND_EXTERNAL' },
      { toolId: 'dropbox', capability: 'SEND_EXTERNAL' },
    ])
    expect(graph.nodes.map((n) => n.id)).not.toContain('cap:SEND_EXTERNAL')

    connectTool('restore', 'gmail')
    expect(getRemovedPermissions('restore')).toEqual({ dropbox: ['SEND_EXTERNAL'] })
    expect(detectAttackPaths('restore').map((p) => p.ruleId)).toEqual(['exfiltration'])

    disconnectTool('restore', 'dropbox')
    connectTool('restore', 'dropbox')
    expect(getRemovedPermissions('restore')).toEqual({})
  })

  it('refuses to remove a permission from a tool that is not connected', () => {
    expect(() => removePermission('nobody', 'gmail', 'SEND_EXTERNAL')).toThrow('not connected')
  })
})
