import { useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CAP_LABELS, type Evaluation, type ToolDef } from '@/engine/adapter'
import { edgeSeverity } from '@/engine/derive'
import { cn } from '@/lib/utils'
import { useCatalog, useEvaluation, usePlayground } from '@/state/playground'
import { SeverityIcon } from './severity'
import { severityBorder, severityText } from './severity-styles'
import { ToolEditor } from './ToolEditor'

/** Move focus once React has rendered the element. */
const focusLater = (elementId: string) => requestAnimationFrame(() => document.getElementById(elementId)?.focus())

function ToolCard({ tool, evaluation, onEdit }: { tool: ToolDef; evaluation: Evaluation; onEdit: () => void }) {
  const toolId = tool.id
  const connected = evaluation.tools.includes(toolId)
  const connect = usePlayground((s) => s.connect)
  const disconnect = usePlayground((s) => s.disconnect)
  const restorePermissions = usePlayground((s) => s.restorePermissions)
  const deleteCustomTool = usePlayground((s) => s.deleteCustomTool)
  const revoked = evaluation.revoked[toolId] ?? []
  const name = tool.name
  const nameId = `tool-${toolId}-name`

  return (
    <li
      aria-labelledby={nameId}
      className={cn('min-w-0 rounded-lg border bg-card p-3', connected && 'border-border-strong')}
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <h3 id={nameId} className="font-medium">
            {name}
          </h3>
          {connected && (
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Check aria-hidden="true" className="size-3.5" />
              Connected
            </p>
          )}
        </div>
        <Button
          id={`tool-${toolId}-toggle`}
          size="sm"
          variant={connected ? 'outline' : 'default'}
          className="ml-auto shrink-0"
          aria-label={connected ? `Remove ${name}` : `Add ${name}`}
          onClick={() => (connected ? disconnect(toolId) : connect(toolId))}
        >
          {connected ? 'Remove' : 'Add'}
        </Button>
      </div>
      <ul aria-label={`${name} permissions`} className="mt-2 flex flex-wrap gap-1.5">
        {tool.capabilities.map((cap) => {
          if (revoked.includes(cap)) {
            return (
              <li
                key={cap}
                className="inline-flex items-center rounded-md border border-dashed border-border-strong px-1.5 py-0.5 text-xs text-muted-foreground line-through"
              >
                {CAP_LABELS[cap]}
                <span className="sr-only"> (removed for this agent)</span>
              </li>
            )
          }
          const severity = connected ? edgeSeverity(evaluation, toolId, cap) : null
          return (
            <li
              key={cap}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs',
                severity ? cn('border', severityBorder[severity], severityText[severity]) : 'bg-muted text-muted-foreground',
              )}
            >
              {severity && <SeverityIcon severity={severity} className="size-3" />}
              {CAP_LABELS[cap]}
              {severity && <span className="sr-only"> (part of an attack path)</span>}
            </li>
          )
        })}
      </ul>
      {!tool.builtIn && (
        <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
          <span>Custom tool</span>
          <Button
            id={`tool-${toolId}-edit`}
            size="xs"
            variant="link"
            className="ml-auto h-auto px-0"
            aria-label={`Edit ${name}`}
            onClick={onEdit}
          >
            Edit
          </Button>
          <Button
            size="xs"
            variant="link"
            className="h-auto px-0"
            aria-label={`Delete ${name}`}
            onClick={() => {
              deleteCustomTool(toolId)
              focusLater('tool-new')
            }}
          >
            Delete
          </Button>
        </div>
      )}
      {revoked.length > 0 && (
        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <span>Removed for this agent</span>
          <Button
            size="xs"
            variant="link"
            className="ml-auto h-auto px-0"
            aria-label={`Restore ${name} permissions`}
            onClick={() => restorePermissions(toolId)}
          >
            Restore
          </Button>
        </div>
      )}
    </li>
  )
}

export function ToolLibrary() {
  const evaluation = useEvaluation()
  const catalog = useCatalog()
  /** The custom tool being edited, 'new' while creating one, or null. */
  const [editing, setEditing] = useState<string | null>(null)
  const custom = catalog.tools.filter((t) => !t.builtIn)
  return (
    <section aria-labelledby="tools-title" data-tour="tools">
      <h2 id="tools-title" className="font-display text-lg font-semibold">
        Tools
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Add the tools this agent can use. Nothing real is connected.
      </p>
      <ul className="mt-3 grid gap-2">
        {catalog.tools.map((tool) =>
          editing === tool.id ? (
            <li key={tool.id}>
              <ToolEditor
                tool={tool}
                onDone={() => {
                  setEditing(null)
                  focusLater(`tool-${tool.id}-edit`)
                }}
              />
            </li>
          ) : (
            <ToolCard key={tool.id} tool={tool} evaluation={evaluation} onEdit={() => setEditing(tool.id)} />
          ),
        )}
      </ul>
      <div className="mt-3">
        {editing === 'new' ? (
          <ToolEditor
            onDone={(savedId) => {
              setEditing(null)
              focusLater(savedId ? `tool-${savedId}-toggle` : 'tool-new')
            }}
          />
        ) : (
          <>
            <Button id="tool-new" size="sm" variant="outline" className="w-full" onClick={() => setEditing('new')}>
              <Plus aria-hidden="true" />
              Add a custom tool
            </Button>
            {custom.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Describe an internal tool, such as a CRM or a webhook, by the permissions it grants.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
