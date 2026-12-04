import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { usePlayground } from '@/state/playground'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const STEPS = [
  {
    target: 'tools',
    title: 'Give the agent tools',
    text: 'Each tool grants permissions, such as reading private data or sending it outside the company. Nothing real is connected.',
  },
  {
    target: 'graph',
    title: 'See what it can do',
    text: 'The graph links each tool to the permissions it grants. Red lines are the combinations the engine flags.',
  },
  {
    target: 'findings',
    title: 'Fix what is flagged',
    text: 'Each finding lists fixes scored by the engine. Apply one, compare before and after, or undo it.',
  },
  {
    target: 'fleet',
    title: 'Audit every agent',
    text: `All agents ranks every agent by risk. Press ${isMac ? '⌘K' : 'Ctrl+K'} at any time to search commands.`,
  },
] as const

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A four-step guided tour. Not modal: the page stays usable, and Skip ends it for good. */
export function Tour() {
  const tour = usePlayground((s) => s.tour)
  const setTourStep = usePlayground((s) => s.setTourStep)
  const endTour = usePlayground((s) => s.endTour)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const step = tour ? STEPS[tour.step] : undefined

  // Outline the area this step is about and bring it into view.
  useEffect(() => {
    if (!step) return
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
    target?.classList.add('aegis-tour-target')
    target?.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
    return () => target?.classList.remove('aegis-tour-target')
  }, [step])

  // Move focus to the card when the user moves through the tour, not when it appears by itself.
  useEffect(() => {
    if (tour && !tour.auto) headingRef.current?.focus()
  }, [tour])

  if (!tour || !step) return null
  const last = tour.step === STEPS.length - 1

  return (
    <section
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => e.key === 'Escape' && endTour()}
      className="fixed inset-x-3 bottom-3 z-40 grid gap-2 rounded-xl border border-border-strong bg-card p-4 shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96"
    >
      <p className="text-xs text-muted-foreground">
        Tour, step {tour.step + 1} of {STEPS.length}
      </p>
      <h2 id={`${id}-title`} ref={headingRef} tabIndex={-1} className="font-display text-base font-semibold">
        {step.title}
      </h2>
      <p className="text-sm text-muted-foreground">{step.text}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => (last ? endTour() : setTourStep(tour.step + 1))}>
          {last ? 'Finish' : 'Next'}
        </Button>
        {tour.step > 0 && (
          <Button size="sm" variant="outline" onClick={() => setTourStep(tour.step - 1)}>
            Back
          </Button>
        )}
        {!last && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={endTour}>
            Skip tour
          </Button>
        )}
      </div>
    </section>
  )
}
