import { describe, expect, it } from 'vitest'
import { evaluate, isKnownTool, listRules, listTools, toolCapabilities } from './adapter'

// AEGIS_UI_SPEC.md §2, run against the real engine.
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

describe('engine adapter: spec §2 expected results', () => {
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
    expect(evaluate([])).toEqual({ tools: [], capabilities: [], sources: {}, paths: [], score: 0 })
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
