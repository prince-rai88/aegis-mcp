import { describe, expect, it } from 'vitest'
import {
  AGENT_LABEL,
  evaluate,
  isKnownTool,
  listRules,
  listTools,
  makeCatalog,
  planDisconnectFix,
  planFixes,
  toolCapabilities,
} from './adapter'

// Expected results for single tools and known combinations, run against the real engine.
const EXPECTED: { tools: string[]; score: number; rules: string[] }[] = [
  { tools: ['gmail'], score: 1, rules: ['exfiltration'] },
  { tools: ['dropbox'], score: 1, rules: ['exfiltration'] },
  { tools: ['slack'], score: 0, rules: [] },
  { tools: ['calendar'], score: 0, rules: [] },
  { tools: ['filesystem'], score: 0, rules: [] },
  { tools: ['postgres'], score: 0, rules: [] },
  { tools: ['gmail', 'dropbox'], score: 1, rules: ['exfiltration'] },
  { tools: ['calendar', 'slack'], score: 1, rules: ['exfiltration', 'public-leak'] },
  { tools: ['postgres', 'filesystem'], score: 0.6, rules: ['destructive'] },
]

const ruleIds = (toolIds: string[]) => evaluate(toolIds).paths.map((p) => p.ruleId).sort()

describe('engine adapter: expected results', () => {
  it.each(EXPECTED)('$tools → score $score, rules $rules', ({ tools, score, rules }) => {
    const result = evaluate(tools)
    expect(result.score).toBe(score)
    expect(result.paths.map((p) => p.ruleId).sort()).toEqual([...rules].sort())
  })
})

describe('engine adapter: behaviour', () => {
  it('exposes the registry and rules from the engine', () => {
    expect(listTools()).toEqual(['gmail', 'dropbox', 'postgres', 'slack', 'filesystem', 'calendar'])
    expect(listRules().map((r) => r.id)).toEqual(['exfiltration', 'public-leak', 'destructive'])
    expect(toolCapabilities('gmail')).toEqual(['SEND_EXTERNAL', 'READ_PRIVATE_DATA'])
    expect(toolCapabilities('nope')).toEqual([])
  })

  it('returns an empty result for no tools', () => {
    expect(evaluate([])).toEqual({
      tools: [],
      revoked: {},
      names: expect.objectContaining({ gmail: 'Gmail' }),
      catalog: expect.objectContaining({ registry: expect.any(Object) }),
      capabilities: [],
      sources: {},
      paths: [],
      score: 0,
      graph: { nodes: [{ id: 'agent', type: 'agent', label: AGENT_LABEL }], edges: [] },
    })
  })

  it("passes through the engine's danger flags on graph edges", () => {
    const { edges } = evaluate(['gmail', 'dropbox']).graph
    const danger = (source: string, target: string) => edges.find((e) => e.source === source && e.target === target)?.danger
    expect(danger('tool:gmail', 'cap:READ_PRIVATE_DATA')).toBe(true)
    expect(danger('tool:gmail', 'cap:SEND_EXTERNAL')).toBe(true)
    expect(danger('tool:dropbox', 'cap:SEND_EXTERNAL')).toBe(true)
    expect(danger('tool:dropbox', 'cap:WRITE_DATA')).toBe(false)
  })

  it('names the tools that supply each side of a path', () => {
    const exfil = evaluate(['calendar', 'slack']).paths.find((p) => p.ruleId === 'exfiltration')
    expect(exfil?.viaTools.sort()).toEqual(['calendar', 'slack'])
    expect(exfil?.severity).toBe('critical')
  })

  it('does not leak state between calls', () => {
    expect(ruleIds(['gmail'])).toEqual(['exfiltration'])
    // If gmail were still connected, slack would inherit its READ_PRIVATE_DATA.
    expect(ruleIds(['slack'])).toEqual([])
    expect(ruleIds(['calendar'])).toEqual([])
  })

  it('gives the same result regardless of tool order', () => {
    expect(evaluate(['slack', 'calendar']).score).toBe(evaluate(['calendar', 'slack']).score)
    expect(ruleIds(['slack', 'calendar'])).toEqual(ruleIds(['calendar', 'slack']))
  })

  it('ignores duplicate tool IDs', () => {
    expect(evaluate(['gmail', 'gmail']).tools).toEqual(['gmail'])
  })

  it('rejects unknown tools without changing state', () => {
    expect(isKnownTool('gmail')).toBe(true)
    expect(isKnownTool('toString')).toBe(false)
    expect(() => evaluate(['gmail', 'nope'])).toThrow(/Unknown tool: nope/)
    expect(ruleIds(['slack'])).toEqual([])
  })
})

describe('engine adapter: disconnect fix (same choice as apply_policy_fix)', () => {
  it('gmail + dropbox, exfiltration: disconnects both and leaves no tools', () => {
    const plan = planDisconnectFix(['gmail', 'dropbox'], 'exfiltration')
    expect(plan?.sink).toBe('SEND_EXTERNAL')
    expect(plan?.removed.sort()).toEqual(['dropbox', 'gmail'])
    expect(plan?.after.tools).toEqual([])
    expect(plan?.after.score).toBe(0)
  })

  it('calendar + slack, exfiltration: disconnects slack, which also clears public-leak', () => {
    const plan = planDisconnectFix(['calendar', 'slack'], 'exfiltration')
    expect(plan?.removed).toEqual(['slack'])
    expect(plan?.after.tools).toEqual(['calendar'])
    expect(plan?.after.paths).toEqual([])
  })

  it('postgres + filesystem, destructive: disconnects filesystem (the EXECUTE supplier)', () => {
    const plan = planDisconnectFix(['postgres', 'filesystem'], 'destructive')
    expect(plan?.removed).toEqual(['filesystem'])
    expect(plan?.after.tools).toEqual(['postgres'])
    expect(plan?.after.score).toBe(0)
  })

  it('gmail + slack + calendar, public-leak: score stays capped at 1 because exfiltration remains', () => {
    const plan = planDisconnectFix(['gmail', 'slack', 'calendar'], 'public-leak')
    expect(plan?.removed).toEqual(['slack'])
    expect(plan?.after.paths.map((p) => p.ruleId)).toEqual(['exfiltration'])
    expect(plan?.after.score).toBe(1)
  })

  it('returns null for a rule that is not firing', () => {
    expect(planDisconnectFix(['slack'], 'exfiltration')).toBeNull()
    expect(planDisconnectFix(['gmail'], 'no-such-rule')).toBeNull()
  })
})

describe('engine adapter: custom tools', () => {
  const catalog = makeCatalog([
    { id: 'custom-hr-db', name: 'HR database', capabilities: ['READ_PRIVATE_DATA'], builtIn: false },
    { id: 'custom-webhook', name: 'Outbound webhook', capabilities: ['SEND_EXTERNAL'], builtIn: false },
    // A custom tool may not shadow a built-in one.
    { id: 'gmail', name: 'Fake Gmail', capabilities: [], builtIn: false },
  ])

  it('lists built-in tools first, then custom ones, and ignores shadowing IDs', () => {
    expect(listTools(catalog)).toEqual([...listTools(), 'custom-hr-db', 'custom-webhook'])
    expect(toolCapabilities('gmail', catalog)).toEqual(['SEND_EXTERNAL', 'READ_PRIVATE_DATA'])
    expect(catalog.names['gmail']).toBe('Gmail')
  })

  it('runs the real rules over custom tools', () => {
    const result = evaluate(['custom-hr-db', 'custom-webhook'], catalog, 'Payroll bot')
    expect(result.paths.map((p) => p.ruleId)).toEqual(['exfiltration'])
    expect(result.score).toBe(1)
    expect(result.graph.nodes.find((n) => n.id === 'agent')?.label).toBe('Payroll bot')
    expect(result.graph.nodes.find((n) => n.id === 'tool:custom-hr-db')?.label).toBe('HR database')
    expect(result.graph.edges.every((e) => e.danger)).toBe(true)
  })

  it('a custom tool alone is evaluated like any other', () => {
    expect(evaluate(['custom-hr-db'], catalog).paths).toEqual([])
    expect(() => evaluate(['custom-hr-db'])).toThrow(/Unknown tool/)
  })

  it('plans the disconnect fix over custom tools', () => {
    const plan = planDisconnectFix(['custom-hr-db', 'custom-webhook', 'slack'], 'exfiltration', catalog)
    expect(plan?.removed).toEqual(['custom-webhook', 'slack'])
    expect(plan?.after.tools).toEqual(['custom-hr-db'])
  })
})

describe('engine adapter: removed permissions and fix options', () => {
  it('evaluates a tool without the permissions removed from it', () => {
    const ev = evaluate(['gmail'], undefined, undefined, { gmail: ['SEND_EXTERNAL'], slack: ['WRITE_PUBLIC'] })
    expect(ev.capabilities).toEqual(['READ_PRIVATE_DATA'])
    expect(ev.paths).toEqual([])
    expect(ev.score).toBe(0)
    // Only connected tools and permissions they really grant are kept.
    expect(ev.revoked).toEqual({ gmail: ['SEND_EXTERNAL'] })
    expect(ev.graph.edges.map((e) => e.target)).toEqual(['cap:READ_PRIVATE_DATA'])
  })

  it('offers removing either permission, or disconnecting, best first', () => {
    const options = planFixes(evaluate(['gmail', 'dropbox']), 'exfiltration')
    expect(options.map((o) => [o.id, o.tools, o.after.score])).toEqual([
      ['revoke:SEND_EXTERNAL', ['gmail', 'dropbox'], 0],
      ['revoke:READ_PRIVATE_DATA', ['gmail', 'dropbox'], 0],
      ['disconnect:SEND_EXTERNAL', ['gmail', 'dropbox'], 0],
    ])
    expect(options[0]?.after.tools).toEqual(['gmail', 'dropbox'])
    expect(options[2]?.after.tools).toEqual([])
  })

  it('ranks a fix that clears more findings first', () => {
    // Removing Send External from Slack leaves the public leak; removing Read Private Data clears both.
    const options = planFixes(evaluate(['calendar', 'slack']), 'exfiltration')
    expect(options.map((o) => [o.id, o.after.score])).toEqual([
      ['revoke:READ_PRIVATE_DATA', 0],
      ['disconnect:SEND_EXTERNAL', 0],
      ['revoke:SEND_EXTERNAL', 0.6],
    ])
  })

  it('plans the disconnect from what tools still grant after removals', () => {
    // Gmail no longer sends externally, so only Slack would be disconnected.
    const ev = evaluate(['gmail', 'slack'], undefined, undefined, { gmail: ['SEND_EXTERNAL'] })
    const disconnect = planFixes(ev, 'exfiltration').find((o) => o.kind === 'disconnect')
    expect(disconnect?.tools).toEqual(['slack'])
    expect(disconnect?.after.revoked).toEqual({ gmail: ['SEND_EXTERNAL'] })
  })

  it('offers nothing for a rule that is not firing', () => {
    expect(planFixes(evaluate(['slack']), 'exfiltration')).toEqual([])
  })
})
