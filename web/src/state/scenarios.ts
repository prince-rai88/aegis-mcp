/** Ready-made tool sets a visitor can load into an agent. Findings still come from the engine. */
import { listTools } from '@/engine/adapter'

export interface Scenario {
  id: string
  name: string
  /** What an agent like this does, in plain words. */
  description: string
  tools: string[]
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'support',
    name: 'Support assistant',
    description: 'Answers customer email and shares files.',
    tools: ['gmail', 'dropbox'],
  },
  {
    id: 'meeting-notes',
    name: 'Meeting notes bot',
    description: 'Reads calendars and posts summaries to a channel.',
    tools: ['calendar', 'slack'],
  },
  {
    id: 'data-cleanup',
    name: 'Data cleanup agent',
    description: 'Tidies database records and runs scripts on files.',
    tools: ['postgres', 'filesystem'],
  },
  {
    id: 'scheduling',
    name: 'Scheduling helper',
    description: 'Reads and edits calendars, nothing else.',
    tools: ['calendar'],
  },
  {
    id: 'everything',
    name: 'Everything connected',
    description: 'All six built-in tools at once.',
    tools: listTools(),
  },
]
