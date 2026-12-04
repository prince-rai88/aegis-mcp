import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type RefObject } from 'react'
import { Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CAP_LABELS, listRules, planDisconnectFix, type AttackPath, type Evaluation } from '@/engine/adapter'
import { formatScore, joinNames, ruleExample, ruleTitle } from '@/engine/copy'
import { useEvaluation, useLastFix, usePlayground, type LastFix } from '@/state/playground'
import { ClearBadge, SeverityBadge } from './severity'

function FindingCard({ path, evaluation }: { path: AttackPath; evaluation: Evaluation }) {
  const { tools, score: scoreBefore, catalog } = evaluation
  const name = (toolId: string) => evaluation.names[toolId] ?? toolId
  const applyFix = usePlayground((s) => s.applyFix)
  const setPreview = usePlayground((s) => s.setPreview)
  const setPinned = usePlayground((s) => s.setPinned)
  const highlighted = usePlayground((s) => s.pinned?.kind === 'path' && s.pinned.ruleId === path.ruleId)
  const [explaining, setExplaining] = useState(false)
  const id = useId()
  const plan = useMemo(() => planDisconnectFix(tools, path.ruleId, catalog), [tools, path.ruleId, catalog])
  const title = ruleTitle(path.ruleId)

  if (!plan) return null
  // Hovering or focusing the card previews its path on the graph; the Apply
  // fix button previews what the fix removes (spec §8).
  const previewPath = () => setPreview({ kind: 'path', ruleId: path.ruleId })
  const previewFix = () => setPreview({ kind: 'fix', ruleId: path.ruleId })
  const clearPreview = () => setPreview(null)
  const leavesCard = (event: FocusEvent) => !event.currentTarget.contains(event.relatedTarget as Node | null)
  const removedNames = joinNames(plan.removed.map(name))
  const remaining = plan.after.paths.length

  return (
    <li>
      <article
        aria-labelledby={`${id}-title`}
        className="rounded-xl border bg-card p-4"
        onMouseEnter={previewPath}
        onMouseLeave={clearPreview}
        onFocus={previewPath}
        onBlur={(event) => leavesCard(event) && clearPreview()}
      >
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={path.severity} />
          <h3 id={`${id}-title`} className="font-display text-base font-semibold">
            {title}
          </h3>
        </div>
        <p className="mt-2 font-mono text-xs text-muted-foreground">
          {path.source} + {path.sink}
        </p>
        <p className="mt-2 text-sm">{path.message}</p>
        <p className="mt-1 text-sm text-muted-foreground">Through {joinNames(path.viaTools.map(name))}</p>

        <div id={`${id}-preview`} className="mt-3 rounded-lg bg-muted p-3 text-sm">
          <p>
            <span className="font-medium">Fix:</span> disconnect {removedNames}, which{' '}
            {plan.removed.length === 1 ? 'supplies' : 'supply'} the {CAP_LABELS[plan.sink]} permission.
          </p>
          <p className="mt-1 text-muted-foreground">
            Risk score {formatScore(scoreBefore)} to {formatScore(plan.after.score)}
            {remaining > 0 && `, ${remaining} other ${remaining === 1 ? 'finding remains' : 'findings remain'}`}.
            {plan.after.tools.length === 0 && ' The agent is left with no tools.'}
          </p>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            aria-describedby={`${id}-preview`}
            onClick={() => applyFix(path.ruleId)}
            onMouseEnter={previewFix}
            onMouseLeave={previewPath}
            onFocus={(event) => {
              event.stopPropagation()
              previewFix()
            }}
          >
            Apply fix
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-pressed={highlighted}
            onClick={() => setPinned(highlighted ? null : { kind: 'path', ruleId: path.ruleId })}
          >
            Highlight path
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-expanded={explaining}
            aria-controls={`${id}-explain`}
            onClick={() => setExplaining((open) => !open)}
          >
            Explain
          </Button>
        </div>

        <div id={`${id}-explain`} hidden={!explaining} className="mt-3 border-t pt-3">
          <h4 className="text-sm font-medium">Example scenario</h4>
          <p className="mt-1 text-sm text-muted-foreground">{ruleExample(path.ruleId) ?? path.message}</p>
        </div>
      </article>
    </li>
  )
}

function FixNotice({
  fix,
  names,
  headingRef,
}: {
  fix: LastFix
  names: Record<string, string>
  headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const undo = usePlayground((s) => s.undo)
  const ref = useRef<HTMLDivElement>(null)

  // The finding the user acted on is gone, so move focus to the result.
  useEffect(() => {
    ref.current?.focus()
  }, [fix])

  return (
    <div ref={ref} tabIndex={-1} role="status" className="rounded-xl border border-border-strong bg-card p-4 text-sm">
      <p>
        Fixed <span className="font-medium">{ruleTitle(fix.ruleId)}</span> by disconnecting{' '}
        {joinNames(fix.removed.map((id) => names[id] ?? id))}.
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={() => {
          undo()
          headingRef.current?.focus()
        }}
      >
        <Undo2 aria-hidden="true" />
        Undo fix
      </Button>
    </div>
  )
}

export function FindingsPanel() {
  const evaluation = useEvaluation()
  const lastFix = useLastFix()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const hasTools = evaluation.tools.length > 0

  return (
    <section aria-labelledby="findings-title" className="grid content-start gap-3">
      <h2 id="findings-title" ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold">
        Findings
      </h2>

      {lastFix && <FixNotice fix={lastFix} names={evaluation.names} headingRef={headingRef} />}

      {!hasTools && !lastFix && (
        <p className="rounded-xl border border-dashed border-border-strong p-4 text-sm text-muted-foreground">
          Add a tool from the library to see which permission combinations Aegis flags.
        </p>
      )}

      {hasTools && evaluation.paths.length === 0 && (
        <div className="rounded-xl border bg-card p-4">
          <ClearBadge />
          <p className="mt-2 text-sm">No toxic combination found by these {listRules().length} rules.</p>
        </div>
      )}

      {evaluation.paths.length > 0 && (
        <ul className="grid gap-3">
          {evaluation.paths.map((path) => (
            <FindingCard key={path.ruleId} path={path} evaluation={evaluation} />
          ))}
        </ul>
      )}
    </section>
  )
}
