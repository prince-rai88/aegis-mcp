import { useEffect } from 'react'
import { ShieldHalf, Undo2 } from 'lucide-react'
import { FindingsPanel } from '@/components/FindingsPanel'
import { GraphView } from '@/graph/GraphView'
import { PermissionList } from '@/components/PermissionList'
import { ScoreTiles } from '@/components/ScoreTiles'
import { ToolLibrary } from '@/components/ToolLibrary'
import { Button } from '@/components/ui/button'
import { usePlayground } from '@/state/playground'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function isTextInput(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}

export default function App() {
  const undo = usePlayground((s) => s.undo)
  const canUndo = usePlayground((s) => s.past.length > 0)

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
          <span className="hidden text-sm text-muted-foreground sm:inline">Agent permission playground</span>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            disabled={!canUndo}
            onClick={undo}
            aria-keyshortcuts={isMac ? 'Meta+Z' : 'Control+Z'}
          >
            <Undo2 aria-hidden="true" />
            Undo
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-360 gap-6 px-4 py-6 sm:px-6">
        <h1 className="sr-only">Aegis agent permission playground</h1>
        <ScoreTiles />
        <div className="playground-grid">
          <div className="[grid-area:tools]">
            <ToolLibrary />
          </div>
          <div className="grid gap-6 [grid-area:graph]">
            <GraphView />
            <PermissionList />
          </div>
          <div className="[grid-area:findings]">
            <FindingsPanel />
          </div>
        </div>
      </main>
    </div>
  )
}
