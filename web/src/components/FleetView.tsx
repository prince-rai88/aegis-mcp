import { useId, useState, type FormEvent } from 'react'
import { FileJson, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { listRules, type Evaluation, type Severity } from '@/engine/adapter'
import { formatScore, highestSeverity, joinNames, SEVERITY_LABEL } from '@/engine/copy'
import { cn } from '@/lib/utils'
import { useFleet, usePlayground, type Agent } from '@/state/playground'
import { MAX_NAME_LENGTH } from '@/state/workspace'
import { ImportConfig } from './ImportConfig'
import { WorkspaceFile } from './WorkspaceFile'
import { SeverityIcon } from './severity'
import { severityText } from './severity-styles'

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium']

function severityCounts(evaluation: Evaluation) {
  return SEVERITY_ORDER.map((severity) => ({
    severity,
    count: evaluation.paths.filter((p) => p.severity === severity).length,
  })).filter((c) => c.count > 0)
}

/** Worst first: score, then number of critical findings, then name. */
function byRisk(a: { agent: Agent; evaluation: Evaluation }, b: { agent: Agent; evaluation: Evaluation }) {
  const critical = (e: Evaluation) => e.paths.filter((p) => p.severity === 'critical').length
  return (
    b.evaluation.score - a.evaluation.score ||
    critical(b.evaluation) - critical(a.evaluation) ||
    b.evaluation.paths.length - a.evaluation.paths.length ||
    a.agent.name.localeCompare(b.agent.name)
  )
}

function SummaryTile({ label, value, valueClass }: { label: string; value: string | number; valueClass?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 font-display text-3xl font-semibold tabular-nums tracking-tight', valueClass)}>{value}</dd>
    </div>
  )
}

function NewAgentForm({ onDone }: { onDone: () => void }) {
  const createAgent = usePlayground((s) => s.createAgent)
  const openAgent = usePlayground((s) => s.openAgent)
  const [name, setName] = useState('')
  const id = useId()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const agentId = createAgent(name)
    if (agentId) {
      onDone()
      openAgent(agentId)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4">
      <div className="grid gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          Agent name
        </label>
        <input
          id={id}
          autoFocus
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onDone()}
          placeholder="For example, Customer support assistant"
          className="h-9 w-72 max-w-full rounded-md border border-input bg-background px-3 text-sm"
        />
      </div>
      <Button type="submit" size="sm" disabled={!name.trim()}>
        Create and open
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onDone}>
        Cancel
      </Button>
    </form>
  )
}

export function FleetView() {
  const fleet = useFleet()
  const openAgent = usePlayground((s) => s.openAgent)
  const loadExamples = usePlayground((s) => s.loadExamples)
  const [form, setForm] = useState<'create' | 'import' | null>(null)
  /** Close a form and put focus back on the button that opened it. */
  const closeForm = (buttonId: string) => {
    setForm(null)
    requestAnimationFrame(() => document.getElementById(buttonId)?.focus())
  }

  const rows = [...fleet].sort(byRisk)
  const withCritical = fleet.filter(({ evaluation }) => evaluation.paths.some((p) => p.severity === 'critical')).length
  const openFindings = fleet.reduce((n, { evaluation }) => n + evaluation.paths.length, 0)
  const worst = highestSeverity(fleet.flatMap(({ evaluation }) => evaluation.paths.map((p) => p.severity)))
  const hasExamples = fleet.some(({ agent }) => agent.name.endsWith('(example)'))

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Agents</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Every agent in this workspace, checked against the engine's {listRules().length} rules. Saved in this
            browser only; nothing is uploaded.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!hasExamples && (
            <Button variant="outline" size="sm" onClick={loadExamples}>
              Load example agents
            </Button>
          )}
          <Button id="fleet-import" variant="outline" size="sm" onClick={() => setForm('import')} disabled={form === 'import'}>
            <FileJson aria-hidden="true" />
            Import MCP config
          </Button>
          <Button id="fleet-create" size="sm" onClick={() => setForm('create')} disabled={form === 'create'}>
            <Plus aria-hidden="true" />
            New agent
          </Button>
        </div>
      </div>

      {form === 'create' && <NewAgentForm onDone={() => closeForm('fleet-create')} />}
      {form === 'import' && <ImportConfig onDone={() => closeForm('fleet-import')} />}

      <section aria-label="Fleet summary">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryTile label="Agents" value={fleet.length} />
          <SummaryTile
            label="Agents with critical findings"
            value={withCritical}
            valueClass={withCritical > 0 ? 'text-critical' : undefined}
          />
          <SummaryTile label="Open findings" value={openFindings} valueClass={worst ? severityText[worst] : undefined} />
          <SummaryTile
            label="Clear agents"
            value={fleet.filter(({ evaluation }) => evaluation.tools.length > 0 && evaluation.paths.length === 0).length}
          />
        </dl>
      </section>

      {fleet.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong p-6 text-sm text-muted-foreground">
          No agents yet. Create one, or load the example agents to see how a fleet looks.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">Agents, highest risk first</caption>
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Agent
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Tools
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Findings
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Risk score
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ agent, evaluation }) => {
                const counts = severityCounts(evaluation)
                const top = highestSeverity(evaluation.paths.map((p) => p.severity))
                return (
                  <tr key={agent.id}>
                    <th scope="row" className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => openAgent(agent.id)}
                        className="text-left underline-offset-4 hover:underline"
                      >
                        {agent.name}
                      </button>
                    </th>
                    <td className="px-4 py-3 text-muted-foreground">
                      {evaluation.tools.length === 0
                        ? 'No tools'
                        : joinNames(evaluation.tools.map((t) => evaluation.names[t] ?? t))}
                    </td>
                    <td className="px-4 py-3">
                      {evaluation.tools.length === 0 ? (
                        <span className="text-muted-foreground">Not checked yet</span>
                      ) : counts.length === 0 ? (
                        <span className="text-clear">None found</span>
                      ) : (
                        <ul className="flex flex-wrap gap-x-3 gap-y-1">
                          {counts.map(({ severity, count }) => (
                            <li key={severity} className={cn('inline-flex items-center gap-1', severityText[severity])}>
                              <SeverityIcon severity={severity} />
                              {count} {SEVERITY_LABEL[severity].toLowerCase()}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-right font-display text-base font-semibold tabular-nums',
                        top && severityText[top],
                      )}
                    >
                      {formatScore(evaluation.score)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <WorkspaceFile />
    </div>
  )
}
