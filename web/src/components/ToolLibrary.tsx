import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CAP_LABELS, type Evaluation, type ToolDef } from '@/engine/adapter'
import { edgeSeverity } from '@/engine/derive'
import { cn } from '@/lib/utils'
import { useCatalog, useEvaluation, usePlayground } from '@/state/playground'
import { SeverityIcon } from './severity'
import { severityBorder, severityText } from './severity-styles'

function ToolCard({ tool, evaluation }: { tool: ToolDef; evaluation: Evaluation }) {
  const toolId = tool.id
  const connected = evaluation.tools.includes(toolId)
  const connect = usePlayground((s) => s.connect)
  const disconnect = usePlayground((s) => s.disconnect)
  const restorePermissions = usePlayground((s) => s.restorePermissions)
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
  return (
    <section aria-labelledby="tools-title">
      <h2 id="tools-title" className="font-display text-lg font-semibold">
        Tools
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Add the tools this agent can use. Nothing real is connected.
      </p>
      <ul className="mt-3 grid gap-2">
        {catalog.tools.map((tool) => (
          <ToolCard key={tool.id} tool={tool} evaluation={evaluation} />
        ))}
      </ul>
    </section>
  )
}
