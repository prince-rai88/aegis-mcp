import { TOUR_DONE_KEY } from './playground'

/** Should the tour start by itself? Only on a first visit, and never under test. */
export function shouldAutoStartTour(): boolean {
  if (import.meta.env.MODE === 'test') return false
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === null
  } catch {
    return false
  }
}
