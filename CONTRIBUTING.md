# Contributing

## Run it locally

```bash
claude --plugin-dir .
```

This loads the mod from this folder for one session. Run a test command in it (`npx jest`, `pytest`, ...) and watch the row above the prompt. Loading the mod also writes `.claude-plugin/types/`, which `tsc` needs.

## Check your change

```bash
claude plugin validate --strict .   # manifest, hooks module, and a type-check of hooks/ and tests/
tsc -p .                            # full type-check; needs .claude-plugin/types/ from a local session
claude plugin test .                # every tests/*.test.ts
```

CI runs `validate --strict` and `test` on every pull request. Neither needs a Claude login or network access.

## Add a test runner

1. Get real output from the runner: a passing run, a failing run (with skipped tests if it has them), and a run cut off part way.
2. Add those samples to `tests/parse.test.ts` as a new `describe` block, plus its commands to `tests/commands.test.ts`. Run `claude plugin test .` and watch them fail.
3. Add the runner to `RUNNERS` in `hooks/register.tsx`: `cmd`, `sig` (output that names it), `end` (the closing summary) and `live` if it prints progress.
4. Add a row to the README's runner table, and raise the "and N more runners" count in `.claude-plugin/plugin.json`'s `description`.

## Commits and pull requests

- One change per pull request, on a branch off `main`.
- Commit messages: a short summary line in the imperative ("Add sbt support"), a blank line, then why.
- Fill in every section of the pull request template. The testing section names the runner and pastes the sample output you tested with. A check fails the PR when a required section is missing or empty.
- Don't bump the version in `plugin.json`; releases are cut separately.
