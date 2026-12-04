import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { usePlayground } from '@/state/playground'
import { SCENARIOS } from '@/state/scenarios'

/** Replace the open agent's tools with a ready-made scenario. A select plus a button, so arrowing through the list loads nothing. */
export function ScenarioPicker() {
  const loadScenario = usePlayground((s) => s.loadScenario)
  const [choice, setChoice] = useState(SCENARIOS[0]!.id)
  const id = useId()
  const scenario = SCENARIOS.find((s) => s.id === choice)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    loadScenario(choice)
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          Scenario
        </label>
        <select
          id={id}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          aria-describedby={`${id}-desc`}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
        >
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" variant="outline">
        Load scenario
      </Button>
      <p id={`${id}-desc`} className="basis-full text-xs text-muted-foreground">
        {scenario?.description} Replaces this agent's tools; you can undo it.
      </p>
    </form>
  )
}

/** Scenario buttons for an empty agent. */
export function ScenarioButtons() {
  const loadScenario = usePlayground((s) => s.loadScenario)
  return (
    <ul aria-label="Scenarios" className="mt-3 flex flex-wrap gap-2">
      {SCENARIOS.filter((s) => s.id !== 'everything').map((s) => (
        <li key={s.id}>
          <Button size="sm" variant="outline" onClick={() => loadScenario(s.id)}>
            {s.name}
          </Button>
        </li>
      ))}
    </ul>
  )
}
