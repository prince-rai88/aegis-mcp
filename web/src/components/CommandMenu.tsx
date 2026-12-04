import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Command } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { downloadJson, fileSlug } from '@/lib/download'
import { buildReport } from '@/share/report'
import { evaluateAgent, selectActiveAgent, selectCatalog, usePlayground } from '@/state/playground'
import { SCENARIOS } from '@/state/scenarios'
import { useTheme } from '@/state/theme'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

interface CommandItem {
  id: string
  label: string
  run: () => void
}

/** Everything the menu can do right now, from the current state. */
function buildCommands(): CommandItem[] {
  const state = usePlayground.getState()
  const theme = useTheme.getState()
  const agent = state.view === 'agent' ? selectActiveAgent(state) : undefined
  const catalog = selectCatalog(state)
  const commands: CommandItem[] = []

  if (state.past.length > 0) commands.push({ id: 'undo', label: 'Undo the last change', run: state.undo })
  if (agent) {
    for (const s of SCENARIOS) {
      commands.push({ id: `scenario-${s.id}`, label: `Load scenario: ${s.name}`, run: () => state.loadScenario(s.id) })
    }
    for (const t of catalog.tools) {
      commands.push(
        agent.tools.includes(t.id)
          ? { id: `remove-${t.id}`, label: `Remove ${t.name}`, run: () => state.disconnect(t.id) }
          : { id: `add-${t.id}`, label: `Add ${t.name}`, run: () => state.connect(t.id) },
      )
    }
    commands.push({
      id: 'report',
      label: 'Export report',
      run: () =>
        downloadJson(buildReport(evaluateAgent(agent, catalog), agent.name), `aegis-report-${fileSlug(agent.name)}.json`),
    })
  }
  commands.push({ id: 'fleet', label: 'Go to all agents', run: state.showFleet })
  for (const a of state.workspace.agents) {
    if (a.id !== agent?.id) commands.push({ id: `open-${a.id}`, label: `Open agent: ${a.name}`, run: () => state.openAgent(a.id) })
  }
  const next = theme.theme === 'dark' ? 'light' : 'dark'
  commands.push({ id: 'theme', label: `Switch to ${next} theme`, run: theme.toggleTheme })
  commands.push({ id: 'tour', label: 'Start the tour', run: () => state.startTour() })
  return commands
}

const matches = (label: string, query: string) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => label.toLowerCase().includes(word))

/** Ctrl/Cmd+K: search and run any action from the keyboard. */
export function CommandMenu() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [commands, setCommands] = useState<CommandItem[]>([])
  const id = useId()

  const show = () => {
    setCommands(buildCommands())
    setQuery('')
    setActive(0)
    setOpen(true)
    dialogRef.current?.showModal()
  }
  const hide = () => dialogRef.current?.close()

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || event.shiftKey || event.altKey) return
      if (!(isMac ? event.metaKey : event.ctrlKey)) return
      event.preventDefault()
      if (dialogRef.current?.open) hide()
      else show()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const results = useMemo(() => commands.filter((c) => matches(c.label, query)), [commands, query])
  const current = results[Math.min(active, results.length - 1)]

  const run = (command: CommandItem | undefined) => {
    if (!command) return
    hide()
    command.run()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (results.length === 0 ? 0 : (Math.min(i, results.length - 1) + step + results.length) % results.length))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(current)
    }
  }

  useEffect(() => {
    if (current) document.getElementById(`${id}-${current.id}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [current, id])

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={show}
        aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
        aria-haspopup="dialog"
        title={`Commands (${isMac ? '⌘K' : 'Ctrl+K'})`}
      >
        <Command aria-hidden="true" />
        <span className="hidden sm:inline">Commands</span>
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && hide()}
        className="m-auto mt-[12vh] w-[min(560px,calc(100vw-2rem))] rounded-xl border border-border-strong bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
      >
        {open && (
          <div className="grid">
            <h2 id={`${id}-title`} className="sr-only">
              Commands
            </h2>
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={current ? `${id}-${current.id}` : undefined}
              aria-label="Search commands"
              placeholder="Search commands, tools, agents..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              className="h-12 border-b bg-transparent px-4 text-sm outline-none"
            />
            <ul id={`${id}-list`} role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-1">
              {results.map((c) => (
                <li
                  key={c.id}
                  id={`${id}-${c.id}`}
                  role="option"
                  aria-selected={c === current}
                  onClick={() => run(c)}
                  onMouseMove={() => setActive(results.indexOf(c))}
                  className="cursor-pointer rounded-md px-3 py-2 text-sm aria-selected:bg-muted"
                >
                  {c.label}
                </li>
              ))}
            </ul>
            {results.length === 0 && <p className="px-4 pb-4 text-sm text-muted-foreground">No commands match.</p>}
          </div>
        )}
      </dialog>
    </>
  )
}
