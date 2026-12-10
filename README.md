<p align="center">
  <img src=".claude-plugin/icon.svg" alt="testpulse logo: two progress bars over a pass tick and a fail cross" width="96" height="96">
</p>

# testpulse

A Claude Code mod that shows test runs in one row just above the prompt, while they run and for 10 minutes after they finish.

```
▤ ▶ e2e █████░░░░░░░ 300/760 ✕2 4m 12s │ jest ✓26/26 5s │ pytest ✕1 ⊘2 ✓40/43 2s ⌫
```

## Screenshots

Terminal: a Playwright run in the background alongside Jest, pytest, go test, cargo test and RSpec; then ⌫ clears the row and Gradle, `dotnet test`, PHPUnit, `mix test`, `swift test` and `flutter test` run.

![The testpulse row in a dark terminal: progress bars fill for Playwright and PHPUnit, then each run settles into green, yellow or red pass counts](assets/demo-terminal.gif)

Desktop app, same runs:

![The same testpulse row in the light desktop app, with the SVG icon at its start](assets/demo-desktop.gif)

These are drawn from the mod's own output, not screen recordings. A test drives the real hooks (the Bash tool call, the 2 s log poll, the parser and the row's render) through Claude Code's plugin test kit on each surface, and each frame's row is painted as an image.

## What it tracks

Bash commands that Claude runs, in any project, that start a test runner. The runner is recognised in command position (at the start, after `&&`, `;` or `|`, or behind `npx`, `pnpm exec`, `uv run`, `python -m`, `bundle exec`, `php` and env vars), so `grep pytest` or `cat jest.config.js` is not taken for a run. The row is labelled with the runner's own name.

| Label | Command | Summary read | Live while running |
|---|---|---|---|
| e2e | `playwright test` (line, list, dot reporters) | `N passed (…)`, `N failed`, `N flaky`, `N skipped`, `N did not run` | `[N/T]` or `Running T tests`; failures, and with the dot reporter flaky and skipped too |
| vitest | `vitest` | `Tests  2 failed \| 40 passed \| 3 skipped (45)` | per-file `(4 tests \| 2 failed)` |
| jest | `jest`, `craco test`, `react-scripts test` | `Tests: 1 failed, 25 passed, 26 total` | none |
| pytest | `pytest` | `3 failed, 40 passed, 2 skipped in 2.1s` | progress dots |
| mocha | `mocha` | `42 passing`, `2 pending`, `3 failing` | numbered failures |
| ava | `ava` | `2 tests passed`, `1 test failed`, `1 known failure` | `✘ [fail]` rows |
| node | `node --test` | `ℹ pass 40` / `# pass 40` | none |
| tap | `tape`, `tap` | `# pass 43`, `# fail 2` | `ok` / `not ok` rows |
| bun | `bun test` | ` 40 pass`, ` 3 fail` … `Ran 46 tests across 5 files` | `(fail)` / `(skip)` rows |
| deno | `deno test` | `FAILED \| 4 passed \| 1 failed \| 2 ignored` | `... FAILED` rows |
| cypress | `cypress run` | the run table's last row | each spec's results box; specs done of total |
| karma | `karma start` | `Executed 45 of 45`, `TOTAL: 2 FAILED, 38 SUCCESS` | `Executed N of T` |
| jasmine | `jasmine` | `45 specs, 2 failures, 3 pending specs` | progress dots |
| unittest, django, nose2 | `python -m unittest`, `manage.py test`, `nose2` | `Ran 9 tests` + `FAILED (failures=1, errors=1, skipped=1)` | dots, or `... FAIL` rows with `-v` |
| go | `go test` (plain, `-v`, `-json`), `gotestsum` | `--- PASS/FAIL/SKIP` rows or `-json` events; gotestsum's `DONE 45 tests, 3 skipped, 2 failures` | failures and skips |
| cargo | `cargo test` | every `test result: ok. 2 passed; 0 failed; 1 ignored` | `... FAILED` rows |
| nextest | `cargo nextest` | `Summary [...] 45 tests run: 43 passed (1 flaky), 2 failed, 3 skipped` | status rows, of `Starting N tests` |
| rspec | `rspec` | `45 examples, 2 failures, 3 pending` | progress dots |
| rails, minitest | `rails test`, `rake test`, `ruby …_test.rb` | `45 runs, 90 assertions, 2 failures, 1 errors, 3 skips` | progress dots |
| phpunit | `phpunit` | `OK (5 tests, …)` or `Tests: 6, Assertions: 10, Failures: 1, Skipped: 1.` | `...F.S  11 / 45 ( 24%)` |
| pest | `pest` | `Tests:  1 failed, 2 skipped, 40 passed (95 assertions)` | `⨯` / `-` rows |
| dotnet | `dotnet test` | `Test summary: total: …` (.NET 9) or each assembly's `Passed!/Failed! - Failed: 2, Passed: 40, Skipped: 3` | `Failed`/`Skipped` rows |
| gradle | `gradle`/`gradlew` with a test or check task | per-test `PASSED/FAILED/SKIPPED` rows, else `45 tests completed, 2 failed`, else `BUILD SUCCESSFUL/FAILED` | `FAILED` rows |
| mvn | `mvn`/`mvnw` test, verify, package, install | Surefire's `Results:` rows (`Tests run: 45, Failures: 2, Errors: 1, Skipped: 3, Flakes: 1`), closed by `BUILD SUCCESS/FAILURE` | per-class rows |
| sbt | `sbt test`, `testOnly` | `Passed:/Failed: Total 45, Failed 2, …`, closed by `Total time` | `*** FAILED ***` rows |
| swift | `swift test` | XCTest's `Test Case … passed/failed` rows plus swift-testing's `Test run with N tests` | failed and skipped cases |
| xcodebuild | `xcodebuild … test` | the same rows, closed by `** TEST SUCCEEDED/FAILED **`; a test that fails then passes on retry is flaky | failed and skipped cases |
| ctest | `ctest` | `95% tests passed, 2 tests failed out of 45` and the skipped list | `N/T Test #…` rows |
| mix | `mix test` | `1 doctest, 45 tests, 2 failures, 3 skipped` | progress dots |
| dart, flutter | `dart test`, `flutter test` | `00:02 +40 ~3 -2: Some tests failed.` | the latest `+N ~S -F` line |

Wrappers are recognised by command and named by their output: `npm test`, `npm run test:*`, `yarn test`, `pnpm test`, `bun run test`, `make test|check`, `just test`, `tox`, `nox`, `ng test` and `php artisan test`. Until the output shows a runner from the table, the row carries the wrapper's name.

Foreground runs are read from their output (stdout and stderr, and the log when the command redirects to one). Background runs are read from their log: the `> file.log|.txt|.out` redirect (shell variables like `> $L` are expanded), or else the background task's output file. A few runners print no closing line (go test, cargo test, dotnet test without .NET 9's summary, XCTest alone): a background run of one of them counts as finished once its log has rested on a per-package result for 20 seconds.

## Symbols

- `✓P/T`: passed out of total, where T is passed + failed + flaky + skipped
- `✕`: failed (pytest and unittest errors, cancelled and timed-out tests count here)
- `⟳`: flaky (Playwright flaky, pytest reruns, nextest flaky, Surefire flakes, an Xcode retry that passed)
- `⊘`: skipped (todo, pending, ignored, excluded, xfail and "did not run" count here)

Each of `✕`, `⟳` and `⊘` shows only when its count is above 0. A finished run is red if anything failed, yellow if anything was flaky, and green otherwise. When a runner printed no counts (go test without `-v`, a Gradle or Maven build with no test summary, a build that failed before its tests), the row shows its own words instead, as `✓ go packages: 3 ok`. A run whose log has not changed for 5 minutes is shown as `⚠ stalled at N/T`.

While a run is going, only counts its output already shows appear, after the bar (or a moving block when the runner prints no total).

## The row

- **Icon.** The row starts with the mod's icon, one text line high. The desktop app, VS Code and the mobile app draw `.claude-plugin/icon.svg`. The terminal draws `assets/row-icon.png` (a 64 px render of the same SVG) where it can show pictures (kitty, Ghostty, iTerm2 3.5+ under fullscreen rendering), and the `▤` glyph elsewhere.
- **Clear.** `⌫` at the end of the row removes finished runs. Its accessible name is "Clear finished runs"; it shows once a run has finished.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install testpulse --marketplace maheshwarishivam/testpulse
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```bash
claude plugin install testpulse --marketplace maheshwarishivam/testpulse
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `maheshwarishivam/testpulse`, then Add plugin.

To try a local copy instead: `claude --plugin-dir <this folder>`.

## Update

Claude Code doesn't update plugins from this marketplace on its own until you turn on auto-update for it. It's off by default for every marketplace except Anthropic's. To turn it on, at the prompt of a Claude Code terminal session run `/plugin`, then open Marketplaces, choose testpulse and turn on auto-update. New versions then install in the background, and Claude Code tells you to run `/reload-plugins` to start using them.

To update by hand, from a shell:

```bash
claude plugin update testpulse@testpulse
```

Then run `/reload-plugins` in any open session, or start a new one. [Releases](https://github.com/maheshwarishivam/testpulse/releases) lists what changed in each version.

## Uninstall

At the prompt of a Claude Code terminal session:

```
/plugin uninstall testpulse
```

From a shell, also removing the marketplace if you no longer want it:

```bash
claude plugin uninstall testpulse
claude plugin marketplace remove testpulse
```

In the desktop app, open the same Plugins list you installed it from and remove testpulse there. The mod keeps no files of its own; its rows last only for the session.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
