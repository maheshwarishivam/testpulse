import { colour, finished, parse, running } from '../hooks/register'
import type { Run } from '../types'

export const base: Run = { id: 'x', kind: '', log: null, startedAt: 0, endedAt: null, done: 0, total: 0, failed: 0, flaky: 0, skipped: 0, passed: null, summary: null }

// The moving block a run with no total shows at second 0.
export const SPIN = '███░░░░░░░░░'

// A finished run's row and colour, `jest ✓26/26 [green]`, or RUNNING while the output has no closing summary.
export const done = (kind: string, text: string, opts: { ended?: boolean; quiet?: boolean } = {}) => {
  const r = parse({ ...base, kind }, text, !!opts.ended, !!opts.quiet)
  return r.summary === null ? 'RUNNING' : `${finished(r, false)} [${colour(r)}]`
}

// A running run's row, with its marks' colour when it has marks.
export const live = (kind: string, text: string) => {
  const r = parse({ ...base, kind }, text)
  if (r.summary !== null) return `FINISHED ${finished(r, false)}`
  const l = running(r, 0)
  return `${l.text}${l.marks ? ` ${l.marks} [${colour(r)}]` : ''}`
}
