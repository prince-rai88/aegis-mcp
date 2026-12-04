import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { usePlayground } from '@/state/playground'

const config = JSON.stringify({
  mcpServers: {
    gmail: { command: 'npx', args: ['-y', 'gmail-mcp'], env: { GMAIL_TOKEN: 'ya29.SECRET' } },
    crm: { command: 'crm-mcp', args: ['--api-key', 'sk-live-SECRET'] },
    notes: { type: 'http', url: 'https://notes.example.com/mcp?key=SECRET', headers: { Authorization: 'Bearer SECRET' } },
  },
})

async function openImport() {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'All agents' }))
  await user.click(screen.getByRole('button', { name: 'Import MCP config' }))
  return user
}

describe('MCP config import (UI)', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('turns a config into an agent after review, and keeps no secrets', async () => {
    const user = await openImport()
    const text = screen.getByRole('textbox', { name: 'Config file contents' })
    expect(text).toHaveFocus()
    fireEvent.change(text, { target: { value: config } })
    await user.click(screen.getByRole('button', { name: 'Read config' }))

    const review = screen.getByRole('region', { name: 'Import an MCP config' })
    expect(within(review).getByRole('heading', { name: 'Review 3 servers' })).toHaveFocus()
    expect(within(review).getByText(/Skipped env and headers for 2 servers/)).toBeInTheDocument()
    expect(within(review).getByRole('checkbox', { name: 'Use the built-in Gmail tool' })).toBeChecked()
    expect(within(review).getByText('With these permissions, this agent would have 1 finding: Data exfiltration (critical).')).toBeInTheDocument()

    // The CRM could not be matched; say what it can do.
    const crm = within(review).getByRole('heading', { name: 'crm' }).closest('li')!
    await user.click(within(crm).getByRole('checkbox', { name: 'Write Public' }))
    expect(within(review).getByText(/2 findings: Data exfiltration \(critical\) and Public leak \(high\)/)).toBeInTheDocument()

    const name = within(review).getByRole('textbox', { name: 'Agent name' })
    await user.clear(name)
    await user.type(name, 'Sales assistant')
    await user.click(within(review).getByRole('button', { name: 'Create agent' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Sales assistant' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Gmail' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove crm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove notes' })).toBeInTheDocument()

    const saved = localStorage.getItem('aegis-workspace') ?? ''
    for (const secret of ['SECRET', 'sk-live', 'ya29', 'Bearer', 'GMAIL_TOKEN', 'api-key']) {
      expect(saved).not.toContain(secret)
      expect(document.body.innerHTML).not.toContain(secret)
    }

    // One undo removes the whole import.
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(usePlayground.getState().workspace.customTools).toEqual([])
    expect(usePlayground.getState().workspace.agents).toHaveLength(1)
  })

  it('uses a custom tool when the suggested match is turned off', async () => {
    const user = await openImport()
    fireEvent.change(screen.getByRole('textbox', { name: 'Config file contents' }), {
      target: { value: '{"mcpServers": {"slack": {}}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Read config' }))
    await user.click(screen.getByRole('checkbox', { name: 'Use the built-in Slack tool' }))
    await user.click(screen.getByRole('checkbox', { name: 'Send External' }))
    await user.click(screen.getByRole('button', { name: 'Create agent' }))
    // The built-in is called Slack, so the custom tool gets its own name.
    expect(usePlayground.getState().workspace.customTools).toMatchObject([
      { name: 'slack (2)', capabilities: ['SEND_EXTERNAL'] },
    ])
  })

  it('explains a file it cannot read', async () => {
    const user = await openImport()
    await user.click(screen.getByRole('button', { name: 'Read config' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the contents of a config file, or choose the file.')
    fireEvent.change(screen.getByRole('textbox', { name: 'Config file contents' }), { target: { value: '{"agents": []}' } })
    await user.click(screen.getByRole('button', { name: 'Read config' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/No MCP servers found/)
  })

  it('reads a chosen file', async () => {
    const user = await openImport()
    const file = new File([config], 'claude_desktop_config.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Or choose the file'), file)
    expect(await screen.findByRole('heading', { name: 'Review 3 servers' })).toBeInTheDocument()
  })
})
