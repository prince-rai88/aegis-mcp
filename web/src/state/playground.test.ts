import { beforeEach, describe, expect, it } from 'vitest'
import { selectActiveAgent, usePlayground } from './playground'

const state = () => usePlayground.getState()
const tools = () => selectActiveAgent(state())?.tools

describe('playground state: the open agent', () => {
  beforeEach(() => state().reset())

  it('starts with one empty sample agent', () => {
    expect(state().workspace.agents).toEqual([{ id: 'agent-sample', name: 'Sample agent', tools: [] }])
    expect(state().view).toBe('agent')
  })

  it('connects tools once, in library order, and ignores unknown IDs', () => {
    state().connect('slack')
    state().connect('gmail')
    state().connect('gmail')
    state().connect('nope')
    expect(tools()).toEqual(['gmail', 'slack'])
    expect(state().past).toHaveLength(2)
  })

  it('applies the recommended fix: removes a permission and keeps the tools', () => {
    state().connect('gmail')
    state().connect('dropbox')
    expect(state().applyFix('exfiltration')).toMatchObject({ kind: 'revoke', capability: 'SEND_EXTERNAL' })
    expect(tools()).toEqual(['gmail', 'dropbox'])
    expect(selectActiveAgent(state())?.revoked).toEqual({ gmail: ['SEND_EXTERNAL'], dropbox: ['SEND_EXTERNAL'] })
    expect(state().lastFix).toMatchObject({
      agentId: 'agent-sample',
      ruleId: 'exfiltration',
      kind: 'revoke',
      capability: 'SEND_EXTERNAL',
      tools: ['gmail', 'dropbox'],
      scoreBefore: 1,
      pathsBefore: 1,
    })
  })

  it('applies a chosen fix option, such as disconnecting', () => {
    state().connect('gmail')
    state().connect('dropbox')
    expect(state().applyFix('exfiltration', 'disconnect:SEND_EXTERNAL')?.tools).toEqual(['gmail', 'dropbox'])
    expect(tools()).toEqual([])
    expect(state().applyFix('exfiltration', 'no-such-option')).toBeNull()
  })

  it('restores removed permissions, and forgets them when the tool is disconnected', () => {
    state().connect('gmail')
    state().applyFix('exfiltration')
    state().restorePermissions('gmail')
    expect(selectActiveAgent(state())?.revoked).toBeUndefined()
    state().undo()
    expect(selectActiveAgent(state())?.revoked).toEqual({ gmail: ['SEND_EXTERNAL'] })
    state().disconnect('gmail')
    state().connect('gmail')
    expect(selectActiveAgent(state())).toEqual({ id: 'agent-sample', name: 'Sample agent', tools: ['gmail'] })
  })

  it('does nothing for a rule that is not firing', () => {
    state().connect('slack')
    expect(state().applyFix('exfiltration')).toBeNull()
    expect(tools()).toEqual(['slack'])
    expect(state().past).toHaveLength(1)
  })

  it('undoes fixes, connects and disconnects step by step', () => {
    state().connect('calendar')
    state().connect('slack')
    state().applyFix('public-leak', 'disconnect:WRITE_PUBLIC')
    expect(tools()).toEqual(['calendar'])

    state().undo()
    expect(tools()).toEqual(['slack', 'calendar'])
    expect(state().lastFix).toBeNull()

    state().disconnect('calendar')
    state().undo()
    state().undo()
    state().undo()
    expect(tools()).toEqual([])
    state().undo()
    expect(tools()).toEqual([])
  })

  it('clears the fix note on the next change', () => {
    state().connect('gmail')
    state().applyFix('exfiltration')
    state().connect('slack')
    expect(state().lastFix).toBeNull()
  })
})

describe('playground state: agents and custom tools', () => {
  beforeEach(() => state().reset())

  it('creates, opens, renames and deletes agents, all undoable', () => {
    const id = state().createAgent('  Payroll   bot ', ['postgres', 'nope'])!
    expect(state().workspace.agents.find((a) => a.id === id)).toEqual({ id, name: 'Payroll bot', tools: ['postgres'] })
    expect(state().createAgent('   ')).toBeNull()

    state().openAgent(id)
    expect(state().activeAgentId).toBe(id)
    expect(state().view).toBe('agent')

    state().renameAgent(id, 'Payroll assistant')
    expect(selectActiveAgent(state())?.name).toBe('Payroll assistant')

    state().deleteAgent(id)
    expect(state().workspace.agents.map((a) => a.id)).toEqual(['agent-sample'])
    expect(state().view).toBe('fleet')

    state().undo()
    expect(state().workspace.agents.some((a) => a.id === id)).toBe(true)
  })

  it('keeps each agent’s tools separate', () => {
    const other = state().createAgent('Other')!
    state().connect('gmail')
    state().openAgent(other)
    state().connect('slack')
    expect(state().workspace.agents.map((a) => a.tools)).toEqual([['gmail'], ['slack']])
  })

  it('only shows the fix note on the agent it was applied to', () => {
    const other = state().createAgent('Other')!
    state().connect('gmail')
    state().applyFix('exfiltration')
    expect(state().lastFix?.agentId).toBe('agent-sample')
    state().openAgent(other)
    expect(state().lastFix?.agentId).not.toBe(state().activeAgentId)
  })

  it('adds, edits and deletes custom tools, removing them from agents', () => {
    state().saveCustomTool({ id: 'custom-hr-1', name: 'HR system', capabilities: ['READ_PRIVATE_DATA'], builtIn: false })
    state().connect('custom-hr-1')
    state().connect('slack')
    expect(tools()).toEqual(['slack', 'custom-hr-1'])

    state().saveCustomTool({ id: 'custom-hr-1', name: 'HR system v2', capabilities: ['READ_PRIVATE_DATA', 'EXECUTE'], builtIn: false })
    expect(state().workspace.customTools).toEqual([
      { id: 'custom-hr-1', name: 'HR system v2', capabilities: ['READ_PRIVATE_DATA', 'EXECUTE'], builtIn: false },
    ])

    state().deleteCustomTool('custom-hr-1')
    expect(state().workspace.customTools).toEqual([])
    expect(tools()).toEqual(['slack'])
  })

  it('refuses a custom tool that would replace a built-in one', () => {
    state().saveCustomTool({ id: 'gmail', name: 'Not Gmail', capabilities: [], builtIn: false })
    expect(state().workspace.customTools).toEqual([])
  })

  it('loads clearly labelled example agents into the fleet', () => {
    state().loadExamples()
    expect(state().view).toBe('fleet')
    expect(state().workspace.agents.slice(1).every((a) => a.name.endsWith('(example)'))).toBe(true)
  })
})
