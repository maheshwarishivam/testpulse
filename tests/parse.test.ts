import { describe, expect, test } from 'claude-code/testing'
import { finished, parse } from '../hooks/register'
import { base, done, live, SPIN } from './helpers'

// Each runner's sample output, finished and still running. `done` gives the finished row and its colour, or RUNNING;
// `live` gives the running row. opts: ended (a foreground run's whole output), quiet (a background log that has settled).

// go test -v output, used by the go and wrapper groups.
const goV = '=== RUN   TestA\n--- PASS: TestA (0.00s)\n=== RUN   TestB\n--- SKIP: TestB (0.00s)\nPASS\nok  \texample.com/pkg\t0.005s\n'

describe('Playwright (line, list, dot reporters share the summary)', () => {
  test('e2e pass', () => expect(done('e2e', '[759/759] last\n  759 passed (16.2m)')).toBe('e2e ✓759/759 [green]'))
  test('e2e fail', () => expect(done('e2e', '[759/759] last\n  2 failed\n  757 passed (16.2m)')).toBe('e2e ✕2 ✓757/759 [red]'))
  test('e2e all kinds', () => expect(done('e2e', '  1 failed\n    [chromium] › a.spec.ts:3 › x\n  2 flaky\n    [chromium] › b.spec.ts:4 › y\n  3 skipped\n  754 passed (9.6m)')).toBe('e2e ✕1 ⟳2 ⊘3 ✓754/760 [red]'))
  test('e2e skipped', () => expect(done('e2e', '  759 passed (9.6m)\n  1 skipped')).toBe('e2e ⊘1 ✓759/760 [green]'))
  test('e2e flaky', () => expect(done('e2e', '  2 flaky\n  758 passed (9.6m)')).toBe('e2e ⟳2 ✓758/760 [yellow]'))
  test('e2e did not run', () => expect(done('e2e', '  1 failed\n  2 did not run\n  757 passed (9.6m)')).toBe('e2e ✕1 ⊘2 ✓757/760 [red]'))
  test('e2e live line', () => expect(live('e2e', '[298/760] a\n  1) [chromium] › a.spec.ts:3:1 › x\n\n    Error: boom\n[299/760] b\n  2) [chromium] › b.spec.ts:9:1 › y\n[300/760] c\n')).toBe('▶ e2e █████░░░░░░░ 300/760 ✕2 [red]'))
  test('e2e live list', () => expect(live('e2e', 'Running 760 tests using 4 workers\n\n  ✓  1 [chromium] › a.spec.ts:3:1 › one (1.2s)\n  ✘  2 [chromium] › a.spec.ts:9:1 › two (3.0s)\n  -  3 [chromium] › a.spec.ts:12:1 › three\n')).toBe('▶ e2e ░░░░░░░░░░░░ 3/760 ✕1 ⊘1 [red]'))
  test('e2e live dot', () => expect(live('e2e', 'Running 760 tests using 4 workers\n··F·°±×··\n')).toBe('▶ e2e ░░░░░░░░░░░░ 8/760 ✕1 ⟳1 ⊘1 [red]'))
})

describe('vitest', () => {
  test('vitest pass', () => expect(done('vitest', ' RUN  v1.6.0 /repo\n\n ✓ src/a.test.ts (5 tests) 3ms\n\n Test Files  1 passed (1)\n      Tests  5 passed (5)\n   Start at  10:00:00\n   Duration  1.2s\n')).toBe('vitest ✓5/5 [green]'))
  test('vitest fail', () => expect(done('vitest', ' ❯ src/b.test.ts (4 tests | 2 failed) 5ms\n   × b > fails 2ms\n\n Test Files  1 failed | 4 passed (5)\n      Tests  2 failed | 40 passed | 3 skipped (45)\n')).toBe('vitest ✕2 ⊘3 ✓40/45 [red]'))
  test('vitest no tests', () => expect(done('vitest', ' Test Files  1 failed (1)\n      Tests  no tests\n')).toBe('✗ vitest files 1 failed (1) [red]'))
  test('vitest live', () => expect(live('vitest', ' RUN  v2.1.0 /repo\n\n ✓ src/a.test.ts (5 tests) 3ms\n ❯ src/b.test.ts (4 tests | 2 failed | 1 skipped) 5ms\n')).toBe(`▶ vitest ${SPIN} ✕2 ⊘1 [red]`))
})

describe('jest', () => {
  test('jest pass', () => expect(done('jest', 'Tests:       26 passed, 26 total')).toBe('jest ✓26/26 [green]'))
  test('jest fail', () => expect(done('jest', 'Tests:       1 failed, 25 passed, 26 total')).toBe('jest ✕1 ✓25/26 [red]'))
  test('jest skipped', () => expect(done('jest', 'Tests:       2 skipped, 24 passed, 26 total')).toBe('jest ⊘2 ✓24/26 [green]'))
  test('jest todo', () => expect(done('jest', 'Tests:       1 failed, 1 skipped, 2 todo, 22 passed, 26 total')).toBe('jest ✕1 ⊘3 ✓22/26 [red]'))
  test('jest suite broke', () => expect(done('jest', 'Test Suites: 1 failed, 1 total\nTests:       0 total\n')).toBe('✗ jest suites 1 failed, 1 total [red]'))
})

describe('pytest', () => {
  test('pytest pass', () => expect(done('pytest', '===== 43 passed in 2.10s =====')).toBe('pytest ✓43/43 [green]'))
  test('pytest fail', () => expect(done('pytest', '===== 3 failed, 40 passed in 2.10s =====')).toBe('pytest ✕3 ✓40/43 [red]'))
  test('pytest skipped', () => expect(done('pytest', '==== 1 failed, 40 passed, 2 skipped in 2s ====')).toBe('pytest ✕1 ⊘2 ✓40/43 [red]'))
  test('pytest all kinds', () => expect(done('pytest', '==== 1 failed, 38 passed, 1 skipped, 1 xfailed, 2 errors, 3 warnings, 2 rerun in 2.5s ====')).toBe('pytest ✕3 ⟳2 ⊘2 ✓38/45 [red]'))
  test('pytest live -q', () => expect(live('pytest', '..F.s....x [ 20%]\n..E....... [ 40%]\n...')).toBe(`▶ pytest ${SPIN} ✕2 ⊘2 [red]`))
  test('pytest live files', () => expect(live('pytest', 'tests/test_a.py ..s.  [ 10%]\ntests/test_b.py ...   [ 20%]')).toBe(`▶ pytest ${SPIN} ⊘1 [green]`))
})

describe('mocha', () => {
  test('mocha pass', () => expect(done('mocha', '\n  Array\n    ✔ works\n\n\n  42 passing (1s)\n')).toBe('mocha ✓42/42 [green]'))
  test('mocha fail', () => expect(done('mocha', '  40 passing (2s)\n  2 pending\n  3 failing\n\n  1) Array\n       fails:\n')).toBe('mocha ✕3 ⊘2 ✓40/45 [red]'))
  test('mocha live', () => expect(live('mocha', '  Array\n    ✔ works\n    1) fails\n    2) also fails\n')).toBe(`▶ mocha ${SPIN} ✕2 [red]`))
})

describe('ava', () => {
  test('ava pass', () => expect(done('ava', '  ✔ one\n  ✔ two\n  ─\n\n  2 tests passed\n')).toBe('ava ✓2/2 [green]'))
  test('ava fail', () => expect(done('ava', '  ✔ one\n  ✔ two\n  ✘ [fail]: three Error\n  - [skip] four\n  ─\n\n  1 test failed\n  1 test skipped\n')).toBe('ava ✕1 ⊘1 ✓2/4 [red]'))
  test('ava live', () => expect(live('ava', '  ✔ one\n  ✘ [fail]: three Error\n')).toBe(`▶ ava ${SPIN} ✕1 [red]`))
})

describe('node --test (spec and tap reporters)', () => {
  test('node pass (spec)', () => expect(done('node', '✔ adds (0.5ms)\nℹ tests 3\nℹ suites 0\nℹ pass 3\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\nℹ duration_ms 45.1\n')).toBe('node ✓3/3 [green]'))
  test('node fail (tap)', () => expect(done('node', 'TAP version 13\nnot ok 1 - adds\n1..5\n# tests 5\n# suites 0\n# pass 2\n# fail 1\n# cancelled 1\n# skipped 1\n# todo 0\n# duration_ms 50\n')).toBe('node ✕2 ⊘1 ✓2/5 [red]'))
})

describe('tap / tape', () => {
  test('tap pass', () => expect(done('tap', 'TAP version 13\n# adds\nok 1 should be equal\nok 2 should be equal\n\n1..2\n# tests 2\n# pass  2\n\n# ok\n')).toBe('tap ✓2/2 [green]'))
  test('tap fail', () => expect(done('tap', 'TAP version 13\nok 1 a\nnot ok 2 b\nok 3 c\n\n1..3\n# tests 3\n# pass  2\n# fail  1\n')).toBe('tap ✕1 ✓2/3 [red]'))
  test('tap live', () => expect(live('tap', 'TAP version 13\nok 1 a\nnot ok 2 b\nok 3 c # SKIP\n')).toBe(`▶ tap ${SPIN} ✕1 ⊘1 [red]`))
})

describe('bun test', () => {
  test('bun pass', () => expect(done('bun', 'bun test v1.1.0\n\na.test.ts:\n(pass) adds [0.10ms]\n\n 12 pass\n 0 fail\n 30 expect() calls\nRan 12 tests across 2 files. [45.00ms]\n')).toBe('bun ✓12/12 [green]'))
  test('bun fail', () => expect(done('bun', '(fail) b > breaks [0.20ms]\n\n 40 pass\n 2 skip\n 1 todo\n 3 fail\n 120 expect() calls\nRan 46 tests across 5 files. [1.23s]\n')).toBe('bun ✕3 ⊘3 ✓40/46 [red]'))
  test('bun live', () => expect(live('bun', '(pass) a [0.1ms]\n(fail) b [0.1ms]\n(skip) c\n')).toBe(`▶ bun ${SPIN} ✕1 ⊘1 [red]`))
})

describe('deno test', () => {
  test('deno pass', () => expect(done('deno', 'running 3 tests from ./a_test.ts\nadds ... ok (2ms)\n\nok | 3 passed | 0 failed (12ms)\n')).toBe('deno ✓3/3 [green]'))
  test('deno fail', () => expect(done('deno', 'FAILED | 4 passed (2 steps) | 1 failed | 2 ignored (1s)\n')).toBe('deno ✕1 ⊘2 ✓4/7 [red]'))
  test('deno live', () => expect(live('deno', 'running 3 tests from ./a_test.ts\nadds ... ok (2ms)\nbreaks ... FAILED (3ms)\nlater ... ignored (0ms)\n')).toBe(`▶ deno ${SPIN} ✕1 ⊘1 [red]`))
})

describe('cypress run', () => {
  test('cypress pass', () => expect(done('cypress', '  (Run Finished)\n\n       Spec              Tests  Passing  Failing  Pending  Skipped\n  ┌───┐\n  │ ✔  login.cy.js   00:02   3   3   -   -   - │\n  └───┘\n    ✔  All specs passed!   00:02   3   3   -   -   -\n')).toBe('cypress ✓3/3 [green]'))
  test('cypress fail', () => expect(done('cypress', '  (Run Finished)\n    ✖  1 of 2 failed (50%)   00:07   7   4   2   1   -\n')).toBe('cypress ✕2 ⊘1 ✓4/7 [red]'))
  test('cypress live', () => expect(live('cypress', '  Running:  login.cy.js   (1 of 3)\n  (Results)\n  ┌────┐\n  │ Tests:        4   │\n  │ Passing:      2   │\n  │ Failing:      1   │\n  │ Pending:      1   │\n  │ Skipped:      0   │\n  └────┘\n  Running:  cart.cy.js   (2 of 3)\n')).toBe('▶ cypress ████░░░░░░░░ 1/3 ✕1 ⊘1 [red]'))
})

describe('karma', () => {
  test('karma pass', () => expect(done('karma', 'Chrome Headless 120.0.0 (Mac OS 10.15.7): Executed 45 of 45 SUCCESS (0.5 secs / 0.4 secs)\nTOTAL: 45 SUCCESS\n')).toBe('karma ✓45/45 [green]'))
  test('karma fail', () => expect(done('karma', 'Chrome Headless 120.0.0 (Mac OS 10.15.7): Executed 40 of 45 (2 FAILED) (skipped 5) (0.6 secs / 0.5 secs)\nTOTAL: 2 FAILED, 38 SUCCESS\n')).toBe('karma ✕2 ⊘5 ✓38/45 [red]'))
  test('karma fail, no TOTAL', () => expect(done('karma', 'Chrome Headless 120.0.0 (Mac OS 10.15.7): Executed 40 of 45 (2 FAILED) (skipped 5) (0.6 secs / 0.5 secs)\n')).toBe('karma ✕2 ⊘5 ✓38/45 [red]'))
  test('karma live', () => expect(live('karma', 'Chrome Headless 120.0.0 (Mac OS 10.15.7): Executed 12 of 45 (1 FAILED) (0 secs / 0.1 secs)\n')).toBe('▶ karma ███░░░░░░░░░ 12/45 ✕1 [red]'))
})

describe('jasmine', () => {
  test('jasmine pass', () => expect(done('jasmine', 'Started\n.....\n\n\n5 specs, 0 failures\nFinished in 0.01 seconds\n')).toBe('jasmine ✓5/5 [green]'))
  test('jasmine fail', () => expect(done('jasmine', 'Started\n..F.*\n\nFailures:\n1) Calc divides\n\n5 specs, 1 failure, 1 pending spec\nFinished in 0.02 seconds\n')).toBe('jasmine ✕1 ⊘1 ✓3/5 [red]'))
  test('jasmine live', () => expect(live('jasmine', 'Started\n..F.*\n')).toBe(`▶ jasmine ${SPIN} ✕1 ⊘1 [red]`))
})

describe('python -m unittest / django / nose2', () => {
  test('unittest pass', () => expect(done('unittest', '......\n----------------------------------------------------------------------\nRan 6 tests in 0.002s\n\nOK\n')).toBe('unittest ✓6/6 [green]'))
  test('unittest fail', () => expect(done('unittest', '..F.E.s.x\n======\nFAIL: test_b\n----------------------------------------------------------------------\nRan 9 tests in 0.010s\n\nFAILED (failures=1, errors=1, skipped=1, expected failures=1)\n')).toBe('unittest ✕2 ⊘2 ✓5/9 [red]'))
  test('unittest live', () => expect(live('unittest', '..F.E.s')).toBe(`▶ unittest ${SPIN} ✕2 ⊘1 [red]`))
  test('django pass', () => expect(done('django', 'Creating test database...\n....\n----------------------------------------------------------------------\nRan 4 tests in 0.120s\n\nOK (skipped=1)\nDestroying test database...\n')).toBe('django ⊘1 ✓3/4 [green]'))
  test('django live -v', () => expect(live('django', 'test_a (app.tests.T.test_a) ... ok\ntest_b (app.tests.T.test_b) ... FAIL\n')).toBe(`▶ django ${SPIN} ✕1 [red]`))
})

describe('go test (-v, plain, -json, gotestsum)', () => {
  test('go -v pass (foreground)', () => expect(done('go', goV, { ended: true })).toBe('go ⊘1 ✓1/2 [green]'))
  test('go -v fail (foreground)', () => expect(done('go', '=== RUN   TestA\n--- PASS: TestA (0.00s)\n=== RUN   TestB\n--- FAIL: TestB (0.00s)\n    b_test.go:9: boom\nFAIL\nFAIL\texample.com/pkg\t0.005s\nFAIL\n', { ended: true })).toBe('go ✕1 ✓1/2 [red]'))
  test('go plain pass', () => expect(done('go', 'ok  \texample.com/a\t0.010s\nok  \texample.com/b\t(cached)\n', { ended: true })).toBe('✓ go packages: 2 ok [green]'))
  test('go plain fail', () => expect(done('go', '--- FAIL: TestB (0.00s)\n    b_test.go:9: boom\nFAIL\nFAIL\texample.com/b\t0.010s\nok  \texample.com/a\t0.010s\nFAIL\n', { ended: true })).toBe('✗ go packages: 1 ok, 1 failed [red]'))
  test('go -json fail', () => expect(done('go', '{"Time":"2024-01-01T00:00:00Z","Action":"run","Package":"p","Test":"TestA"}\n{"Time":"2024-01-01T00:00:00Z","Action":"pass","Package":"p","Test":"TestA","Elapsed":0}\n{"Time":"2024-01-01T00:00:00Z","Action":"fail","Package":"p","Test":"TestB","Elapsed":0}\n{"Time":"2024-01-01T00:00:00Z","Action":"fail","Package":"p","Elapsed":0.01}\n', { ended: true })).toBe('go ✕1 ✓1/2 [red]'))
  test('go log, still busy', () => expect(done('go', goV)).toBe('RUNNING'))
  test('go log, settled', () => expect(done('go', goV, { quiet: true })).toBe('go ⊘1 ✓1/2 [green]'))
  test('go log, quiet mid-test', () => expect(done('go', '=== RUN   TestA\n--- PASS: TestA (0.00s)\n=== RUN   TestSlow\n', { quiet: true })).toBe('RUNNING'))
  test('gotestsum pass', () => expect(done('go', '✓  example.com/a (1.2s)\n\nDONE 12 tests in 0.5s\n')).toBe('go ✓12/12 [green]'))
  test('gotestsum fail', () => expect(done('go', '✓  example.com/a (1.2s)\n✖  example.com/b (0.5s)\n\nDONE 45 tests, 3 skipped, 2 failures in 1.234s\n')).toBe('go ✕2 ⊘3 ✓40/45 [red]'))
  test('go live', () => expect(live('go', '=== RUN   TestA\n--- FAIL: TestA (0.00s)\n=== RUN   TestB\n')).toBe(`▶ go ${SPIN} ✕1 [red]`))
})

describe('cargo test / nextest', () => {
  const cargoOk = 'running 3 tests\ntest a ... ok\ntest b ... ok\ntest c ... ignored\n\ntest result: ok. 2 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s\n\n   Doc-tests mycrate\n\nrunning 1 test\ntest src/lib.rs - f (line 3) ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s\n'
  test('cargo pass (foreground)', () => expect(done('cargo', cargoOk, { ended: true })).toBe('cargo ⊘1 ✓3/4 [green]'))
  test('cargo pass (log settled)', () => expect(done('cargo', cargoOk, { quiet: true })).toBe('cargo ⊘1 ✓3/4 [green]'))
  test('cargo fail (log)', () => expect(done('cargo', 'running 2 tests\ntest a ... ok\ntest b ... FAILED\n\nfailures:\n\ntest result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n\nerror: test failed, to rerun pass `--lib`\n')).toBe('cargo ✕1 ✓1/2 [red]'))
  test('cargo compile error', () => expect(done('cargo', 'error[E0425]: cannot find value `x` in this scope\nerror: could not compile `crate` (lib test) due to 1 previous error\n')).toBe('✗ cargo could not compile [red]'))
  test('cargo live', () => expect(live('cargo', 'running 3 tests\ntest a ... ok\ntest b ... FAILED\n')).toBe(`▶ cargo ${SPIN} ✕1 [red]`))
  test('nextest pass', () => expect(done('nextest', '    Starting 3 tests across 1 binary\n        PASS [   0.004s] crate tests::a\n        PASS [   0.004s] crate tests::b\n        PASS [   0.004s] crate tests::c\n------------\n     Summary [   0.010s] 3 tests run: 3 passed, 0 skipped\n')).toBe('nextest ✓3/3 [green]'))
  test('nextest fail', () => expect(done('nextest', '     Summary [   1.234s] 45 tests run: 43 passed (1 flaky), 2 failed, 3 skipped\n')).toBe('nextest ✕2 ⟳1 ⊘3 ✓42/48 [red]'))
  test('nextest live', () => expect(live('nextest', '    Starting 45 tests across 3 binaries (3 skipped)\n        PASS [   0.004s] crate tests::a\n  TRY 1 FAIL [   0.004s] crate tests::b\n        FAIL [   0.004s] crate tests::b\n')).toBe('▶ nextest █░░░░░░░░░░░ 2/45 ✕1 [red]'))
})

describe('rspec, rails test, minitest', () => {
  test('rspec pass', () => expect(done('rspec', '....\n\nFinished in 0.01 seconds (files took 0.1 seconds to load)\n4 examples, 0 failures\n')).toBe('rspec ✓4/4 [green]'))
  test('rspec fail', () => expect(done('rspec', '..F*\n\nFailures:\n\nFinished in 0.02 seconds (files took 0.1 seconds to load)\n45 examples, 2 failures, 3 pending\n')).toBe('rspec ✕2 ⊘3 ✓40/45 [red]'))
  test('rspec live', () => expect(live('rspec', '..F.*.\n')).toBe(`▶ rspec ${SPIN} ✕1 ⊘1 [red]`))
  test('rails pass', () => expect(done('rails', 'Run options: --seed 1234\n\n# Running:\n\n.....\n\nFinished in 0.100000s, 50.0000 runs/s, 100.0000 assertions/s.\n5 runs, 10 assertions, 0 failures, 0 errors, 0 skips\n')).toBe('rails ✓5/5 [green]'))
  test('minitest fail', () => expect(done('minitest', '# Running:\n\n..F.S.E\n\n45 runs, 90 assertions, 2 failures, 1 errors, 3 skips\n')).toBe('minitest ✕3 ⊘3 ✓39/45 [red]'))
  test('minitest live', () => expect(live('minitest', '# Running:\n\n..F.S.E\n')).toBe(`▶ minitest ${SPIN} ✕2 ⊘1 [red]`))
})

describe('phpunit, pest', () => {
  test('phpunit pass', () => expect(done('phpunit', 'PHPUnit 10.5.0 by Sebastian Bergmann and contributors.\n\n.....                                                5 / 5 (100%)\n\nTime: 00:00.010, Memory: 8.00 MB\n\nOK (5 tests, 12 assertions)\n')).toBe('phpunit ✓5/5 [green]'))
  test('phpunit fail', () => expect(done('phpunit', 'PHPUnit 10.5.0\n\n...F.S                                               6 / 6 (100%)\n\nFAILURES!\nTests: 6, Assertions: 10, Failures: 1, Skipped: 1.\n')).toBe('phpunit ✕1 ⊘1 ✓4/6 [red]'))
  test('phpunit live', () => expect(live('phpunit', 'PHPUnit 10.5.0\n\n...F.....S  11 / 45 ( 24%)\n')).toBe('▶ phpunit ███░░░░░░░░░ 11/45 ✕1 ⊘1 [red]'))
  test('pest pass', () => expect(done('pest', '   PASS  Tests\\Unit\\ExampleTest\n  ✓ it works  0.01s\n\n  Tests:    2 passed (2 assertions)\n  Duration: 0.10s\n')).toBe('pest ✓2/2 [green]'))
  test('pest fail', () => expect(done('pest', '  Tests:    1 failed, 2 skipped, 40 passed (95 assertions)\n  Duration: 1.20s\n')).toBe('pest ✕1 ⊘2 ✓40/43 [red]'))
  test('pest live', () => expect(live('pest', '   FAIL  Tests\\Unit\\ExampleTest\n  ⨯ it fails\n  - it skips → not ready\n')).toBe(`▶ pest ${SPIN} ✕1 ⊘1 [red]`))
})

describe('dotnet test', () => {
  const dotOk = 'Starting test execution, please wait...\nA total of 1 test files matched the specified pattern.\n\nPassed!  - Failed:     0, Passed:    40, Skipped:     0, Total:    40, Duration: 1 s - App.Tests.dll (net8.0)\n'
  test('dotnet pass (foreground)', () => expect(done('dotnet', dotOk, { ended: true })).toBe('dotnet ✓40/40 [green]'))
  test('dotnet pass (log settled)', () => expect(done('dotnet', dotOk, { quiet: true })).toBe('dotnet ✓40/40 [green]'))
  test('dotnet fail', () => expect(done('dotnet', '  Failed App.Tests.Calc.Adds [12 ms]\n  Error Message:\n   Assert.Equal() Failure\nFailed!  - Failed:     2, Passed:    40, Skipped:     3, Total:    45, Duration: 1 s - App.Tests.dll (net8.0)\n', { ended: true })).toBe('dotnet ✕2 ⊘3 ✓40/45 [red]'))
  test('dotnet 9 summary', () => expect(done('dotnet', 'Test summary: total: 45, failed: 2, succeeded: 40, skipped: 3, duration: 1.2s\n')).toBe('dotnet ✕2 ⊘3 ✓40/45 [red]'))
  test('dotnet live', () => expect(live('dotnet', '  Failed App.Tests.Calc.Adds [12 ms]\n  Skipped App.Tests.Calc.Later [1 ms]\n')).toBe(`▶ dotnet ${SPIN} ✕1 ⊘1 [red]`))
})

describe('gradle, mvn, sbt', () => {
  test('gradle pass (no counts)', () => expect(done('gradle', '> Task :app:test\n\nBUILD SUCCESSFUL in 5s\n4 actionable tasks: 4 executed\n')).toBe('✓ gradle BUILD SUCCESSFUL [green]'))
  test('gradle pass (events)', () => expect(done('gradle', '> Task :app:test\n\nCalcTest > adds() PASSED\n\nCalcTest > subs() PASSED\n\nCalcTest > later() SKIPPED\n\nBUILD SUCCESSFUL in 5s\n')).toBe('gradle ⊘1 ✓2/3 [green]'))
  test('gradle fail', () => expect(done('gradle', '> Task :app:test FAILED\n\nCalcTest > divides() FAILED\n    java.lang.ArithmeticException at CalcTest.java:20\n\n45 tests completed, 2 failed, 3 skipped\n\nFAILURE: Build failed with an exception.\n\nBUILD FAILED in 6s\n')).toBe('gradle ✕2 ⊘3 ✓40/45 [red]'))
  test('gradle live', () => expect(live('gradle', '> Task :app:test\n\nCalcTest > divides() FAILED\n')).toBe(`▶ gradle ${SPIN} ✕1 [red]`))
  test('mvn pass', () => expect(done('mvn', '[INFO] -------------------------------------------------------\n[INFO]  T E S T S\n[INFO] -------------------------------------------------------\n[INFO] Running com.x.CalcTest\n[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.05 s - in com.x.CalcTest\n[INFO] \n[INFO] Results:\n[INFO] \n[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0\n[INFO] \n[INFO] BUILD SUCCESS\n')).toBe('mvn ✓3/3 [green]'))
  test('mvn fail', () => expect(done('mvn', '[ERROR] Tests run: 4, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 0.1 s <<< FAILURE! - in com.x.CalcTest\n[INFO] Results:\n[ERROR] Failures: \n[ERROR]   CalcTest.divides:20 expected:<1> but was:<2>\n[ERROR] Tests run: 45, Failures: 2, Errors: 1, Skipped: 3\n[INFO] BUILD FAILURE\n')).toBe('mvn ✕3 ⊘3 ✓39/45 [red]'))
  test('mvn flakes', () => expect(done('mvn', '[WARNING] Tests run: 45, Failures: 0, Errors: 0, Skipped: 0, Flakes: 2\n[INFO] BUILD SUCCESS\n')).toBe('mvn ⟳2 ✓43/45 [yellow]'))
  test('mvn live', () => expect(live('mvn', '[ERROR] Tests run: 4, Failures: 1, Errors: 0, Skipped: 1, Time elapsed: 0.1 s <<< FAILURE! - in com.x.CalcTest\n')).toBe(`▶ mvn ${SPIN} ✕1 ⊘1 [red]`))
  test('sbt pass', () => expect(done('sbt', '[info] CalcSpec:\n[info] - adds\n[info] Run completed in 120 milliseconds.\n[info] Total number of tests run: 3\n[info] Tests: succeeded 3, failed 0, canceled 0, ignored 0, pending 0\n[info] All tests passed.\n[info] Passed: Total 3, Failed 0, Errors 0, Passed 3\n[success] Total time: 2 s, completed Jan 1, 2024\n')).toBe('sbt ✓3/3 [green]'))
  test('sbt fail', () => expect(done('sbt', '[info] - divides *** FAILED ***\n[error] Failed: Total 45, Failed 2, Errors 0, Passed 40, Skipped 3\n[error] Failed tests:\n[error] \tCalcSpec\n[error] (Test / test) sbt.TestsFailedException: Tests unsuccessful\n[error] Total time: 3 s, completed Jan 1, 2024\n')).toBe('sbt ✕2 ⊘3 ✓40/45 [red]'))
  test('sbt live', () => expect(live('sbt', '[info] - adds\n[info] - divides *** FAILED ***\n')).toBe(`▶ sbt ${SPIN} ✕1 [red]`))
})

describe('swift test, xcodebuild test', () => {
  const xcOk = "Test Suite 'All tests' started at 2024-01-01 10:00:00.000\nTest Case '-[AppTests.CalcTests testAdds]' started.\nTest Case '-[AppTests.CalcTests testAdds]' passed (0.001 seconds).\nTest Case '-[AppTests.CalcTests testSubs]' passed (0.001 seconds).\nTest Suite 'All tests' passed at 2024-01-01 10:00:00.010.\n\t Executed 2 tests, with 0 failures (0 unexpected) in 0.002 (0.003) seconds\n"
  test('swift XCTest pass (fg)', () => expect(done('swift', xcOk, { ended: true })).toBe('swift ✓2/2 [green]'))
  test('swift XCTest log, busy', () => expect(done('swift', xcOk)).toBe('RUNNING'))
  test('swift 6 fail', () => expect(done('swift', "Test Case '-[AppTests.CalcTests testAdds]' passed (0.001 seconds).\nTest Case '-[AppTests.CalcTests testSubs]' failed (0.002 seconds).\n\t Executed 2 tests, with 1 failure (0 unexpected) in 0.003 (0.004) seconds\n◇ Test run started.\n✘ Test divides() failed after 0.001 seconds with 1 issue.\n✘ Test run with 3 tests failed after 0.005 seconds with 1 issue.\n")).toBe('swift ✕2 ✓3/5 [red]'))
  test('swift live', () => expect(live('swift', "Test Case '-[AppTests.CalcTests testSubs]' failed (0.002 seconds).\n")).toBe(`▶ swift ${SPIN} ✕1 [red]`))
  test('xcodebuild pass', () => expect(done('xcodebuild', xcOk + '\n** TEST SUCCEEDED **\n')).toBe('xcodebuild ✓2/2 [green]'))
  test('xcodebuild fail+retry', () => expect(done('xcodebuild', "Test Case '-[AppTests.CalcTests testA]' failed (0.002 seconds).\nTest Case '-[AppTests.CalcTests testA]' passed (0.001 seconds).\nTest Case '-[AppTests.CalcTests testB]' failed (0.001 seconds).\nTest Case '-[AppTests.CalcTests testC]' skipped (0.000 seconds).\nTest Case '-[AppTests.CalcTests testD]' passed (0.001 seconds).\n\t Executed 5 tests, with 1 test skipped and 2 failures (0 unexpected) in 0.01 (0.02) seconds\n** TEST FAILED **\n")).toBe('xcodebuild ✕1 ⟳1 ⊘1 ✓1/4 [red]'))
  test('xcodebuild build broke', () => expect(done('xcodebuild', 'error: no such module Foo\n** TEST FAILED **\n')).toBe('✗ xcodebuild TEST FAILED [red]'))
})

describe('ctest, mix, dart, flutter', () => {
  test('ctest pass', () => expect(done('ctest', 'Test project /b\n    Start 1: unit_a\n1/2 Test #1: unit_a ...........................   Passed    0.01 sec\n    Start 2: unit_b\n2/2 Test #2: unit_b ...........................   Passed    0.01 sec\n\n100% tests passed, 0 tests failed out of 2\n\nTotal Test time (real) =   0.03 sec\n')).toBe('ctest ✓2/2 [green]'))
  test('ctest fail', () => expect(done('ctest', '1/3 Test #1: a ....   Passed    0.01 sec\n2/3 Test #2: b ....***Failed    0.02 sec\n3/3 Test #3: c ....***Skipped   0.00 sec\n\n67% tests passed, 1 tests failed out of 3\n\nTotal Test time (real) =   0.05 sec\n\nThe following tests did not run:\n\t  3 - c (Skipped)\n\nThe following tests FAILED:\n\t  2 - b (Failed)\n')).toBe('ctest ✕1 ⊘1 ✓1/3 [red]'))
  test('ctest live', () => expect(live('ctest', '    Start 1: a\n 1/45 Test  #1: a ....   Passed    0.01 sec\n 2/45 Test  #2: b ....***Failed    0.02 sec\n')).toBe('▶ ctest █░░░░░░░░░░░ 2/45 ✕1 [red]'))
  test('mix pass', () => expect(done('mix', '......\nFinished in 0.05 seconds (0.03s async, 0.02s sync)\n6 tests, 0 failures\n\nRandomized with seed 1234\n')).toBe('mix ✓6/6 [green]'))
  test('mix fail', () => expect(done('mix', '..F*.\n\n  1) test divides (CalcTest)\n\nFinished in 0.1 seconds (0.05s async, 0.05s sync)\n1 doctest, 45 tests, 2 failures, 3 skipped\n')).toBe('mix ✕2 ⊘3 ✓41/46 [red]'))
  test('mix live', () => expect(live('mix', '..F*.\n')).toBe(`▶ mix ${SPIN} ✕1 ⊘1 [red]`))
  test('dart pass', () => expect(done('dart', '00:01 +12: All tests passed!\n')).toBe('dart ✓12/12 [green]'))
  test('dart fail', () => expect(done('dart', '00:02 +40 ~3 -2: Some tests failed.\n')).toBe('dart ✕2 ⊘3 ✓40/45 [red]'))
  test('dart live', () => expect(live('dart', '00:01 +12 ~1 -1: test/calc_test.dart: divides\n')).toBe(`▶ dart ${SPIN} ✕1 ⊘1 [red]`))
  test('flutter pass', () => expect(done('flutter', '00:03 +7: All tests passed!\n')).toBe('flutter ✓7/7 [green]'))
})

describe('Wrappers: the output names the runner', () => {
  test('npm test -> jest', () => expect(done('npm test', 'PASS src/a.test.js\nTest Suites: 1 passed, 1 total\nTests:       26 passed, 26 total\n')).toBe('jest ✓26/26 [green]'))
  test('make test -> go', () => expect(done('make', goV, { ended: true })).toBe('go ⊘1 ✓1/2 [green]'))
  test('tox -> pytest', () => expect(done('tox', '============================= test session starts ==============================\n..\n============================== 2 passed in 0.10s ===============================\n  py311: OK\n')).toBe('pytest ✓2/2 [green]'))
  test('ng test -> karma', () => expect(done('ng', 'Chrome Headless 120.0.0 (Linux x86_64): Executed 3 of 3 SUCCESS (0.1 secs / 0.08 secs)\n')).toBe('karma ✓3/3 [green]'))
  test('artisan -> pest', () => expect(done('artisan', '  Tests:    2 passed (2 assertions)\n  Duration: 0.10s\n')).toBe('pest ✓2/2 [green]'))
  test('wrapper, unknown output', () => expect(done('make', 'all good\n', { ended: true })).toBe('RUNNING'))
  test('wrapper live -> pytest', () => expect(live('yarn test', '============================= test session starts ==============================\n..F. [ 50%]\n')).toBe(`▶ pytest ${SPIN} ✕1 [red]`))
})

describe('Fallbacks', () => {
  test('no summary', () => expect(parse({ ...base, kind: 'jest' }, 'no summary here').summary).toBeNull())
  test('fallback', () => expect(finished({ ...base, kind: 'jest', summary: 'finished' }, false)).toBe('✓ jest finished'))
  test('stalled', () => expect(finished({ ...base, kind: 'e2e', summary: 'stalled at 3/10' }, true)).toBe('⚠ e2e stalled at 3/10'))
})

describe('shared parsers, by the runner that uses them', () => {
  test('nose2 fail', () => expect(done('nose2', '.F.\n----------------------------------------------------------------------\nRan 3 tests in 0.004s\n\nFAILED (failures=1)\n')).toBe('nose2 ✕1 ✓2/3 [red]'))
  test('nose2 live', () => expect(live('nose2', '.F.s')).toBe(`▶ nose2 ${SPIN} ✕1 ⊘1 [red]`))
  test('rails live', () => expect(live('rails', '# Running:\n\n.F.S\n')).toBe(`▶ rails ${SPIN} ✕1 ⊘1 [red]`))
  test('xcodebuild live', () => expect(live('xcodebuild', "Test Case '-[AppTests.CalcTests testB]' failed (0.001 seconds).\nTest Case '-[AppTests.CalcTests testC]' skipped (0.000 seconds).\n")).toBe(`▶ xcodebuild ${SPIN} ✕1 ⊘1 [red]`))
  test('flutter fail', () => expect(done('flutter', '00:04 +5 -1: Some tests failed.\n')).toBe('flutter ✕1 ✓5/6 [red]'))
  test('flutter live', () => expect(live('flutter', '00:01 +3 -1: test/widget_test.dart: taps\n')).toBe(`▶ flutter ${SPIN} ✕1 [red]`))
})

describe('a log tail', () => {
  // Rows that scrolled past the start of a 64 KiB tail must not lower what was already counted.
  test('counts only grow', () => {
    const r = parse({ ...base, kind: 'pytest', failed: 3, skipped: 2 }, '..F. [ 90%]\n')
    expect([r.failed, r.skipped]).toEqual([3, 2])
  })
  test('ANSI colours and carriage returns are stripped', () =>
    expect(done('jest', '\x1b[1mTests:\x1b[22m       \x1b[1m\x1b[31m1 failed\x1b[39m\x1b[22m, 25 passed, 26 total\r')).toBe('jest ✕1 ✓25/26 [red]'))
})
