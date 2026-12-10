# testpulse

A Claude Code mod (`hooks/register.tsx`) that turns test-runner output into progress rows above the prompt.

## Commands

```bash
claude plugin test .                         # all tests (under a second)
claude plugin test . 2>&1 | sed -n '/^tests\/row.test.ts:/,/^$/p'   # one file's results; the CLI has no per-file run
claude plugin validate --strict .            # manifest, hooks, and a type-check of hooks/ and tests/ (what CI runs)
tsc -p .                                     # full type-check; needs .claude-plugin/types/, written when a session loads the mod
claude --plugin-dir .                        # load this copy in a session to try it
```

## Rules

- No real API calls: no Anthropic or other paid API, in code, tests or CI. Tests feed sample output strings to `parse`; CI runs with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` and no secrets.
- Don't edit `.claude-plugin/types/`. The engine rewrites it on every load and it is gitignored, so edits vanish. Declare the mod's own types in `types/index.d.ts`.
- Keep the runner list in three places in step: `RUNNERS` in `hooks/register.tsx`, the README table, and the "and N more runners" count in `.claude-plugin/plugin.json`'s `description`. Users read the last two to decide whether to install it.
- A parser change comes with a sample-output test in `tests/parse.test.ts` (finished and still running) that fails without the change.
- Import the mod from tests as `'../hooks/register'`, without `.tsx`; with the suffix, `validate` warns, and the `--strict` CI run fails.

## Things that bite

- Hot reload resets module variables (the `svg` cache) but keeps `$.state`, where the runs list lives. When the `Run` type in `types/index.d.ts` changes, bump the atom's `shape: 'runs-N'` in `register.tsx`, or the new code reads runs the old code wrote.
- Foreground and background runs end differently. Foreground: the `tool.call` hook parses the whole output once with `ended = true`. Background: the 2 s poll parses a log tail with `complete = false`, so a runner's `end` must return `null` until it sees a closing line. Otherwise a background run shows as finished mid-run. Runners with no closing line (go, cargo, dotnet, XCTest) end through `settle` after the log rests for 20 s. Test both paths with `done(kind, text, { ended: true })` and `done(kind, text)`.
- Background runs are read from the command's `> file.log|.txt|.out` redirect (`redirectOf`), else the task's output file. Piping through `tee` is not followed. Only the last 64 KiB is read, so rows scroll off. `end` must read the runner's summary line, not count rows, and live counts only ever grow.
- This file lives at `.claude/CLAUDE.md`, not the repo root. A root `CLAUDE.md` is a validate warning (a plugin doesn't ship it as context), which fails the `--strict` CI run.
- A runner's `cmd` must match in command position (`at(...)`), so `grep pytest` or `cat jest.config.js` doesn't start a row. Add a `null` case to `tests/commands.test.ts` for any near miss.

## Ask first

- Version bumps in `plugin.json`, git tags and releases.
- GitHub settings: branch protection, rulesets, required checks.
- Any new dependency, including dev-only ones.

## Keeping this file useful

When Claude gets something wrong here twice, add one checkable line to this file. Personal notes go in `CLAUDE.local.md`, which is gitignored.
