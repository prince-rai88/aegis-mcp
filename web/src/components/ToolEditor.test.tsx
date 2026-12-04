import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { usePlayground } from '@/state/playground'

const tools = () => screen.getByRole('region', { name: 'Tools' })
const findings = () => screen.getByRole('region', { name: 'Findings' })

describe('custom tools', () => {
  beforeEach(() => {
    usePlayground.getState().reset()
    localStorage.clear()
  })

  it('creates a custom tool, shows what the engine finds, and connects it', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(within(tools()).getByRole('button', { name: 'Add a custom tool' }))
    const form = within(tools()).getByRole('form', { name: 'New custom tool' })
    expect(within(form).getByRole('textbox', { name: 'Tool name' })).toHaveFocus()

    await user.keyboard('HR database')
    expect(within(form).getByText('No permissions chosen. This tool will not affect any finding.')).toBeInTheDocument()
    await user.click(within(form).getByRole('checkbox', { name: 'Read Private Data' }))
    expect(within(form).getByText('On its own, this tool triggers none of the rules.')).toBeInTheDocument()
    const send = within(form).getByRole('checkbox', { name: 'Send External' })
    expect(send).toHaveAccessibleDescription('Sends data outside the company, such as an email or an upload.')
    await user.click(send)
    expect(within(form).getByText('On its own, this tool triggers Data exfiltration (critical).')).toBeInTheDocument()

    await user.click(within(form).getByRole('button', { name: 'Save tool' }))
    const add = within(tools()).getByRole('button', { name: 'Add HR database' })
    await new Promise((r) => requestAnimationFrame(r))
    expect(add).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(within(findings()).getByRole('article', { name: 'Data exfiltration' })).toBeInTheDocument()
    expect(within(findings()).getByText('Through HR database')).toBeInTheDocument()
  })

  it('edits a custom tool and the findings follow', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(within(tools()).getByRole('button', { name: 'Add a custom tool' }))
    await user.keyboard('Webhook')
    await user.click(screen.getByRole('checkbox', { name: 'Send External' }))
    await user.click(screen.getByRole('button', { name: 'Save tool' }))
    await user.click(within(tools()).getByRole('button', { name: 'Add Webhook' }))
    await user.click(within(tools()).getByRole('button', { name: 'Add Calendar' }))
    expect(within(findings()).getByRole('article', { name: 'Data exfiltration' })).toBeInTheDocument()

    await user.click(within(tools()).getByRole('button', { name: 'Edit Webhook' }))
    const form = within(tools()).getByRole('form', { name: 'Edit Webhook' })
    expect(within(form).getByRole('checkbox', { name: 'Send External' })).toBeChecked()
    await user.click(within(form).getByRole('checkbox', { name: 'Send External' }))
    await user.click(within(form).getByRole('checkbox', { name: 'Write Data' }))
    await user.click(within(form).getByRole('button', { name: 'Save tool' }))

    expect(within(findings()).queryByRole('article')).not.toBeInTheDocument()
    expect(within(tools()).getByRole('list', { name: 'Webhook permissions' })).toHaveTextContent('Write Data')
  })

  it('refuses an empty or duplicate name, and Escape cancels', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(within(tools()).getByRole('button', { name: 'Add a custom tool' }))
    await user.click(screen.getByRole('button', { name: 'Save tool' }))
    const name = screen.getByRole('textbox', { name: 'Tool name' })
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('Enter a name for the tool.')

    await user.type(name, 'gmail')
    expect(name).toHaveAccessibleDescription('A tool named Gmail already exists.')
    await user.click(screen.getByRole('button', { name: 'Save tool' }))
    expect(usePlayground.getState().workspace.customTools).toEqual([])

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('form', { name: 'New custom tool' })).not.toBeInTheDocument()
  })

  it('deletes a custom tool from every agent, and Undo brings it back', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(within(tools()).getByRole('button', { name: 'Add a custom tool' }))
    await user.keyboard('CRM')
    await user.click(screen.getByRole('checkbox', { name: 'Read Private Data' }))
    await user.click(screen.getByRole('button', { name: 'Save tool' }))
    await user.click(within(tools()).getByRole('button', { name: 'Add CRM' }))

    await user.click(within(tools()).getByRole('button', { name: 'Delete CRM' }))
    expect(within(tools()).queryByRole('button', { name: 'Remove CRM' })).not.toBeInTheDocument()
    expect(usePlayground.getState().workspace.agents[0]?.tools).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(within(tools()).getByRole('button', { name: 'Remove CRM' })).toBeInTheDocument()
  })
})
