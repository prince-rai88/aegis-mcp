import { CAP_LABELS } from '@/engine/adapter'
import { joinNames, ruleTitle } from '@/engine/copy'
import { pathsUsing } from '@/engine/derive'
import { cn } from '@/lib/utils'
import { useEvaluation } from '@/state/playground'
import { SeverityIcon } from './severity'
import { severityText } from './severity-styles'

/**
 * What the agent can do, as text. Also the text equivalent of the graph
 * for anyone who cannot use the graph.
 */
export function PermissionList() {
  const evaluation = useEvaluation()

  return (
    <section aria-labelledby="permissions-title" className="rounded-xl border bg-card p-4">
      <h2 id="permissions-title" className="font-display text-lg font-semibold">
        What the agent can do
      </h2>
      {evaluation.capabilities.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No tools connected, so the agent has no permissions yet.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {evaluation.capabilities.map((cap) => {
            const tools = (evaluation.sources[cap] ?? []).map((id) => evaluation.names[id] ?? id)
            const paths = pathsUsing(evaluation, cap)
            return (
              <li key={cap} className="grid gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
                <div>
                  <span className="font-medium">{CAP_LABELS[cap]}</span>{' '}
                  <span className="font-mono text-xs text-muted-foreground">{cap}</span>
                  <p className="text-sm text-muted-foreground">from {joinNames(tools)}</p>
                </div>
                {paths.length > 0 && (
                  <ul aria-label="Part of" className="flex flex-wrap gap-x-3 gap-y-1 sm:justify-end">
                    {paths.map((p) => (
                      <li key={p.ruleId} className={cn('inline-flex items-center gap-1 text-sm', severityText[p.severity])}>
                        <SeverityIcon severity={p.severity} />
                        {ruleTitle(p.ruleId)}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
