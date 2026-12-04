import { ShieldHalf } from 'lucide-react'
import { listRules, listTools } from '@/engine/adapter'

// Phase 1 shell: layout frame and tokens only. Features arrive in later phases.
export default function App() {
  const toolCount = listTools().length
  const ruleCount = listRules().length

  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-6 py-4">
          <ShieldHalf aria-hidden="true" className="size-6 text-primary" />
          <span className="font-display text-lg font-semibold tracking-tight">Aegis</span>
          <span className="text-sm text-muted-foreground">Agent permission playground</span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-16">
        <section aria-labelledby="empty-title" className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center">
          <h1 id="empty-title" className="font-display text-2xl font-semibold tracking-tight">
            Connect tools to a sample agent
          </h1>
          <p className="mt-3 text-muted-foreground">
            Aegis checks the combined permissions of an agent's tools for toxic combinations, such as reading private
            data and sending it outside the company. Scenarios arrive in the next build.
          </p>
          <p className="mt-6 font-mono text-xs text-muted-foreground">
            Engine loaded: {toolCount} tools, {ruleCount} rules
          </p>
        </section>
      </main>
    </div>
  )
}
