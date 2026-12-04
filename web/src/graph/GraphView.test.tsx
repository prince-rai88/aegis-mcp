import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/App'
import { evaluate } from '@/engine/adapter'
import { usePlayground } from '@/state/playground'

function connect(...tools: string[]) {
  act(() => {
    for (const t of tools) usePlayground.getState().connect(t)
  })
}

const renderedEdges = (selector: string) => Array.from(document.querySelectorAll(selector)).map((g) => g.getAttribute('data-id'))
const caption = () => screen.getByRole('region', { name: 'Capability graph' })

describe('capability graph (rendered)', () => {
  beforeEach(() => usePlayground.getState().reset())

  it('draws exactly the danger edges the engine flags', async () => {
    render(<App />)
    connect('calendar', 'slack', 'postgres')
    const expected = evaluate(['calendar', 'slack', 'postgres'])
      .graph.edges.filter((e) => e.danger)
      .map((e) => `${e.source}->${e.target}`)
      .sort()
    expect(await screen.findByText('Sample agent', { selector: '.react-flow__node *' })).toBeInTheDocument()
    expect(renderedEdges('.react-flow__edge.aegis-edge--danger').sort()).toEqual(expected)
    expect(renderedEdges('.react-flow__edge.aegis-edge').length).toBe(evaluate(['calendar', 'slack', 'postgres']).graph.edges.length)
  })

  it('selects a node from the keyboard and describes it', async () => {
    const user = userEvent.setup()
    render(<App />)
    connect('slack')
    const slackNode = await screen.findByText('Slack', { selector: '.react-flow__node *' })
    const wrapper = slackNode.closest('.react-flow__node') as HTMLElement
    wrapper.focus()
    await user.keyboard('{Enter}')
    expect(within(caption()).getByText('Slack grants Write Public and Send External.')).toBeInTheDocument()
    await user.click(within(caption()).getByRole('button', { name: 'Clear selection' }))
    expect(within(caption()).getByText('Nothing selected.')).toBeInTheDocument()
  })

  it('previews a finding and its fix on the graph', async () => {
    render(<App />)
    connect('gmail', 'calendar', 'slack')
    const card = await screen.findByRole('article', { name: 'Public leak' })

    fireEvent.mouseEnter(card)
    expect(within(caption()).getByText(/^Public leak: Read Private Data and Write Public through/)).toBeInTheDocument()
    expect(document.querySelector('[data-id="cap:SEND_EXTERNAL"] .opacity-25')).not.toBeNull()

    // The recommended fix keeps every tool and removes one permission.
    fireEvent.mouseEnter(within(card).getByRole('button', { name: 'Apply fix' }))
    expect(
      within(caption()).getByText('The fix would remove Read Private Data from Gmail and Calendar (shown dashed).'),
    ).toBeInTheDocument()
    expect(document.querySelector('[data-id="tool:slack"]')).not.toHaveTextContent('Removed by fix')

    fireEvent.click(within(card).getByRole('button', { name: 'Other fixes (2)' }))
    fireEvent.mouseEnter(within(card).getByRole('button', { name: 'Apply: Disconnect Slack' }))
    expect(within(caption()).getByText('The fix would disconnect Slack (shown dashed).')).toBeInTheDocument()
    expect(document.querySelector('[data-id="tool:slack"]')).toHaveTextContent('Removed by fix')

    fireEvent.mouseLeave(card)
    expect(within(caption()).getByText('Nothing selected.')).toBeInTheDocument()
  })

  it('pins a finding with Highlight path', async () => {
    const user = userEvent.setup()
    render(<App />)
    connect('gmail')
    const card = await screen.findByRole('article', { name: 'Data exfiltration' })
    const toggle = within(card).getByRole('button', { name: 'Highlight path' })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await user.unhover(card)
    expect(within(caption()).getByText(/^Data exfiltration:/)).toBeInTheDocument()
  })
})
