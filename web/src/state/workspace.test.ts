import { describe, expect, it } from 'vitest'
import { exportWorkspace, sanitizeWorkspace } from './workspace'

describe('workspace validation (local storage and imported files)', () => {
  it('rejects things that are not a workspace', () => {
    expect(sanitizeWorkspace(null)).toBeNull()
    expect(sanitizeWorkspace('agents')).toBeNull()
    expect(sanitizeWorkspace({ mcpServers: {} })).toBeNull()
  })

  it('keeps valid data unchanged', () => {
    const workspace = {
      agents: [{ id: 'agent-a', name: 'Support', tools: ['gmail', 'custom-crm'] }],
      customTools: [{ id: 'custom-crm', name: 'CRM', capabilities: ['READ_PRIVATE_DATA'], builtIn: false }],
    }
    expect(sanitizeWorkspace(workspace)).toEqual({ workspace, warnings: [] })
  })

  it('drops unknown permissions, unknown tools and bad entries, and says so', () => {
    const result = sanitizeWorkspace({
      agents: [
        { id: 'agent-a', name: 'Support', tools: ['gmail', 'gmail', 'ghost', 42] },
        { id: 'agent-a', name: 'Duplicate ID', tools: [] },
        { id: 'agent-b', name: '   ', tools: [] },
      ],
      customTools: [
        { id: 'custom-x', name: 'X', capabilities: ['READ_PRIVATE_DATA', 'LAUNCH_MISSILES'] },
        { id: 'gmail', name: 'Shadow Gmail', capabilities: [] },
        { id: 'Bad ID!', name: 'Bad', capabilities: [] },
      ],
    })!
    expect(result.workspace.customTools).toEqual([
      { id: 'custom-x', name: 'X', capabilities: ['READ_PRIVATE_DATA'], builtIn: false },
    ])
    expect(result.workspace.agents[0]).toEqual({ id: 'agent-a', name: 'Support', tools: ['gmail'] })
    expect(result.workspace.agents[1]?.name).toBe('Duplicate ID')
    expect(result.workspace.agents[1]?.id).not.toBe('agent-a')
    expect(result.workspace.agents).toHaveLength(2)
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'Removed unknown permissions from "X".',
        'Removed unknown tools from "Support".',
        'Skipped an agent without a name.',
      ]),
    )
  })

  it('keeps removed permissions only for connected tools and permissions they grant', () => {
    const result = sanitizeWorkspace({
      agents: [
        {
          id: 'agent-a',
          name: 'Support',
          tools: ['gmail'],
          revoked: { gmail: ['SEND_EXTERNAL', 'DELETE_DATA', 'NOPE'], slack: ['WRITE_PUBLIC'] },
        },
        { id: 'agent-b', name: 'Other', tools: ['gmail'], revoked: 'all' },
      ],
    })!
    expect(result.workspace.agents[0]).toEqual({
      id: 'agent-a',
      name: 'Support',
      tools: ['gmail'],
      revoked: { gmail: ['SEND_EXTERNAL'] },
    })
    expect(result.workspace.agents[1]).toEqual({ id: 'agent-b', name: 'Other', tools: ['gmail'] })
    expect(result.warnings).toEqual([
      'Removed unknown entries from the removed permissions of "Support".',
      'Removed unknown entries from the removed permissions of "Other".',
    ])
  })

  it('exports names and permissions only, in a versioned format that imports back', () => {
    const workspace = {
      agents: [{ id: 'agent-a', name: 'Support', tools: ['custom-crm'] }],
      customTools: [{ id: 'custom-crm', name: 'CRM', capabilities: ['SEND_EXTERNAL' as const], builtIn: false }],
    }
    const file = exportWorkspace(workspace)
    expect(file).toMatchObject({ format: 'aegis-workspace', version: 1 })
    expect(sanitizeWorkspace(JSON.parse(JSON.stringify(file)))?.workspace).toEqual(workspace)
  })
})
