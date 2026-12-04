import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { usePlayground } from '@/state/playground'
import { exportWorkspace } from '@/state/workspace'

const shared = {
  agents: [
    { id: 'agent-x', name: 'Finance bot', tools: ['postgres', 'custom-ledger'], revoked: { postgres: ['DELETE_DATA' as const] } },
  ],
  customTools: [{ id: 'custom-ledger', name: 'Ledger', capabilities: ['EXECUTE' as const], builtIn: false }],
}

async function openFleet() {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'All agents' }))
  return user
}

describe('sharing a workspace', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('exports the workspace as a JSON file', async () => {
    const created: Blob[] = []
    URL.createObjectURL = vi.fn((blob: Blob) => (created.push(blob), 'blob:x'))
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = await openFleet()
    await user.click(screen.getByRole('button', { name: 'Export workspace' }))
    expect(click).toHaveBeenCalled()
    const file = JSON.parse(await created[0]!.text())
    expect(file).toMatchObject({ format: 'aegis-workspace', version: 1, agents: [{ name: 'Sample agent' }] })
    click.mockRestore()
  })

  it('replaces the workspace with an imported file after confirming, and Undo restores it', async () => {
    const user = await openFleet()
    const text = JSON.stringify(exportWorkspace(shared))
    await user.upload(screen.getByLabelText('Workspace file'), new File([text], 'team.json', { type: 'application/json' }))
    const group = await screen.findByRole('group', { name: 'Workspace file to import' })
    expect(group).toHaveTextContent('This file has 1 agent and 1 custom tool. Importing it replaces the 1 agent in this browser.')

    await user.click(within(group).getByRole('button', { name: 'Replace workspace' }))
    const row = screen.getByRole('rowheader', { name: 'Finance bot' }).closest('tr')!
    // Postgres without Delete Data plus Ledger's Execute: no destructive finding.
    expect(within(row).getByText('None found')).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'Sample agent' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('rowheader', { name: 'Sample agent' })).toBeInTheDocument()
  })

  it('refuses a file that is not a workspace', async () => {
    const user = await openFleet()
    await user.upload(screen.getByLabelText('Workspace file'), new File(['{"mcpServers": {}}'], 'mcp.json'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/looks like an MCP config/)
  })
})
