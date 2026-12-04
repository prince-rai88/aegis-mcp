import { useState } from 'react'
import { FileDown, Link } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { joinNames } from '@/engine/copy'
import { downloadJson, fileSlug } from '@/lib/download'
import { buildReport } from '@/share/report'
import { shareHash } from '@/share/link'
import { useEvaluation, type Agent } from '@/state/playground'

/** Share the open agent as a link, or download its report. */
export function AgentActions({ agent }: { agent: Agent }) {
  const evaluation = useEvaluation()
  const [status, setStatus] = useState<string | null>(null)
  const [manualLink, setManualLink] = useState<string | null>(null)

  const copyLink = async () => {
    const { hash, leftOut } = shareHash(evaluation.tools, evaluation.revoked, evaluation.catalog)
    const url = `${window.location.origin}${window.location.pathname}${hash}`
    const note =
      leftOut.length > 0
        ? ` Custom tools (${joinNames(leftOut)}) are not in links; export the workspace to share them.`
        : ''
    try {
      await navigator.clipboard.writeText(url)
      setManualLink(null)
      setStatus(`Link copied.${note}`)
    } catch {
      setManualLink(url)
      setStatus(`Copy the link below.${note}`)
    }
  }

  const exportReport = () => {
    downloadJson(buildReport(evaluation, agent.name), `aegis-report-${fileSlug(agent.name)}.json`)
    setManualLink(null)
    setStatus('Report downloaded.')
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={copyLink} disabled={evaluation.tools.length === 0}>
          <Link aria-hidden="true" />
          Copy share link
        </Button>
        <Button size="sm" variant="outline" onClick={exportReport}>
          <FileDown aria-hidden="true" />
          Export report
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {status}
      </p>
      {manualLink && (
        <input
          readOnly
          aria-label="Share link"
          value={manualLink}
          onFocus={(e) => e.currentTarget.select()}
          className="h-8 w-full max-w-md rounded-md border border-input bg-background px-2 font-mono text-xs"
        />
      )}
    </div>
  )
}
