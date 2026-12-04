import { formatScore } from '@/engine/copy'
import { useActiveAgent, usePlayground } from '@/state/playground'

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** Every change to the open agent in this session, newest first, with the engine's verdict after it. */
export function ActivityTimeline() {
  const agent = useActiveAgent()
  const activity = usePlayground((s) => s.activity)
  const entries = activity.filter((e) => e.agentId === agent?.id).reverse()

  return (
    <section aria-labelledby="activity-title" className="rounded-xl border bg-card p-4">
      <h2 id="activity-title" className="font-display text-lg font-semibold">
        Activity
      </h2>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Changes to this agent in this session will be listed here.</p>
      ) : (
        <ol className="mt-3 grid gap-0 border-l border-border-strong">
          {entries.map((e) => (
            <li key={e.id} className="relative grid gap-0.5 pb-3 pl-4 last:pb-0">
              <span aria-hidden="true" className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-border-strong" />
              <span className="text-sm">{e.text}</span>
              <span className="text-xs text-muted-foreground">
                <time dateTime={new Date(e.at).toISOString()}>{time(e.at)}</time>, then risk score {formatScore(e.score)}
                {' '}with {e.paths} attack {e.paths === 1 ? 'path' : 'paths'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
