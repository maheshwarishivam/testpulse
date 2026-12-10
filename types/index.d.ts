export type Run = {
  id: string
  // The runner's name (e2e for Playwright, vitest, go, cargo, ...), or the wrapper's (npm, make, tox) until its output names one.
  kind: string
  log: string | null
  startedAt: number
  endedAt: number | null
  done: number
  total: number
  failed: number
  flaky: number
  skipped: number
  // Final passed count once a summary line was parsed; null means show the raw summary text.
  passed: number | null
  summary: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'testpulse': { runs: Shaped<Run[]> }
  }
}
