import { useId, useMemo, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ALL_CAPABILITIES, CAP_LABELS, evaluate, makeCatalog, type Capability, type ToolDef } from '@/engine/adapter'
import { CAP_DESCRIPTIONS, joinNames, ruleTitle, SEVERITY_LABEL } from '@/engine/copy'
import { useCatalog, usePlayground } from '@/state/playground'
import { cleanName, MAX_NAME_LENGTH, newCustomToolId } from '@/state/workspace'

const DRAFT_ID = 'custom-draft'

/**
 * Create or edit a custom tool: a name and the engine permissions it grants.
 * While editing, the engine checks the tool on its own and says which rules
 * it would trigger.
 */
export function ToolEditor({ tool, onDone }: { tool?: ToolDef; onDone: (savedId?: string) => void }) {
  const catalog = useCatalog()
  const customTools = usePlayground((s) => s.workspace.customTools)
  const saveCustomTool = usePlayground((s) => s.saveCustomTool)
  const [name, setName] = useState(tool?.name ?? '')
  const [capabilities, setCapabilities] = useState<Capability[]>(tool?.capabilities ?? [])
  const [submitted, setSubmitted] = useState(false)
  const id = useId()

  const clean = cleanName(name)
  const taken = clean
    ? catalog.tools.find((t) => t.id !== tool?.id && t.name.toLowerCase() === clean.toLowerCase())
    : undefined
  const error = !clean ? 'Enter a name for the tool.' : taken ? `A tool named ${taken.name} already exists.` : null
  const showError = submitted && error

  // The engine's verdict on this tool alone, as it is being edited.
  const alone = useMemo(() => {
    const draft: ToolDef = { id: tool?.id ?? DRAFT_ID, name: clean ?? 'This tool', capabilities, builtIn: false }
    const draftCatalog = makeCatalog([...customTools.filter((t) => t.id !== draft.id), draft])
    return evaluate([draft.id], draftCatalog).paths
  }, [tool?.id, clean, capabilities, customTools])

  const toggle = (cap: Capability, on: boolean) =>
    setCapabilities((caps) => ALL_CAPABILITIES.filter((c) => (c === cap ? on : caps.includes(c))))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (error || !clean) {
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    const savedId = tool?.id ?? newCustomToolId(clean)
    saveCustomTool({ id: savedId, name: clean, capabilities, builtIn: false })
    onDone(savedId)
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && onDone()}
      aria-labelledby={`${id}-title`}
      className="grid gap-3 rounded-lg border border-border-strong bg-card p-3"
      noValidate
    >
      <h3 id={`${id}-title`} className="font-medium">
        {tool ? `Edit ${tool.name}` : 'New custom tool'}
      </h3>

      <div className="grid gap-1">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">
          Tool name
        </label>
        <input
          id={`${id}-name`}
          autoFocus
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          placeholder="For example, Internal CRM"
          aria-invalid={showError ? true : undefined}
          aria-describedby={showError ? `${id}-error` : undefined}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
        />
        {showError && (
          <p id={`${id}-error`} className="text-sm text-critical">
            {error}
          </p>
        )}
      </div>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Permissions it grants</legend>
        {ALL_CAPABILITIES.map((cap) => (
          <div key={cap} className="flex items-start gap-2">
            <input
              id={`${id}-${cap}`}
              type="checkbox"
              checked={capabilities.includes(cap)}
              onChange={(e) => toggle(cap, e.target.checked)}
              aria-describedby={`${id}-${cap}-desc`}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <div className="grid text-sm">
              <label htmlFor={`${id}-${cap}`}>{CAP_LABELS[cap]}</label>
              <span id={`${id}-${cap}-desc`} className="text-xs text-muted-foreground">
                {CAP_DESCRIPTIONS[cap]}
              </span>
            </div>
          </div>
        ))}
      </fieldset>

      <p aria-live="polite" className="rounded-md bg-muted p-2 text-sm text-muted-foreground">
        {capabilities.length === 0
          ? 'No permissions chosen. This tool will not affect any finding.'
          : alone.length === 0
            ? 'On its own, this tool triggers none of the rules.'
            : `On its own, this tool triggers ${joinNames(alone.map((p) => `${ruleTitle(p.ruleId)} (${SEVERITY_LABEL[p.severity].toLowerCase()})`))}.`}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          Save tool
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
