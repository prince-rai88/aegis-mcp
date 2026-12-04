import { describe, expect, it } from 'vitest'
import { evaluate, listTools } from '@/engine/adapter'
import { applyFocus, buildFlow, describeFocus } from './flow'

/** Every subset of the registry: 2^6 = 64 agents, from no tools to all six. */
function allToolSets(): string[][] {
  const tools = listTools()
  return Array.from({ length: 2 ** tools.length }, (_, mask) => tools.filter((_, i) => mask & (1 << i)))
}

describe("Phase 3: every red edge matches the engine's danger flag", () => {
  it.each(allToolSets().map((tools) => [tools.join(' + ') || '(none)', tools] as const))('%s', (_, tools) => {
    const evaluation = evaluate(tools)
    const flow = buildFlow(evaluation)
    const engineDanger = new Map(evaluation.graph.edges.map((e) => [`${e.source}->${e.target}`, e.danger]))

    for (const edge of flow.edges) {
      const red = edge.type === 'danger'
      expect(edge.data?.danger, edge.id).toBe(red)
      if (edge.source === 'agent') {
        expect(red, `${edge.id} is structural`).toBe(false)
      } else {
        expect(engineDanger.has(edge.id), `${edge.id} exists in the engine graph`).toBe(true)
        expect(red, edge.id).toBe(engineDanger.get(edge.id))
      }
    }
    // Nothing the engine draws is missing, and nothing extra is drawn.
    expect(flow.edges.filter((e) => e.source !== 'agent').map((e) => e.id).sort()).toEqual([...engineDanger.keys()].sort())
    expect(flow.edges.filter((e) => e.type === 'danger')).toHaveLength(evaluation.graph.edges.filter((e) => e.danger).length)
  })
})

describe('graph layout', () => {
  it('lays out agent, tools and capabilities left to right', () => {
    const { nodes } = buildFlow(evaluate(['gmail', 'postgres']))
    const x = (id: string) => nodes.find((n) => n.id === id)!.position.x
    expect(x('agent')).toBeLessThan(x('tool:gmail'))
    expect(x('tool:gmail')).toBeLessThan(x('cap:SEND_EXTERNAL'))
    expect(x('tool:postgres')).toBeLessThan(x('cap:DELETE_DATA'))
  })

  it('gives danger edges and capability nodes the worst severity they take part in', () => {
    const flow = buildFlow(evaluate(['calendar', 'slack']))
    const edge = (id: string) => flow.edges.find((e) => e.id === id)!
    const node = (id: string) => flow.nodes.find((n) => n.id === id)!
    expect(edge('tool:slack->cap:SEND_EXTERNAL').data?.severity).toBe('critical')
    expect(edge('tool:slack->cap:WRITE_PUBLIC').data?.severity).toBe('high')
    expect(edge('tool:calendar->cap:READ_PRIVATE_DATA').data?.severity).toBe('critical')
    expect(edge('tool:calendar->cap:WRITE_DATA').type).toBe('plain')
    expect(node('cap:WRITE_PUBLIC').data.severity).toBe('high')
    expect(node('cap:WRITE_DATA').data.severity).toBeNull()
  })

  it('shows only the agent when no tools are connected', () => {
    const flow = buildFlow(evaluate([]))
    expect(flow.nodes.map((n) => n.id)).toEqual(['agent'])
    expect(flow.edges).toEqual([])
  })
})

describe('graph focus', () => {
  const evaluation = evaluate(['gmail', 'calendar', 'slack', 'postgres'])
  const flow = buildFlow(evaluation)
  const emphasis = (f: ReturnType<typeof applyFocus>, id: string) =>
    (f.nodes.find((n) => n.id === id) ?? f.edges.find((e) => e.id === id))?.data?.emphasis

  it('selecting a node dims unrelated ones', () => {
    const f = applyFocus(flow, { kind: 'node', id: 'tool:slack' }, evaluation)
    expect(emphasis(f, 'tool:slack')).toBe('active')
    expect(emphasis(f, 'cap:WRITE_PUBLIC')).toBe('active')
    expect(emphasis(f, 'agent')).toBe('active')
    expect(emphasis(f, 'tool:gmail')).toBe('dimmed')
    expect(emphasis(f, 'cap:DELETE_DATA')).toBe('dimmed')
    expect(emphasis(f, 'tool:gmail->cap:SEND_EXTERNAL')).toBe('dimmed')
    expect(emphasis(f, 'tool:slack->cap:SEND_EXTERNAL')).toBe('active')
  })

  it('selecting the agent keeps everything visible', () => {
    const f = applyFocus(flow, { kind: 'node', id: 'agent' }, evaluation)
    expect(f.nodes.every((n) => n.data.emphasis === 'active')).toBe(true)
  })

  it("selecting a finding highlights only that finding's path", () => {
    const f = applyFocus(flow, { kind: 'path', ruleId: 'public-leak' }, evaluation)
    expect(emphasis(f, 'cap:READ_PRIVATE_DATA')).toBe('active')
    expect(emphasis(f, 'cap:WRITE_PUBLIC')).toBe('active')
    expect(emphasis(f, 'cap:SEND_EXTERNAL')).toBe('dimmed')
    expect(emphasis(f, 'tool:slack->cap:WRITE_PUBLIC')).toBe('active')
    expect(emphasis(f, 'tool:slack->cap:SEND_EXTERNAL')).toBe('dimmed')
    // Calendar's WRITE_DATA grant is not part of the leak.
    expect(emphasis(f, 'tool:calendar->cap:WRITE_DATA')).toBe('dimmed')
  })

  it('previewing a disconnect fix marks what it removes and nothing else', () => {
    const f = applyFocus(flow, { kind: 'fix', ruleId: 'exfiltration', optionId: 'disconnect:SEND_EXTERNAL' }, evaluation)
    // Exfiltration's sink is SEND_EXTERNAL: gmail and slack supply it.
    expect(emphasis(f, 'tool:gmail')).toBe('removing')
    expect(emphasis(f, 'tool:slack')).toBe('removing')
    expect(emphasis(f, 'cap:SEND_EXTERNAL')).toBe('removing')
    expect(emphasis(f, 'cap:WRITE_PUBLIC')).toBe('removing')
    expect(emphasis(f, 'tool:calendar')).toBe('normal')
    expect(emphasis(f, 'cap:READ_PRIVATE_DATA')).toBe('normal')
    expect(emphasis(f, 'tool:gmail->cap:READ_PRIVATE_DATA')).toBe('removing')
  })

  it('previewing a permission fix marks only the grants it removes', () => {
    const f = applyFocus(flow, { kind: 'fix', ruleId: 'exfiltration', optionId: 'revoke:SEND_EXTERNAL' }, evaluation)
    expect(emphasis(f, 'tool:gmail')).toBe('normal')
    expect(emphasis(f, 'tool:slack')).toBe('normal')
    expect(emphasis(f, 'tool:gmail->cap:SEND_EXTERNAL')).toBe('removing')
    expect(emphasis(f, 'tool:slack->cap:SEND_EXTERNAL')).toBe('removing')
    expect(emphasis(f, 'cap:SEND_EXTERNAL')).toBe('removing')
    expect(emphasis(f, 'tool:slack->cap:WRITE_PUBLIC')).toBe('normal')
    expect(emphasis(f, 'tool:gmail->cap:READ_PRIVATE_DATA')).toBe('normal')
  })

  it('ignores a focus on a finding that is not firing', () => {
    expect(applyFocus(flow, { kind: 'path', ruleId: 'destructive' }, evaluation)).toBe(flow)
  })

  it('describes the focus in words', () => {
    expect(describeFocus({ kind: 'node', id: 'tool:slack' }, evaluation)).toBe('Slack grants Write Public and Send External.')
    expect(describeFocus({ kind: 'node', id: 'cap:WRITE_PUBLIC' }, evaluation)).toBe(
      'Write Public comes from Slack. Part of: Public leak.',
    )
    expect(describeFocus({ kind: 'fix', ruleId: 'exfiltration', optionId: 'disconnect:SEND_EXTERNAL' }, evaluation)).toBe(
      'The fix would disconnect Gmail and Slack (shown dashed).',
    )
    // Without an option, the recommended fix: it clears both findings and keeps every tool.
    expect(describeFocus({ kind: 'fix', ruleId: 'exfiltration' }, evaluation)).toBe(
      'The fix would remove Read Private Data from Gmail, Calendar and Postgres (shown dashed).',
    )
    expect(describeFocus(null, evaluation)).toBeNull()
  })
})
