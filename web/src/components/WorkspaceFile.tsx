import { useId, useRef, useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePlayground } from '@/state/playground'
import { exportWorkspace, readWorkspaceFile, type Workspace } from '@/state/workspace'

const MAX_FILE_BYTES = 2_000_000

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Export the workspace as a JSON file, or replace it with one a teammate exported. */
export function WorkspaceFile() {
  const workspace = usePlayground((s) => s.workspace)
  const replaceWorkspace = usePlayground((s) => s.replaceWorkspace)
  const [pending, setPending] = useState<{ workspace: Workspace; warnings: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const id = useId()

  const download = () => {
    const blob = new Blob([JSON.stringify(exportWorkspace(workspace), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `aegis-workspace-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    setPending(null)
    if (!file) return
    if (file.size > MAX_FILE_BYTES) {
      setError('This file is larger than 2 MB, which is too big for a workspace file.')
      return
    }
    const result = readWorkspaceFile(await file.text())
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    setPending({ workspace: result.workspace, warnings: result.warnings })
  }

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-xl border bg-card p-4">
      <div>
        <h2 id={`${id}-title`} className="font-display text-lg font-semibold">
          Share this workspace
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Export the agents and custom tools as a JSON file a teammate can import. The file holds names and permissions
          only.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={download}>
          <Download aria-hidden="true" />
          Export workspace
        </Button>
        <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
          <Upload aria-hidden="true" />
          Import workspace
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Workspace file"
          className="sr-only"
          tabIndex={-1}
          onChange={choose}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-critical">
          {error}
        </p>
      )}

      {pending && (
        <div role="group" aria-label="Workspace file to import" className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
          <p>
            This file has {count(pending.workspace.agents.length, 'agent', 'agents')} and{' '}
            {count(pending.workspace.customTools.length, 'custom tool', 'custom tools')}. Importing it replaces the{' '}
            {count(workspace.agents.length, 'agent', 'agents')} in this browser. You can undo this.
          </p>
          {pending.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-muted-foreground">
              {pending.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                replaceWorkspace(pending.workspace)
                setPending(null)
              }}
            >
              Replace workspace
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
