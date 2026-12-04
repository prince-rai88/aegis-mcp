import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type RefObject } from 'react'
import { Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { listRules, planFixes, type AttackPath, type Evaluation, type FixOption } from '@/engine/adapter'
import { fixAction, fixConsequence, fixResult, joinNames, ruleExample, ruleTitle } from '@/engine/copy'
import { useEvaluation, useLastFix, usePlayground, type LastFix } from '@/state/playground'
import { ClearBadge, SeverityBadge } from './severity'

function FixOptionItem({
  option,
  evaluation,
  onPreview,
  onLeave,
}: {
  option: FixOption
  evaluation: Evaluation
  onPreview: () => void
  onLeave: () => void
}) {
  const applyFix = usePlayground((s) => s.applyFix)
  const id = useId()
  const action = fixAction(option, evaluation.names)
  return (
    <li className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div id={id}>
        <p className="font-medium">{action}</p>
        <p className="text-muted-foreground">{fixConsequence(option, evaluation.names)}</p>
        <p className="text-muted-foreground">{fixResult(option, evaluation.score)}</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        aria-label={`Apply: ${action}`}
        aria-describedby={id}
        onClick={() => applyFix(option.ruleId, option.id)}
        onMouseEnter={onPreview}
        onMouseLeave={onLeave}
        onFocus={(event) => {
          event.stopPropagation()
          onPreview()
        }}
      >
        Apply
      </Button>
    </li>
  )
}

function FindingCard({ path, evaluation }: { path: AttackPath; evaluation: Evaluation }) {
  const name = (toolId: string) => evaluation.names[toolId] ?? toolId
  const applyFix = usePlayground((s) => s.applyFix)
  const setPreview = usePlayground((s) => s.setPreview)
  const setPinned = usePlayground((s) => s.setPinned)
  const highlighted = usePlayground((s) => s.pinned?.kind === 'path' && s.pinned.ruleId === path.ruleId)
  const [explaining, setExplaining] = useState(false)
  const [showingOthers, setShowingOthers] = useState(false)
  const id = useId()
  const options = useMemo(() => planFixes(evaluation, path.ruleId), [evaluation, path.ruleId])
  const title = ruleTitle(path.ruleId)

  const [recommended, ...others] = options
  if (!recommended) return null
  // Hovering or focusing the card previews its path on the graph; a fix
  // button previews what that fix removes (spec §8).
  const previewPath = () => setPreview({ kind: 'path', ruleId: path.ruleId })
  const previewFix = (optionId: string) => setPreview({ kind: 'fix', ruleId: path.ruleId, optionId })
  const clearPreview = () => setPreview(null)
  const leavesCard = (event: FocusEvent) => !event.currentTarget.contains(event.relatedTarget as Node | null)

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
            <span className="font-medium">Recommended fix:</span> {fixAction(recommended, evaluation.names)}.
          </p>
          <p className="mt-1 text-muted-foreground">{fixConsequence(recommended, evaluation.names)}</p>
          <p className="mt-1 text-muted-foreground">{fixResult(recommended, evaluation.score)}</p>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            aria-describedby={`${id}-preview`}
            onClick={() => applyFix(path.ruleId, recommended.id)}
            onMouseEnter={() => previewFix(recommended.id)}
            onMouseLeave={previewPath}
            onFocus={(event) => {
              event.stopPropagation()
              previewFix(recommended.id)
            }}
          >
            Apply fix
          </Button>
          {others.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              aria-expanded={showingOthers}
              aria-controls={`${id}-others`}
              onClick={() => setShowingOthers((open) => !open)}
            >
              Other fixes ({others.length})
            </Button>
          )}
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

        <div id={`${id}-others`} hidden={!showingOthers} className="mt-3 border-t pt-3">
          <h4 className="text-sm font-medium">Other ways to clear this finding</h4>
          <ul className="mt-2 divide-y text-sm">
            {others.map((option) => (
              <FixOptionItem
                key={option.id}
                option={option}
                evaluation={evaluation}
                onPreview={() => previewFix(option.id)}
                onLeave={previewPath}
              />
            ))}
          </ul>
        </div>

        <div id={`${id}-explain`} hidden={!explaining} className="mt-3 border-t pt-3">
          <h4 className="text-sm font-medium">Example scenario</h4>
          <p className="mt-1 text-sm text-muted-foreground">{ruleExample(path.ruleId) ?? path.message}</p>
        </div>
      </article>
    </li>
  )
}

/** "removing Send External from Gmail", "disconnecting Gmail and Dropbox". */
function fixGerund(fix: LastFix, names: Record<string, string>) {
  const action = fixAction(fix, names)
  return fix.kind === 'revoke' ? `removing${action.slice('Remove'.length)}` : `disconnecting${action.slice('Disconnect'.length)}`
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
        Fixed <span className="font-medium">{ruleTitle(fix.ruleId)}</span> by {fixGerund(fix, names)}.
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
