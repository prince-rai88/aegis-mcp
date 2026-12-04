import type { ReactNode } from 'react'
import { listRules } from '@/engine/adapter'
import { formatScore, highestSeverity, joinNames, SEVERITY_LABEL } from '@/engine/copy'
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber'
import { cn } from '@/lib/utils'
import { useCatalog, useEvaluation, useLastFix } from '@/state/playground'
import { severityText } from './severity-styles'

function Tile({ label, value, note, valueClass }: { label: string; value: ReactNode; note: ReactNode; valueClass?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 font-display text-3xl font-semibold tabular-nums tracking-tight', valueClass)}>{value}</dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
    </div>
  )
}

export function ScoreTiles() {
  const evaluation = useEvaluation()
  const lastFix = useLastFix()
  const catalog = useCatalog()
  const top = highestSeverity(evaluation.paths.map((p) => p.severity))

  const score = useAnimatedNumber(evaluation.score)
  const pathCount = useAnimatedNumber(evaluation.paths.length)
  const toolCount = useAnimatedNumber(evaluation.tools.length)

  const pathWord = evaluation.paths.length === 1 ? 'attack path' : 'attack paths'
  const announcement =
    `Risk score ${formatScore(evaluation.score)}` +
    (top ? `, ${SEVERITY_LABEL[top].toLowerCase()}` : '') +
    `. ${evaluation.paths.length} ${pathWord}.`

  return (
    <section aria-label="Summary">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Risk score"
          value={formatScore(score)}
          valueClass={top ? severityText[top] : undefined}
          note={lastFix ? `was ${formatScore(lastFix.scoreBefore)} before the fix` : 'out of 1.0'}
        />
        <Tile
          label="Attack paths"
          value={Math.round(pathCount)}
          note={lastFix ? `was ${lastFix.pathsBefore} before the fix` : `from ${listRules().length} rules`}
        />
        <Tile label="Tools connected" value={Math.round(toolCount)} note={`of ${catalog.tools.length} in the library`} />
        <Tile
          label="Permissions removed"
          value={Object.values(evaluation.revoked).reduce((n, caps) => n + caps.length, 0)}
          note={
            Object.keys(evaluation.revoked).length > 0
              ? `from ${joinNames(Object.keys(evaluation.revoked).map((id) => evaluation.names[id] ?? id))}`
              : 'none so far'
          }
        />
      </dl>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  )
}
