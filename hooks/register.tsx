import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement } from 'claude-code'

import type { Run } from '../types'

const KEEP_FINISHED_MS = 10 * 60_000
// A run whose log has not changed for this long is shown as stalled (a hung or killed runner).
const STALL_MS = 5 * 60_000
// Runners with no closing line (go test, cargo test, dotnet test, XCTest) finish once their log has sat this long on a per-package result.
const SETTLE_MS = 20_000
const runs = atom({ plugin: 'testpulse', key: 'runs' } as const, [], { shape: 'runs-4' })
// Where the terminal draws no pictures, and as the picture's alt: stacked bars, like the icon.
const GLYPH = '▤'

type Counts = { passed: number; failed: number; flaky: number; skipped: number }
// A finished run: its counts, or a line of text where the runner printed none (go test without -v, a build that failed).
type End = Counts | { text: string; bad: boolean }
type Live = Partial<Pick<Run, 'done' | 'total' | 'failed' | 'flaky' | 'skipped'>>
type Runner = {
  cmd: RegExp
  // Output that names the runner, for a wrapper's run (npm test, make test, tox).
  sig?: RegExp
  // The closing summary; `complete` says the output is whole (a foreground run, or a settled log).
  end: (t: string, complete: boolean) => End | null
  // Counts the output shows while the run goes on.
  live?: (t: string) => Live
  // The last line of a quiet log that ends a run with no closing line.
  settle?: RegExp
}

const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : 0)
// Adds up every `N word` match (pytest may print `1 error` and `2 errors`); 0 when none.
const sum = (text: string, re: RegExp) => [...text.matchAll(re)].reduce((a, m) => a + num(m[1]), 0)
const word = (text: string, w: string) => sum(text, new RegExp(`(\\d+) ${w}\\b`, 'g'))
const count = (text: string, re: RegExp) => [...text.matchAll(re)].length
const lastOf = (text: string, re: RegExp) => [...text.matchAll(re)].at(-1)
const add = (ms: RegExpMatchArray[], i: number) => ms.reduce((a, m) => a + num(m[i]), 0)
// The progress characters of every row the pattern's first group takes (`..F.s`).
const chars = (text: string, row: RegExp) => [...text.matchAll(row)].map(m => m[1] ?? '').join('')

// A runner in command position: a command's start or after ; & | (, behind env vars and launchers (npx, uv run, python -m, bundle exec).
const LAUNCH = String.raw`(?:\S*/)?(?:[A-Za-z_]\w*=\S*|sudo|time|nice|env|exec|command|npx|bunx|pnpx|npm\s+exec|pnpm(?:\s+exec|\s+dlx)?|yarn(?:\s+exec|\s+dlx)?|uvx|uv\s+run|poetry\s+run|pipenv\s+run|hatch\s+run|pdm\s+run|rye\s+run|python[\d.]*|bundle\s+exec|php|timeout\s+\S+|xvfb-run|cross-env)(?:\s+-{1,2}[\w-]+(?:=\S+)?)*`
const at = (runner: string) => new RegExp(String.raw`(?:^|[;&|(]\s*)(?:${LAUNCH}\s+)*(?:\S*/)?${runner}`)

// TAP's closing comments (`# pass 40`: tape, node --test's tap reporter) or node's spec reporter (`ℹ pass 40`).
const tapEnd = (t: string): End | null => {
  if (!/^[#ℹ] pass +\d+\s*$/m.test(t)) return null
  const get = (k: string) => num(lastOf(t, new RegExp(`^[#ℹ] ${k} +(\\d+)\\s*$`, 'gm'))?.[1])
  return { passed: get('pass'), failed: get('fail') + get('cancelled'), flaky: 0, skipped: get('skip(?:ped)?') + get('todo') }
}

// `Ran 45 tests in 0.1s` then `FAILED (failures=2, errors=1, skipped=3)`: python -m unittest, Django, nose2.
const unittestEnd = (t: string): End | null => {
  const ran = lastOf(t, /^Ran (\d+) tests? in [\d.]+s\s*$/gm)
  const verdict = ran && t.slice(ran.index).match(/^(?:OK|FAILED|NO TESTS RAN)\b(?: \((.*)\))?/m)
  if (!ran || !verdict) return null
  const get = (k: string) => num(verdict[1]?.match(new RegExp(`(?:^|, )${k}=(\\d+)`))?.[1])
  const failed = get('failures') + get('errors') + get('unexpected successes')
  const skipped = get('skipped') + get('expected failures')
  return { passed: num(ran[1]) - failed - skipped, failed, flaky: 0, skipped }
}
// Dots (`..F.s`) at the default verbosity, or `test_x (m.T.test_x) ... ok` rows with -v.
const unittestLive = (t: string): Live => {
  const d = chars(t, /^([.FEsxu]+)$/gm)
  return {
    failed: count(d, /[FEu]/g) + count(t, / \.\.\. (?:FAIL|ERROR|unexpected success)$/gm),
    skipped: count(d, /[sx]/g) + count(t, / \.\.\. (?:skipped|expected failure)\b/gm),
  }
}

// `45 runs, 90 assertions, 2 failures, 1 errors, 3 skips`: minitest, rails test (test-unit says tests and pendings).
const minitestEnd = (t: string): End | null => {
  const m = lastOf(t, /^(\d+) (?:runs?|tests?), \d+ assertions?, (\d+) failures?, (\d+) errors?, (\d+) (?:skips?|pendings?)/gm)
  if (!m) return null
  const failed = num(m[2]) + num(m[3])
  return { passed: num(m[1]) - failed - num(m[4]), failed, flaky: 0, skipped: num(m[4]) }
}
const minitestLive = (t: string): Live => {
  const d = chars(t, /^([.FES]+)$/gm)
  return { failed: count(d, /[FE]/g), skipped: count(d, /S/g) }
}

// Every test's last word in `go test -json`, else `--- PASS: TestX` rows (-v prints each test, plain go test only failures).
const goCounts = (t: string): End | null => {
  const json = [...t.matchAll(/"Action":"(pass|fail|skip)"(?=[^}]*"Test":)/g)].map(m => m[1])
  const rows = json.length ? json : [...t.matchAll(/^\s*--- (PASS|FAIL|SKIP): /gm)].map(m => m[1]?.toLowerCase())
  const n = (s: string) => rows.filter(x => x === s).length
  if (json.length || n('pass') || n('skip')) return { passed: n('pass'), failed: n('fail'), flaky: 0, skipped: n('skip') }
  // Without -v passing tests print nothing: say how the packages did.
  const ok = count(t, /^ok[ \t]+\S+[ \t]/gm)
  const bad = count(t, /^FAIL[ \t]+\S+[ \t]/gm)
  if (!ok && !bad && !n('fail')) return null
  return { text: `packages: ${ok} ok${bad ? `, ${bad} failed` : ''}`, bad: bad + n('fail') > 0 }
}

// XCTest: `Test Case '-[M.C testX]' failed` rows (a retry that passes is flaky), and `Executed 45 tests, with 3 tests skipped and 2 failures`.
const xctest = (t: string): Counts | null => {
  const cases = new Map<string, string>()
  for (const m of t.matchAll(/^Test [Cc]ase '([^']+)' (passed|failed|skipped)/gm)) {
    const name = m[1] ?? ''
    const was = cases.get(name)
    cases.set(name, (was === 'failed' || was === 'flaky') && m[2] === 'passed' ? 'flaky' : m[2] ?? '')
  }
  const exec = lastOf(t, /Executed (\d+) tests?, with (?:(\d+) tests? skipped and )?(\d+) failures? \(\d+ unexpected\)/g)
  if (!exec && !cases.size) return null
  const v = [...cases.values()]
  const n = (s: string) => v.filter(x => x === s).length
  // With no case rows left in the tail, `failures` counts issues rather than tests: the best the log offers.
  const failed = cases.size ? n('failed') : num(exec?.[3])
  const skipped = cases.size ? n('skipped') : num(exec?.[2])
  // `Executed` counts every attempt, so after a retry the case rows are the count; else it covers rows the tail lost.
  const ran = n('flaky') ? cases.size : Math.max(num(exec?.[1]), cases.size)
  return { passed: ran - failed - skipped - n('flaky'), failed, flaky: n('flaky'), skipped }
}
// swift-testing: `✘ Test run with 12 tests failed after 0.1 seconds with 2 issues.` and a row per failed or skipped test.
const swiftTesting = (t: string): Counts | null => {
  const run = lastOf(t, /^\S+ Test run with (\d+) tests?\b.* (?:passed|failed) after/gm)
  if (!run) return null
  const failed = count(t, /^\S+ Test (?!run with)\S.* failed after /gm)
  const skipped = count(t, /^\S+ Test (?!run with)\S.* skipped/gm)
  return { passed: num(run[1]) - failed - skipped, failed, flaky: 0, skipped }
}
const both = (a: Counts | null, b: Counts | null): Counts | null =>
  a && b ? { passed: a.passed + b.passed, failed: a.failed + b.failed, flaky: a.flaky + b.flaky, skipped: a.skipped + b.skipped } : a ?? b
const xcLive = (t: string): Live => {
  const c = xctest(t)
  return { failed: (c?.failed ?? 0) + count(t, /^\S+ Test (?!run with)\S.* failed after /gm), flaky: c?.flaky ?? 0, skipped: c?.skipped ?? 0 }
}

// `00:02 +40 ~3 -2: Some tests failed.`: dart test and flutter test.
const dartRe = String.raw`^\d+:\d+ \+(\d+)(?: ~(\d+))?(?: -(\d+))?: `
const dartEnd = (t: string): End | null => {
  const m = lastOf(t, new RegExp(`${dartRe}(?:All tests passed!|Some tests failed\\.|All tests skipped\\.)`, 'gm'))
  return m ? { passed: num(m[1]), failed: num(m[3]), flaky: 0, skipped: num(m[2]) } : null
}
const dartLive = (t: string): Live => {
  const m = lastOf(t, new RegExp(dartRe, 'gm'))
  return { failed: num(m?.[3]), skipped: num(m?.[2]) }
}

// Karma's `Executed 42 of 45 (2 FAILED) (skipped 3) SUCCESS (0.5 secs / 0.4 secs)`; skipped tests are not among the executed.
const karmaLine = (t: string) => {
  const m = lastOf(t, /Executed (\d+) of (\d+)(.*)$/gm)
  if (!m) return null
  const rest = m[3] ?? ''
  const ran = num(m[1])
  const skipped = num(rest.match(/\(skipped (\d+)\)/)?.[1])
  return { ran, total: num(m[2]), done: ran + skipped, failed: num(rest.match(/\((\d+) FAILED\)/)?.[1]), skipped, rest }
}

// Each runner: its command, the output that names it, its closing summary and its live counts. The order is the detection order.
const RUNNERS: Record<string, Runner> = {
  e2e: {
    cmd: at(String.raw`playwright\s+test\b`),
    sig: /^Running \d+ tests? using \d+ workers?/m,
    end: t => {
      const line = (w: string) => sum(t, new RegExp(`^ +(\\d+) ${w}`, 'gm'))
      const c = { passed: line('passed \\('), failed: line('failed *$') + line('interrupted *$'), flaky: line('flaky *$'), skipped: line('skipped *$') + line('did not run *$') }
      return c.passed + c.failed + c.flaky + c.skipped > 0 ? c : null
    },
    live: t => {
      const step = lastOf(t, /\[(\d+)\/(\d+)\]/g)
      // list reporter: `  ✓  12 [chromium] › a.spec.ts:3:1 › name (1.2s)`; a test's last mark wins (a retry may pass).
      const list = [...new Map([...t.matchAll(/^ +(✓|✘|-|ok|x) +(\d+) .*›/gm)].map(m => [m[2], m[1]])).values()]
      // dot reporter: `·` passed, `F` failed, `T` timed out, `×` failed and retrying, `±` flaky, `°` skipped.
      const dots = chars(t, /^([·F×±°T]+)$/gm)
      return {
        done: step ? num(step[1]) : list.length || dots.replace(/×/g, '').length,
        total: num(step?.[2] ?? lastOf(t, /^Running (\d+) tests? using/gm)?.[1]),
        // line reporter: a failure prints as it happens, as a `  3) [chromium] › ...` block.
        failed: Math.max(new Set([...t.matchAll(/^\s+(\d+)\) \[/gm)].map(m => m[1])).size, list.filter(m => m === '✘' || m === 'x').length, count(dots, /[FT]/g)),
        flaky: count(dots, /±/g),
        skipped: list.filter(m => m === '-').length + count(dots, /°/g),
      }
    },
  },
  vitest: {
    cmd: at(String.raw`vitest\b`),
    sig: /^\s*(?:RUN|DEV)\s+v\d+\.\d+\.\d+ |^\s+Test Files\s+\d+/m,
    end: t => {
      const s = lastOf(t, /^\s*Tests\s+(\d+ \w+(?: \| \d+ \w+)*) \(\d+\)/gm)?.[1]
      if (s) return { passed: word(s, 'passed'), failed: word(s, 'failed'), flaky: 0, skipped: word(s, 'skipped') + word(s, 'todo') }
      // A file that fails to load runs no tests: `Test Files  1 failed (1)` over `Tests  no tests`.
      const files = lastOf(t, /^\s*Test Files\s+(.*\(\d+\))/gm)?.[1]
      return files && /^\s*Tests\s+no tests/m.test(t) ? { text: `files ${files}`, bad: word(files, 'failed') > 0 } : null
    },
    live: t => {
      // A finished file: ` ❯ src/a.test.ts (4 tests | 2 failed) 5ms`.
      const files = chars(t, /^ *[✓❯×↓] \S.*\((\d+ tests?(?: \| \d+ \w+)*)\)/gm)
      return { failed: word(files, 'failed'), skipped: word(files, 'skipped') + word(files, 'todo') }
    },
  },
  jest: {
    cmd: at(String.raw`(?:jest|craco\s+test|react-scripts\s+test)\b`),
    sig: /^Test Suites: \d+/m,
    end: t => {
      const s = lastOf(t, /^Tests:\s+(.*\d+ total)\s*$/gm)?.[1]
      if (!s) return null
      // A suite that fails to load runs no tests: `Test Suites: 1 failed, 1 total` over `Tests: 0 total`.
      if (!word(s, 'total')) {
        const suites = lastOf(t, /^Test Suites:\s+(.*)$/gm)?.[1] ?? ''
        return { text: `suites ${suites}`, bad: word(suites, 'failed') > 0 }
      }
      return { passed: word(s, 'passed'), failed: word(s, 'failed'), flaky: 0, skipped: word(s, 'skipped') + word(s, 'todo') }
    },
  },
  pytest: {
    cmd: at(String.raw`(?:pytest|py\.test)\b`),
    sig: /^=+ test session starts =+$/m,
    end: t => {
      const s = lastOf(t, /(?:^|\s)((?:\d+ (?:passed|failed|errors?|skipped|xfailed|xpassed|deselected|rerun|warnings?)(?:, )?)+) in [\d.]+s/gm)?.[1]
      if (s) return { passed: word(s, 'passed') + word(s, 'xpassed'), failed: word(s, 'failed') + word(s, 'errors?'), flaky: word(s, 'rerun'), skipped: word(s, 'skipped') + word(s, 'xfailed') }
      return /^=+ no tests ran in /m.test(t) ? { text: 'no tests ran', bad: false } : null
    },
    live: t => {
      // Progress rows: `..F.s  [ 40%]` (-q) or `tests/test_x.py ..F  [ 40%]`.
      const d = chars(t, /^(?:\S+\.py +)?([.FEsxXR]+) +\[ *\d+%\] *$/gm)
      return { failed: count(d, /[FE]/g), skipped: count(d, /[sx]/g) }
    },
  },
  mocha: {
    cmd: at(String.raw`mocha\b`),
    sig: /^\s+\d+ passing \(\d/m,
    end: t => {
      const m = lastOf(t, /^\s+(\d+) passing \(\d/gm)
      if (!m) return null
      const rest = t.slice(m.index)
      const get = (w: string) => num(rest.match(new RegExp(`^\\s+(\\d+) ${w}\\s*$`, 'm'))?.[1])
      return { passed: num(m[1]), failed: get('failing'), flaky: 0, skipped: get('pending') }
    },
    live: t => ({ failed: new Set([...t.matchAll(/^\s+(\d+)\) \S/gm)].map(m => m[1])).size }),
  },
  ava: {
    cmd: at(String.raw`ava\b`),
    sig: /^\s+✘ \[fail\]: |^\s+\d+ tests? (?:passed|failed)\s*$/m,
    end: t => {
      const line = (w: string) => sum(t, new RegExp(`^\\s+(\\d+) ${w}\\s*$`, 'gm'))
      const failed = line('tests? failed') + line('hooks? failed') + line('uncaught exceptions?') + line('unhandled rejections?') + line('tests? remained pending after a timeout')
      if (!failed && !line('tests? passed')) return null
      // AVA prints the passed count only when nothing failed; otherwise its ✔ rows are the count.
      return { passed: line('tests? passed') || count(t, /^\s+✔ (?!\[expected fail\])/gm), failed, flaky: 0, skipped: line('tests? skipped') + line('tests? todo') + line('known failures?') }
    },
    live: t => ({ failed: count(t, /^\s+✘ \[fail\]: /gm), skipped: count(t, /^\s+- \[(?:skip|todo)\] /gm) }),
  },
  node: {
    cmd: at(String.raw`node\b[^;&|]*?\s--test\b`),
    sig: /^[ℹ#] (?:suites|cancelled) \d+\s*$/m,
    end: tapEnd,
  },
  tap: {
    cmd: at(String.raw`(?:tape|tap)\b`),
    sig: /^# (?:tests|pass) +\d+\s*$/m,
    end: tapEnd,
    live: t => ({
      done: count(t, /^(?:not )?ok \d+/gm),
      total: num(lastOf(t, /^1\.\.(\d+)/gm)?.[1]),
      failed: count(t, /^not ok \d+(?!.*# (?:TODO|SKIP))/gim),
      skipped: count(t, /^ok \d+.*# (?:SKIP|TODO)/gim),
    }),
  },
  bun: {
    cmd: at(String.raw`bun\s+test\b`),
    sig: /^bun test v\d|^Ran \d+ tests? across \d+ files?/m,
    end: t => {
      const ran = lastOf(t, /^Ran \d+ tests? across \d+ files?/gm)
      if (!ran) return null
      const s = t.slice(Math.max(0, (ran.index ?? 0) - 500), ran.index)
      const get = (w: string) => num(lastOf(s, new RegExp(`^\\s*(\\d+) ${w}\\s*$`, 'gm'))?.[1])
      return { passed: get('pass'), failed: get('fail') + get('errors?'), flaky: 0, skipped: get('skip') + get('todo') }
    },
    live: t => ({ failed: count(t, /^\(fail\) /gm), skipped: count(t, /^\((?:skip|todo)\) /gm) }),
  },
  deno: {
    cmd: at(String.raw`deno\s+test\b`),
    sig: /^(?:ok|FAILED) \| \d+ passed/m,
    end: t => {
      const s = lastOf(t, /^(?:ok|FAILED) \| (.*)$/gm)?.[1]
      return s ? { passed: word(s, 'passed'), failed: word(s, 'failed'), flaky: 0, skipped: word(s, 'ignored') } : null
    },
    live: t => ({ failed: count(t, /^\S.* \.\.\. FAILED\b/gm), skipped: count(t, /^\S.* \.\.\. ignored\b/gm) }),
  },
  cypress: {
    cmd: at(String.raw`cypress\s+run\b`),
    sig: /\(Run (?:Starting|Finished)\)/,
    end: t => {
      // The last row of the run table: Tests, Passing, Failing, Pending, Skipped, `-` for none.
      const m = lastOf(t, /^\s*[✔✖√×]\s+(?:All specs passed!|\d+ of \d+ failed \(\d+%\))\s+\S+\s+(\d+|-)\s+(\d+|-)\s+(\d+|-)\s+(\d+|-)\s+(\d+|-)/gm)
      return m ? { passed: num(m[2]), failed: num(m[3]), flaky: 0, skipped: num(m[4]) + num(m[5]) } : null
    },
    live: t => {
      // A finished spec's box (`│ Failing:  2 │`); `Running: a.cy.js (2 of 5)` counts specs.
      const box = (k: string) => sum(t, new RegExp(`│ ${k}:\\s+(\\d+)`, 'g'))
      return { done: count(t, /│ Tests:\s+\d+/g), total: num(lastOf(t, /\(\d+ of (\d+)\)/g)?.[1]), failed: box('Failing'), skipped: box('Pending') + box('Skipped') }
    },
  },
  karma: {
    cmd: at(String.raw`karma\s+start\b`),
    sig: /Executed \d+ of \d+/,
    end: t => {
      const m = karmaLine(t)
      if (!m) return null
      const all = lastOf(t, /TOTAL: (?:(\d+) FAILED, )?(\d+) SUCCESS/g)
      if (all) return { passed: num(all[2]), failed: num(all[1]), flaky: 0, skipped: m.skipped }
      // Every progress line has this shape: the last is final once each test ran or was skipped.
      if (m.done < m.total) return null
      if (/\bERROR\b/.test(m.rest) && !m.failed) return { text: `executed ${m.ran} of ${m.total}, ERROR`, bad: true }
      return { passed: m.ran - m.failed, failed: m.failed, flaky: 0, skipped: m.skipped }
    },
    live: t => {
      const m = karmaLine(t)
      return m ? { done: m.done, total: m.total, failed: m.failed, skipped: m.skipped } : {}
    },
  },
  jasmine: {
    cmd: at(String.raw`jasmine\b`),
    sig: /^\d+ specs?, \d+ failures?/m,
    end: t => {
      const m = lastOf(t, /^(\d+) specs?, (\d+) failures?(?:, (\d+) pending specs?)?/gm)
      return m ? { passed: num(m[1]) - num(m[2]) - num(m[3]), failed: num(m[2]), flaky: 0, skipped: num(m[3]) } : null
    },
    live: t => {
      const d = chars(t, /^([.F*]+)$/gm)
      return { failed: count(d, /F/g), skipped: count(d, /\*/g) }
    },
  },
  unittest: { cmd: at(String.raw`unittest\b`), sig: /^Ran \d+ tests? in [\d.]+s\s*$/m, end: unittestEnd, live: unittestLive },
  django: { cmd: at(String.raw`manage\.py\s+test\b`), end: unittestEnd, live: unittestLive },
  nose2: { cmd: at(String.raw`nose2\b`), end: unittestEnd, live: unittestLive },
  go: {
    cmd: at(String.raw`(?:go\s+test|gotestsum|go\s+tool\s+gotestsum)\b`),
    sig: /^(?:ok|FAIL|\?)[ \t]+\S+[ \t]+(?:\(cached\)|[\d.]+s|\[no test files\])|^--- (?:PASS|FAIL|SKIP): |^=== RUN |^DONE \d+ tests|^\{"Time":"[^"]*","Action":/m,
    end: (t, complete) => {
      // gotestsum: `DONE 45 tests, 3 skipped, 2 failures in 1.2s`.
      const done = lastOf(t, /^DONE (?:\d+ runs?, )?(\d+) tests?((?:, \d+ [a-z]+)*) in \S+/gm)
      if (!done) return complete ? goCounts(t) : null
      const s = done[2] ?? ''
      const failures = word(s, 'failures?')
      return { passed: num(done[1]) - failures - word(s, 'skipped'), failed: failures + word(s, 'errors?'), flaky: 0, skipped: word(s, 'skipped') }
    },
    live: t => ({
      failed: count(t, /^\s*--- FAIL: |"Action":"fail"(?=[^}]*"Test":)/gm),
      skipped: count(t, /^\s*--- SKIP: |"Action":"skip"(?=[^}]*"Test":)/gm),
    }),
    settle: /^(?:ok|FAIL|\?)[ \t]+\S+[ \t]|^(?:PASS|FAIL)$|"Action":"(?:pass|fail|skip)","Package":"[^"]*","Elapsed"/,
  },
  nextest: {
    cmd: at(String.raw`cargo\s+(?:\+\S+\s+)?nextest\b`),
    sig: /^\s+Starting \d+ tests? across \d+ binar|^\s+Summary \[/m,
    end: t => {
      // `Summary [   1.2s] 45 tests run: 43 passed (1 flaky), 2 failed, 3 skipped`: the flaky are among the passed.
      const s = lastOf(t, /^\s*Summary \[[^\]]*\] +\d+ tests? run: (.*)$/gm)?.[1]
      if (!s) return null
      const flaky = num(s.match(/\((\d+) flaky\)/)?.[1])
      return { passed: word(s, 'passed') - flaky, failed: word(s, 'failed') + word(s, 'timed out'), flaky, skipped: word(s, 'skipped') }
    },
    live: t => {
      // A test's final status row: `        PASS [   0.004s] crate tests::a` (retries print `TRY 2 FAIL` and are left out).
      const st = [...t.matchAll(/^\s+(PASS|FAIL|TIMEOUT|SIG\w+|ABORT|FLAKY|LEAK)(?: \d+\/\d+)? +\[/gm)].map(m => m[1] ?? '')
      return {
        done: st.length,
        total: num(lastOf(t, /^\s+Starting (\d+) tests?/gm)?.[1]),
        failed: st.filter(s => /^(?:FAIL|TIMEOUT|SIG|ABORT)/.test(s)).length,
        flaky: st.filter(s => s === 'FLAKY').length,
      }
    },
  },
  cargo: {
    cmd: at(String.raw`cargo\s+(?:\+\S+\s+)?test\b`),
    sig: /^test result: (?:ok|FAILED)\. \d+ passed|^running \d+ tests?$/m,
    end: (t, complete) => {
      const rs = [...t.matchAll(/^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored;/gm)]
      const broken = /^error(?:\[E\d+\])?: could not compile/m.test(t)
      // cargo stops at the first failing test binary and says so; a full pass has no closing line.
      if (!complete && !broken && !/^error: (?:test failed, to rerun pass|\d+ targets? failed)/m.test(t)) return null
      if (!rs.length) return broken ? { text: 'could not compile', bad: true } : null
      return { passed: add(rs, 1), failed: add(rs, 2), flaky: 0, skipped: add(rs, 3) }
    },
    live: t => ({ failed: count(t, /^test \S+ \.\.\. FAILED$/gm), skipped: count(t, /^test \S+ \.\.\. ignored\b/gm) }),
    settle: /^test result: /,
  },
  rspec: {
    cmd: at(String.raw`rspec\b`),
    sig: /^\d+ examples?, \d+ failures?/m,
    end: t => {
      const m = lastOf(t, /^(\d+) examples?, (\d+) failures?(?:, (\d+) pending)?(?:, (\d+) errors? occurred outside of examples)?/gm)
      return m ? { passed: num(m[1]) - num(m[2]) - num(m[3]), failed: num(m[2]) + num(m[4]), flaky: 0, skipped: num(m[3]) } : null
    },
    live: t => {
      // Progress dots, or the documentation format's `(FAILED - 1)` and `(PENDING: ...)`.
      const d = chars(t, /^([.F*E]+)$/gm)
      return { failed: count(d, /[FE]/g) + count(t, /\(FAILED - \d+\)$/gm), skipped: count(d, /\*/g) + count(t, /\(PENDING: /g) }
    },
  },
  rails: { cmd: at(String.raw`rails\s+test\b`), end: minitestEnd, live: minitestLive },
  minitest: {
    cmd: at(String.raw`(?:rake\s+test\b|ruby\s+(?:-\S+\s+)*\S*_test\.rb\b)`),
    sig: /^\d+ (?:runs?|tests?), \d+ assertions?, /m,
    end: minitestEnd,
    live: minitestLive,
  },
  phpunit: {
    cmd: at(String.raw`phpunit\b`),
    sig: /^PHPUnit \d+\.\d+/m,
    end: t => {
      // `OK (45 tests, 90 assertions)`, or `Tests: 45, Assertions: 90, Failures: 2, Skipped: 3.` after FAILURES! or `OK, but ...`.
      const ok = lastOf(t, /^OK \((\d+) tests?, \d+ assertions?\)/gm)
      const m = lastOf(t, /^Tests: (\d+), Assertions: \d+(.*)$/gm)
      if (ok && (!m || (ok.index ?? 0) > (m.index ?? 0))) return { passed: num(ok[1]), failed: 0, flaky: 0, skipped: 0 }
      if (!m) return /^No tests executed!/m.test(t) ? { text: 'no tests executed', bad: false } : null
      const get = (k: string) => num(m[2]?.match(new RegExp(`${k}: (\\d+)`))?.[1])
      const failed = get('Errors') + get('Failures')
      const skipped = get('Skipped') + get('Incomplete')
      return { passed: num(m[1]) - failed - skipped, failed, flaky: 0, skipped }
    },
    live: t => {
      // `...F.....S  11 / 45 ( 24%)`
      const rows = [...t.matchAll(/^([.FEWSIRND]+)\s+(\d+) \/ (\d+) \(\s*\d+%\)\s*$/gm)]
      const d = rows.map(m => m[1] ?? '').join('')
      const last = rows.at(-1)
      return { done: num(last?.[2]), total: num(last?.[3]), failed: count(d, /[FE]/g), skipped: count(d, /[SI]/g) }
    },
  },
  pest: {
    cmd: at(String.raw`pest\b`),
    sig: /^\s+Tests:\s+.*\(\d+ assertions?\)/m,
    end: t => {
      // `  Tests:    2 failed, 3 skipped, 40 passed (95 assertions)`; risky and deprecated tests ran and did not fail.
      const s = lastOf(t, /^\s*Tests:\s+(.*)\(\d+ assertions?\)/gm)?.[1]
      return s
        ? { passed: word(s, 'passed') + word(s, 'risky') + word(s, 'deprecated') + word(s, 'warnings?') + word(s, 'notices?'), failed: word(s, 'failed'), flaky: 0, skipped: word(s, 'skipped') + word(s, 'incomplete') + word(s, 'todos?') }
        : null
    },
    live: t => ({ failed: count(t, /^\s+⨯ /gm), skipped: count(t, /^\s+- \S.* → /gm) }),
  },
  dotnet: {
    cmd: at(String.raw`dotnet\s+test\b`),
    sig: /^\s*(?:Passed|Failed)!\s+-\s+Failed:|Test summary: total: |^Starting test execution, please wait/m,
    end: (t, complete) => {
      // .NET 9's closing `Test summary: total: 45, failed: 2, succeeded: 40, skipped: 3`, else one row per test assembly.
      const all = lastOf(t, /Test summary: total: \d+, failed: (\d+), succeeded: (\d+), skipped: (\d+)/g)
      if (all) return { passed: num(all[2]), failed: num(all[1]), flaky: 0, skipped: num(all[3]) }
      const rs = [...t.matchAll(/^\s*(?:Passed|Failed)!\s+-\s+Failed:\s+(\d+), Passed:\s+(\d+), Skipped:\s+(\d+), Total:/gm)]
      return complete && rs.length ? { passed: add(rs, 2), failed: add(rs, 1), flaky: 0, skipped: add(rs, 3) } : null
    },
    live: t => ({ failed: count(t, /^\s+Failed \S.* \[[^\]]*\]\s*$/gm), skipped: count(t, /^\s+Skipped \S.* \[[^\]]*\]\s*$/gm) }),
    settle: /^\s*(?:Passed|Failed)!\s+-\s+Failed:/,
  },
  gradle: {
    cmd: at(String.raw`gradlew?\b[^;&|]*?\s(?:\S*:)?(?:test|check|\w+UnitTest|connected\w*AndroidTest)\b`),
    sig: /^> Task :\S*[tT]est\b|^BUILD (?:SUCCESSFUL|FAILED) in /m,
    end: t => {
      const build = lastOf(t, /^BUILD (SUCCESSFUL|FAILED) in /gm)
      if (!build) return null
      // Per-test rows (`FooTest > bar() PASSED`) when testLogging lists them; else `45 tests completed, 2 failed`, printed only where tests failed.
      const each = [...t.matchAll(/^\S.* > .* (PASSED|FAILED|SKIPPED)$/gm)].map(m => m[1])
      const n = (s: string) => each.filter(x => x === s).length
      if (n('PASSED')) return { passed: n('PASSED'), failed: n('FAILED'), flaky: 0, skipped: n('SKIPPED') }
      const rs = [...t.matchAll(/^(\d+) tests? completed, (\d+) failed(?:, (\d+) skipped)?/gm)]
      if (rs.length) return { passed: add(rs, 1) - add(rs, 2) - add(rs, 3), failed: add(rs, 2), flaky: 0, skipped: add(rs, 3) }
      return { text: `BUILD ${build[1]}`, bad: build[1] === 'FAILED' }
    },
    live: t => ({ failed: count(t, /^\S.* > .* FAILED$/gm), skipped: count(t, /^\S.* > .* SKIPPED$/gm) }),
  },
  mvn: {
    cmd: at(String.raw`mvnw?\b[^;&|]*?\s(?:test|verify|install|package|integration-test|surefire:test|failsafe:integration-test)\b`),
    sig: /^\[INFO\] (?:T E S T S|BUILD (?:SUCCESS|FAILURE))|Tests run: \d+, Failures: \d+, Errors: \d+/m,
    end: t => {
      const build = lastOf(t, /^\[(?:INFO|ERROR)\] BUILD (SUCCESS|FAILURE)/gm)
      if (!build) return null
      // Surefire's `Results:` row per module: `Tests run: 45, Failures: 2, Errors: 1, Skipped: 3, Flakes: 1` (no `Time elapsed`).
      const rs = [...t.matchAll(/^\[(?:INFO|WARNING|ERROR)\] Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)(?:, Flakes: (\d+))?\s*$/gm)]
      if (!rs.length) return { text: `BUILD ${build[1]}`, bad: build[1] === 'FAILURE' }
      const failed = add(rs, 2) + add(rs, 3)
      return { passed: add(rs, 1) - failed - add(rs, 4) - add(rs, 5), failed, flaky: add(rs, 5), skipped: add(rs, 4) }
    },
    live: t => {
      // One row per finished test class: `Tests run: 3, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 0.1 s`.
      const rs = [...t.matchAll(/Tests run: \d+, Failures: (\d+), Errors: (\d+), Skipped: (\d+)(?:, Flakes: \d+)?, Time elapsed/g)]
      return { failed: add(rs, 1) + add(rs, 2), skipped: add(rs, 3) }
    },
  },
  sbt: {
    cmd: at(String.raw`sbt\b[^;&|]*?\b(?:test|testOnly|testQuick)\b`),
    sig: /^\[(?:info|error)\] (?:Passed|Failed): Total \d+/m,
    end: t => {
      const close = lastOf(t, /^\[(success|error)\] Total time: /gm)
      if (!close) return null
      // `[error] Failed: Total 45, Failed 2, Errors 0, Passed 40, Skipped 3`, one per project.
      const s = [...t.matchAll(/^\[(?:info|error)\] (?:Passed|Failed): Total \d+, (.*)$/gm)].map(m => m[1] ?? '').join(', ')
      if (!s) return { text: close[1] === 'error' ? 'error' : 'no tests ran', bad: close[1] === 'error' }
      const get = (k: string) => sum(s, new RegExp(`${k} (\\d+)`, 'g'))
      return { passed: get('Passed'), failed: get('Failed') + get('Errors') + get('Canceled'), flaky: 0, skipped: get('Skipped') + get('Ignored') + get('Pending') }
    },
    live: t => ({ failed: count(t, /\*\*\* FAILED \*\*\*/g), skipped: count(t, /!!! IGNORED !!!/g) }),
  },
  xcodebuild: {
    cmd: at(String.raw`xcodebuild\b[^;&|]*?\s(?:test|test-without-building)\b`),
    sig: /\*\* TEST (?:EXECUTE )?(?:SUCCEEDED|FAILED) \*\*/,
    end: t => {
      const verdict = lastOf(t, /\*\* TEST (?:EXECUTE )?(SUCCEEDED|FAILED) \*\*/g)
      if (!verdict) return null
      return both(xctest(t), swiftTesting(t)) ?? { text: `TEST ${verdict[1]}`, bad: verdict[1] === 'FAILED' }
    },
    live: xcLive,
  },
  swift: {
    cmd: at(String.raw`swift\s+test\b`),
    sig: /^Test Suite 'All tests' (?:started|passed|failed)|^\S+ Test run (?:started|with \d+)/m,
    end: (t, complete) => {
      // swift test runs XCTest, then swift-testing, whose `Test run with` line closes it; XCTest alone has no closing line.
      const st = swiftTesting(t)
      return st || complete ? both(xctest(t), st) : null
    },
    live: xcLive,
    settle: /Executed \d+ tests?, with /,
  },
  ctest: {
    cmd: at(String.raw`ctest\b`),
    sig: /^\s*\d+\/\d+ Test\s+#\d+: |tests passed, \d+ tests? failed out of \d+/m,
    end: t => {
      // `95% tests passed, 2 tests failed out of 45`, then `12 - name (Skipped)` rows, which the passed share counts.
      const m = lastOf(t, /(\d+)% tests passed, (\d+) tests? failed out of (\d+)/g)
      if (!m) return null
      const skipped = count(t.slice(m.index), /^\s*\d+ - \S.*\((?:Skipped|Disabled)\)\s*$/gm)
      return { passed: num(m[3]) - num(m[2]) - skipped, failed: num(m[2]), flaky: 0, skipped }
    },
    live: t => {
      // `  3/45 Test  #3: name ......***Failed  0.02 sec`
      const rows = [...t.matchAll(/^\s*(\d+)\/(\d+) Test\s+#\d+: \S+ .*?(Passed|\*\*\*\w+)/gm)]
      const st = rows.map(m => m[3] ?? '')
      const last = rows.at(-1)
      return { done: num(last?.[1]), total: num(last?.[2]), failed: st.filter(s => /Failed|Timeout|Exception/.test(s)).length, skipped: st.filter(s => /Skipped|Not/.test(s)).length }
    },
  },
  mix: {
    cmd: at(String.raw`mix\s+test\b`),
    sig: /^Finished in [\d.]+ seconds? \([\d.]+m?s async, [\d.]+m?s sync\)/m,
    end: t => {
      // `1 doctest, 45 tests, 2 failures, 1 excluded, 3 skipped`: the totals count the excluded and skipped.
      const s = lastOf(t, /^((?:\d+ (?:doctests?|propert(?:y|ies)), )*\d+ tests?, \d+ failures?.*)$/gm)?.[1]
      if (!s) return null
      const failed = word(s, 'failures?') + word(s, 'invalid')
      const skipped = word(s, 'skipped') + word(s, 'excluded')
      return { passed: word(s, 'doctests?') + word(s, 'propert(?:y|ies)') + word(s, 'tests?') - failed - skipped, failed, flaky: 0, skipped }
    },
    live: t => {
      const d = chars(t, /^([.F*]+)$/gm)
      return { failed: count(d, /F/g), skipped: count(d, /\*/g) }
    },
  },
  dart: { cmd: at(String.raw`dart\s+(?:run\s+)?test\b`), sig: /^\d+:\d+ \+\d+(?: ~\d+)?(?: -\d+)?: /m, end: dartEnd, live: dartLive },
  flutter: { cmd: at(String.raw`flutter\s+test\b`), end: dartEnd, live: dartLive },
}

// Wrappers whose runner only the output names; the first group is the row's label until then
// (the whole `npm test`, so `bun run test` is not taken for bun's own runner).
const WRAPPERS = [
  at(String.raw`((?:npm|yarn|pnpm|bun)(?:\s+-{1,2}[\w-]+(?:=\S+)?)*\s+(?:run\s+)?(?:t|test[\w:.-]*))(?![\w:.-])`),
  at(String.raw`(make|just)\b[^;&|]*?\s(?:test|check)[\w:.-]*(?![\w:.-])`),
  at(String.raw`(tox|nox)\b`),
  at(String.raw`(ng)\s+test\b`),
  at(String.raw`(artisan)\s+test\b`),
]

// The runner a command starts, or its wrapper's name; null for anything else.
export const kindOf = (cmd: string): string | null =>
  Object.keys(RUNNERS).find(k => RUNNERS[k]?.cmd.test(cmd)) ?? WRAPPERS.map(re => cmd.match(re)?.[1]).find(Boolean) ?? null

// The command's own log when it redirects to one (`> file.log`, or `> $L` with `L=...` set in the command), else null.
export const redirectOf = (cmd: string): string | null => {
  const vars: Record<string, string> = {}
  for (const m of cmd.matchAll(/(?:^|[\s;&(])([A-Za-z_]\w*)=("?)([^\s"';&|()]*)\2(?=[\s;&|)]|$)/g)) vars[m[1] ?? ''] = m[3] ?? ''
  for (const m of cmd.matchAll(/>\s*("?)([^\s">&|;()]+)\1/g)) {
    let target = m[2] ?? ''
    // Values may reference earlier variables (L=$SP/x.log), so expand until stable; the cap stops cycles.
    for (let i = 0; i < 10 && target.includes('$'); i++) {
      const out = target.replace(/\$\{?(\w+)\}?/g, (s, n: string) => vars[n] ?? s)
      if (out === target) break
      target = out
    }
    if (/^[^$]+\.(?:log|txt|out)$/.test(target)) return target
  }
  return null
}

const close = (run: Run, end: End): Run => {
  if ('text' in end) return { ...run, summary: end.text, passed: null, failed: end.bad ? Math.max(1, run.failed) : run.failed }
  const c = { passed: Math.max(0, end.passed), failed: end.failed, flaky: end.flaky, skipped: end.skipped }
  return { ...run, ...c, total: c.passed + c.failed + c.flaky + c.skipped, summary: `${c.passed} passed` }
}

// Reads a run's output (a log tail, or a foreground run's whole output: `ended`) and says how far it got.
// `quiet`: the log has not changed for SETTLE_MS, which ends a run whose runner prints no closing line.
export const parse = (run: Run, text: string, ended = false, quiet = false): Run => {
  const tail = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '\n')
  // A wrapper's run takes the name of the first runner its output shows.
  const kind = RUNNERS[run.kind] ? run.kind : Object.keys(RUNNERS).find(k => RUNNERS[k]?.sig?.test(tail)) ?? run.kind
  const runner = RUNNERS[kind]
  const named = { ...run, kind }
  if (!runner) return named
  const last = tail.trimEnd().split('\n').at(-1) ?? ''
  const end = runner.end(tail, ended || (quiet && !!runner.settle?.test(last)))
  if (end) return close(named, end)
  const live = runner.live?.(tail) ?? {}
  // Counts only grow: a log tail can lose rows that scrolled past its start.
  return {
    ...named,
    done: live.done || named.done,
    total: live.total || named.total,
    failed: Math.max(named.failed, live.failed ?? 0),
    flaky: Math.max(named.flaky, live.flaky ?? 0),
    skipped: Math.max(named.skipped, live.skipped ?? 0),
  }
}

// The last 64 KiB of a log: enough for every runner's summary, and a bounded read.
const tailOf = async ($: EngineInterface, path: string) => {
  const { size, mtimeMs } = await $.fs.stat(path)
  const offset = Math.max(0, size - 65536)
  return { text: await $.fs.read(path, { offset, length: size - offset }), mtimeMs }
}

const mins = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`
}

// `✕F ⟳K ⊘S`, each only when above 0.
export const marks = (r: Run) => [r.failed && `✕${r.failed}`, r.flaky && `⟳${r.flaky}`, r.skipped && `⊘${r.skipped}`].filter(Boolean).join(' ')
export const colour = (r: Run) => (r.failed ? 'red' : r.flaky ? 'yellow' : 'green')

// `jest ✓26/26` or `e2e ✕1 ⟳2 ⊘3 ✓754/760`; the runner's own words when it printed no counts.
export const finished = (r: Run, stalled: boolean) =>
  r.passed !== null && !stalled
    ? [r.kind, marks(r), `✓${r.passed}/${r.total}`].filter(Boolean).join(' ')
    : `${stalled ? '⚠' : r.failed ? '✗' : '✓'} ${r.kind} ${r.summary}`

// The running row's text before the dimmed time: `▶ e2e ███░░ 300/760 ✕2`.
export const running = (r: Run, seconds: number) => {
  // A runner that prints its total gets a bar; the rest a moving block.
  const progress = r.total ? `${bar(r.done, r.total)} ${r.done}/${r.total}` : spinner(seconds)
  return { text: `▶ ${r.kind} ${progress}`, marks: marks(r) }
}

const WIDTH = 12
const bar = (done: number, total: number) => {
  const n = Math.min(WIDTH, total ? Math.round((done / total) * WIDTH) : 0)
  return '█'.repeat(n) + '░'.repeat(WIDTH - n)
}

// An indeterminate bar: a 3-cell block that sweeps across, one step per 2 s tick.
const spinner = (seconds: number) => {
  const at = Math.floor(seconds / 2) % (WIDTH - 2)
  return '░'.repeat(at) + '███' + '░'.repeat(WIDTH - 3 - at)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const out = await next(e)
    let busy = false
    $.clock.every(2000, async () => {
      if (busy) return
      busy = true
      try {
        const now = await $.clock.now()
        const list = await read($, runs)
        const fresh: Run[] = []
        for (const run of list) {
          if (run.endedAt !== null && now - run.endedAt > KEEP_FINISHED_MS) continue
          if (run.summary !== null || run.log === null) { fresh.push(run); continue }
          try {
            const { text, mtimeMs } = await tailOf($, run.log)
            const parsed = parse(run, text, false, now - mtimeMs > SETTLE_MS)
            if (parsed.summary === null && now - mtimeMs > STALL_MS) {
              fresh.push({ ...parsed, summary: `stalled at ${parsed.total ? `${parsed.done}/${parsed.total}` : 'start'}`, endedAt: mtimeMs })
            } else {
              fresh.push(parsed.summary !== null && parsed.endedAt === null ? { ...parsed, endedAt: now } : parsed)
            }
          } catch {
            fresh.push(run) // log not written yet
          }
        }
        await update($, runs, () => fresh)
      } finally {
        busy = false
      }
    })
    return out
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const kind = kindOf(e.command)
    if (!kind) return next(e)

    const id = e.tool_use_id
    const run: Run = {
      id, kind, log: redirectOf(e.command), startedAt: await $.clock.now(),
      endedAt: null, done: 0, total: 0, failed: 0, flaky: 0, skipped: 0, passed: null, summary: null,
    }
    // Resolve a relative log against the folder the command cds into, or the session's.
    if (run.log && !run.log.startsWith('/')) {
      const dir = e.command.match(/cd\s+("?)([^\s"&;]+)\1/)?.[2] ?? (await $.session.cwd())
      run.log = `${dir.startsWith('/') ? dir : `${await $.session.cwd()}/${dir}`}/${run.log}`
    }
    await update($, runs, list => [...list.filter(r => r.summary === null || r.kind !== kind), run].slice(-6))

    const ran = await next(e)
    const result = 'result' in ran ? (ran.result as { backgroundTaskId?: string; backgroundOutputPath?: string; stdout?: string; stderr?: string; interrupted?: boolean } | undefined) : undefined
    const now = await $.clock.now()
    if (result?.backgroundTaskId) {
      // Still running in the background: follow its log, or the task's own output file.
      if (!run.log && result.backgroundOutputPath) {
        await update($, runs, list => list.map(r => (r.id === id ? { ...r, log: result.backgroundOutputPath ?? null } : r)))
      }
    } else {
      // Finished in the foreground: read the whole output once (jest and others write to stderr; a redirect to its log) and close the run.
      const logged = run.log ? await tailOf($, run.log).then(l => l.text, () => '') : ''
      const output = `${result?.stdout ?? ''}\n${result?.stderr ?? ''}\n${logged}`
      await update($, runs, list =>
        list.map(r => {
          if (r.id !== id) return r
          const parsed = parse(r, output, true)
          return { ...parsed, endedAt: now, summary: parsed.summary ?? ('deny' in ran ? 'refused' : result?.interrupted ? 'interrupted' : 'finished') }
        }),
      )
    }
    return ran
  }).catch(($, e, next) => next(e)) // a fault here must never stop the command: run it (or hand back its result) untouched

  // Keep this row last in the band: below other plugins' rows, right above the input.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    const mine = (r: { plugin: string }) => r.plugin === $.plugin.name
    const rows = [...e.props.rows.filter(r => !mine(r)), ...e.props.rows.filter(mine)]
    return next({ ...e, props: { ...e.props, rows } })
  })

  // The icon's markup, read once, for the surfaces that draw Svg.
  let svg: Promise<string | null> | undefined
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, runs)
    if (e.props.hasSurvey || list.length === 0) return next(e)
    const now = await $.clock.now()
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    // The terminal draws the PNG where it can (kitty, Ghostty, iTerm2) and the glyph elsewhere; the apps draw the SVG.
    let icon: RenderElement = <Text dimColor>{GLYPH}</Text>
    if (e.surface === 'terminal') {
      const { Image } = $.ui.resolve(e)
      icon = <Image source={{ file: `${$.plugin.root}/assets/row-icon.png`, format: 'png' }} columns={2} rows={1} alt={GLYPH} />
    } else if (e.surface === 'desktop' || e.surface === 'vscode' || e.surface === 'mobile') {
      svg ??= $.fs.read(`${$.plugin.root}/.claude-plugin/icon.svg`).catch(() => null)
      const markup = await svg
      const { Svg } = $.ui.resolve(e)
      if (markup) icon = <Svg source={markup} alt="testpulse" width={16} height={16} />
    }
    return (
      <Box flexDirection="row" gap={1}>
        {icon}
        {list.map((r, i) => {
          const took = mins((r.endedAt ?? now) - r.startedAt)
          const sep = i > 0 ? '│ ' : ''
          if (r.summary !== null) {
            const stalled = r.summary.startsWith('stalled')
            return (
              <Box key={r.id}>
                <Text wrap="truncate-end">
                  {sep}
                  <Text color={stalled ? 'yellow' : colour(r)}>{finished(r, stalled)}</Text>
                  <Text dimColor>{` ${took}`}</Text>
                </Text>
              </Box>
            )
          }
          const live = running(r, Math.floor((now - r.startedAt) / 1000))
          return (
            <Box key={r.id}>
              <Text wrap="truncate-end">
                {`${sep}${live.text}`}
                {live.marks ? <Text color={colour(r)}>{` ${live.marks}`}</Text> : null}
                <Text dimColor>{` ${took}`}</Text>
              </Text>
            </Box>
          )
        })}
        {list.some(r => r.summary !== null) ? (
          <Button key="clear" label="Clear finished runs" plain dimColor onPress={() => update($, runs, l => l.filter(r => r.summary === null))}>
            ⌫
          </Button>
        ) : null}
      </Box>
    )
  })
}
