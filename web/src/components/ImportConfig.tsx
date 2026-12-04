import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ALL_CAPABILITIES,
  CAP_LABELS,
  evaluate,
  makeCatalog,
  toolCapabilities,
  type Capability,
  type ToolDef,
} from '@/engine/adapter'
import { CAP_DESCRIPTIONS, joinNames, ruleTitle, SEVERITY_LABEL } from '@/engine/copy'
import { MAX_CONFIG_BYTES, parseMcpConfig, type ParsedConfig } from '@/import/mcpConfig'
import { useCatalog, usePlayground } from '@/state/playground'
import { MAX_NAME_LENGTH } from '@/state/workspace'

interface Row {
  key: string
  hint: string | null
  match: string | null
  useMatch: boolean
  capabilities: Capability[]
}

const inputClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm'

function PasteStep({ onRead, onCancel }: { onRead: (config: ParsedConfig) => void; onCancel: () => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const id = useId()

  const read = (contents: string) => {
    const result = parseMcpConfig(contents)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // Drop the pasted text (and any secrets in it) as soon as it has been read.
    setText('')
    onRead(result.config)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) {
      setError('Paste the contents of a config file, or choose the file.')
      return
    }
    read(text)
  }

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_CONFIG_BYTES) {
      setError('This file is larger than 1 MB, which is too big for an MCP config.')
      return
    }
    read(await file.text())
  }

  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      <div className="grid gap-1">
        <label htmlFor={`${id}-text`} className="text-sm font-medium">
          Config file contents
        </label>
        <textarea
          id={`${id}-text`}
          autoFocus
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder={'{\n  "mcpServers": { ... }\n}'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs"
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-file`} className="text-sm font-medium">
          Or choose the file
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept=".json,.jsonc,application/json"
          onChange={chooseFile}
          className="text-sm file:mr-3 file:rounded-md file:border file:border-border-strong file:bg-card file:px-3 file:py-1.5 file:text-sm file:text-foreground"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          Read config
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function ServerRow({ row, onChange }: { row: Row; onChange: (row: Row) => void }) {
  const catalog = useCatalog()
  const id = useId()
  const matchName = row.match ? (catalog.names[row.match] ?? row.match) : null
  const custom = !row.match || !row.useMatch

  return (
    <li className="grid gap-2 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-medium">{row.key}</h3>
        {row.hint && <span className="font-mono text-xs text-muted-foreground">{row.hint}</span>}
      </div>

      {row.match && matchName && (
        <div className="flex items-start gap-2 text-sm">
          <input
            id={`${id}-match`}
            type="checkbox"
            checked={row.useMatch}
            onChange={(e) => onChange({ ...row, useMatch: e.target.checked })}
            aria-describedby={`${id}-match-desc`}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <div className="grid">
            <label htmlFor={`${id}-match`}>Use the built-in {matchName} tool</label>
            <span id={`${id}-match-desc`} className="text-xs text-muted-foreground">
              Suggested because the name matches. It grants{' '}
              {joinNames(toolCapabilities(row.match, catalog).map((c) => CAP_LABELS[c]))}.
            </span>
          </div>
        </div>
      )}

      {custom && (
        <fieldset className="grid gap-1.5">
          <legend className="text-sm">
            {row.match ? 'Permissions for a custom tool' : 'Choose what this server can do'}
            {row.capabilities.length === 0 && (
              <span className="block text-xs text-muted-foreground">
                With no permissions it will not affect any finding. You can edit it later.
              </span>
            )}
          </legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {ALL_CAPABILITIES.map((cap) => (
              <label key={cap} className="inline-flex items-center gap-1.5 text-sm" title={CAP_DESCRIPTIONS[cap]}>
                <input
                  type="checkbox"
                  checked={row.capabilities.includes(cap)}
                  onChange={(e) =>
                    onChange({
                      ...row,
                      capabilities: ALL_CAPABILITIES.filter((c) =>
                        c === cap ? e.target.checked : row.capabilities.includes(c),
                      ),
                    })
                  }
                  className="size-4 accent-primary"
                />
                {CAP_LABELS[cap]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </li>
  )
}

function ReviewStep({
  config,
  onBack,
  onCancel,
}: {
  config: ParsedConfig
  onBack: () => void
  onCancel: () => void
}) {
  const importAgent = usePlayground((s) => s.importAgent)
  const customTools = usePlayground((s) => s.workspace.customTools)
  const [name, setName] = useState('Imported agent')
  const [rows, setRows] = useState<Row[]>(() =>
    config.servers.map((s) => ({ ...s, useMatch: s.match !== null, capabilities: [] })),
  )
  const headingRef = useRef<HTMLHeadingElement>(null)
  const id = useId()

  useEffect(() => headingRef.current?.focus(), [])

  const tools = useMemo(
    () => rows.map((r) => ({ name: r.key, builtIn: r.match && r.useMatch ? r.match : null, capabilities: r.capabilities })),
    [rows],
  )

  // What the engine would find for this agent, before anything is saved.
  const preview = useMemo(() => {
    const drafts: ToolDef[] = tools.flatMap((t, i) =>
      t.builtIn ? [] : [{ id: `draft-${i}`, name: t.name, capabilities: t.capabilities, builtIn: false }],
    )
    const ids = tools.map((t, i) => t.builtIn ?? `draft-${i}`)
    return evaluate(ids, makeCatalog([...customTools, ...drafts])).paths
  }, [tools, customTools])

  const n = config.servers.length
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        importAgent(name, tools)
      }}
    >
      <h2 ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold">
        Review {n} {n === 1 ? 'server' : 'servers'}
      </h2>
      {config.withSecrets > 0 && (
        <p className="text-sm text-muted-foreground">
          Skipped env and headers for {config.withSecrets} {config.withSecrets === 1 ? 'server' : 'servers'}. Their
          values were not read or saved.
        </p>
      )}

      <div className="grid gap-1">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">
          Agent name
        </label>
        <input
          id={`${id}-name`}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          className={`${inputClass} max-w-sm`}
        />
      </div>

      <ul className="divide-y border-y">
        {rows.map((row, i) => (
          <ServerRow key={`${row.key}-${i}`} row={row} onChange={(next) => setRows(rows.map((r, j) => (j === i ? next : r)))} />
        ))}
      </ul>

      <p aria-live="polite" className="rounded-md bg-muted p-2 text-sm">
        {preview.length === 0
          ? 'With these permissions, the rules find nothing.'
          : `With these permissions, this agent would have ${preview.length} ${preview.length === 1 ? 'finding' : 'findings'}: ${joinNames(preview.map((p) => `${ruleTitle(p.ruleId)} (${SEVERITY_LABEL[p.severity].toLowerCase()})`))}.`}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!name.trim()}>
          Create agent
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/** Turn an MCP client config into an agent, after the user reviews every server. */
export function ImportConfig({ onDone }: { onDone: () => void }) {
  const [config, setConfig] = useState<ParsedConfig | null>(null)

  return (
    <section aria-label="Import an MCP config" className="grid gap-3 rounded-xl border bg-card p-4">
      {!config && (
        <>
          <h2 className="font-display text-lg font-semibold">Import an MCP config</h2>
          <p className="flex max-w-3xl gap-2 text-sm text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-clear" />
            <span>
              Paste a claude_desktop_config.json, .mcp.json or VS Code mcp.json, or choose the file. It is read in this
              browser and never uploaded. Aegis keeps only the server names. It ignores values under env and headers,
              where API keys live, and command arguments that could hold passwords or paths.
            </span>
          </p>
          <PasteStep onRead={setConfig} onCancel={onDone} />
        </>
      )}
      {config && <ReviewStep config={config} onBack={() => setConfig(null)} onCancel={onDone} />}
    </section>
  )
}
