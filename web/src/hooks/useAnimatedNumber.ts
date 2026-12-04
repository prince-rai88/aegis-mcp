import { useEffect, useRef, useState } from 'react'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Tween a number towards `value`. Jumps straight there under reduced motion. */
export function useAnimatedNumber(value: number, durationMs = 450): number {
  const [display, setDisplay] = useState(value)
  const displayRef = useRef(value)

  useEffect(() => {
    const from = displayRef.current
    if (from === value) return

    const jump = () => {
      displayRef.current = value
      setDisplay(value)
    }
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      jump()
      return
    }

    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) ** 3
      displayRef.current = from + (value - from) * eased
      setDisplay(displayRef.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, durationMs])

  return display
}
