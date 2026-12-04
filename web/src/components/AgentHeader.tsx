import { useId, useRef, useState, type FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePlayground, type Agent } from '@/state/playground'
import { MAX_NAME_LENGTH } from '@/state/workspace'
import { AgentActions } from './AgentActions'
import { ScenarioPicker } from './ScenarioPicker'

export function AgentHeader({ agent }: { agent: Agent }) {
  const renameAgent = usePlayground((s) => s.renameAgent)
  const deleteAgent = usePlayground((s) => s.deleteAgent)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(agent.name)
  const renameButton = useRef<HTMLButtonElement>(null)
  const id = useId()

  const stopEditing = () => {
    setEditing(false)
    requestAnimationFrame(() => renameButton.current?.focus())
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    renameAgent(agent.id, name)
    stopEditing()
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="grid gap-2">
        {editing ? (
          <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} className="sr-only">
              Agent name
            </label>
            <input
              id={id}
              autoFocus
              value={name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && stopEditing()}
              className="h-10 w-80 max-w-full rounded-md border border-input bg-background px-3 font-display text-xl font-semibold"
            />
            <Button type="submit" size="sm" disabled={!name.trim()}>
              Save name
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={stopEditing}>
              Cancel
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight">{agent.name}</h1>
            <Button
              ref={renameButton}
              variant="ghost"
              size="icon-sm"
              aria-label={`Rename ${agent.name}`}
              onClick={() => {
                setName(agent.name)
                setEditing(true)
              }}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${agent.name}`}
              onClick={() => deleteAgent(agent.id)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        )}
        <AgentActions agent={agent} />
      </div>
      <ScenarioPicker />
    </div>
  )
}
