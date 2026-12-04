import { useEffect } from 'react'
import { readShareHash } from '@/share/link'
import { LayoutList, Moon, ShieldHalf, Sun, Undo2, X } from 'lucide-react'
import { ActivityTimeline } from '@/components/ActivityTimeline'
import { CommandMenu } from '@/components/CommandMenu'
import { Tour } from '@/components/Tour'
import { shouldAutoStartTour } from '@/state/tour'
import { AgentHeader } from '@/components/AgentHeader'
import { FindingsPanel } from '@/components/FindingsPanel'
import { FleetView } from '@/components/FleetView'
import { GraphView } from '@/graph/GraphView'
import { PermissionList } from '@/components/PermissionList'
import { ScoreTiles } from '@/components/ScoreTiles'
import { ToolLibrary } from '@/components/ToolLibrary'
import { Button } from '@/components/ui/button'
import { useActiveAgent, usePlayground, type Agent } from '@/state/playground'
import { useTheme } from '@/state/theme'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function isTextInput(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}

function ThemeToggle() {
  const theme = useTheme((s) => s.theme)
  const toggleTheme = useTheme((s) => s.toggleTheme)
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={toggleTheme}>
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  )
}

function AgentView({ agent }: { agent: Agent }) {
  return (
    <>
      <AgentHeader key={agent.id} agent={agent} />
      <ScoreTiles />
      <div className="playground-grid">
        <div className="[grid-area:tools]">
          <ToolLibrary />
        </div>
        <div className="grid gap-6 [grid-area:graph]">
          <GraphView />
          <PermissionList />
          <ActivityTimeline />
        </div>
        <div className="[grid-area:findings]">
          <FindingsPanel />
        </div>
      </div>
    </>
  )
}

/** Open a share link once, then take it out of the address bar so a reload does not open it again. */
function useShareLink() {
  const openShared = usePlayground((s) => s.openShared)
  useEffect(() => {
    const shared = readShareHash(window.location.hash)
    if (!shared) return
    history.replaceState(null, '', window.location.pathname + window.location.search)
    openShared(shared.tools, shared.revoked, shared.ignored)
  }, [openShared])
}

function Notice() {
  const notice = usePlayground((s) => s.notice)
  const dismissNotice = usePlayground((s) => s.dismissNotice)
  return (
    <div role="status" className={notice ? 'flex items-start gap-3 rounded-xl border border-border-strong bg-card p-3 text-sm' : 'sr-only'}>
      {notice && (
        <>
          <p className="flex-1">{notice}</p>
          <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={dismissNotice}>
            <X aria-hidden="true" />
          </Button>
        </>
      )}
    </div>
  )
}

export default function App() {
  const undo = usePlayground((s) => s.undo)
  const canUndo = usePlayground((s) => s.past.length > 0)
  const view = usePlayground((s) => s.view)
  const showFleet = usePlayground((s) => s.showFleet)
  const agent = useActiveAgent()
  const showingFleet = view === 'fleet' || !agent
  useShareLink()

  // First visit: start the tour by itself.
  const startTour = usePlayground((s) => s.startTour)
  useEffect(() => {
    if (shouldAutoStartTour()) startTour(true)
  }, [startTour])

  // Ctrl+Z / Cmd+Z undoes the last change, except while typing in a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return
      if (!(isMac ? event.metaKey : event.ctrlKey) || isTextInput(event.target)) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-360 items-center gap-3 px-4 py-3 sm:px-6">
          <ShieldHalf aria-hidden="true" className="size-6 text-primary" />
          <span className="font-display text-lg font-semibold tracking-tight">Aegis</span>
          <span className="hidden text-sm text-muted-foreground md:inline">Agent permission auditor</span>
          <nav aria-label="Main" className="ml-auto">
            <Button
              variant="ghost"
              size="sm"
              data-tour="fleet"
              onClick={showFleet}
              aria-current={showingFleet ? 'page' : undefined}
            >
              <LayoutList aria-hidden="true" />
              All agents
            </Button>
          </nav>
          <Button
            variant="outline"
            size="sm"
            disabled={!canUndo}
            onClick={undo}
            aria-keyshortcuts={isMac ? 'Meta+Z' : 'Control+Z'}
          >
            <Undo2 aria-hidden="true" />
            Undo
          </Button>
          <CommandMenu />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto grid max-w-360 gap-6 px-4 py-6 sm:px-6">
        <Notice />
        {showingFleet ? <FleetView /> : <AgentView agent={agent} />}
      </main>
      <Tour />
    </div>
  )
}
