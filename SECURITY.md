# Security policy

## Supported versions

Only the latest version on `main` gets fixes.

## Reporting a vulnerability

Report it privately: on this repository's **Security** tab, choose **Report a vulnerability**. Please don't open a public issue for it.

Include what you found, how to reproduce it, and the Claude Code version.

## What the mod can reach

This helps you judge whether something is in scope:

- It reads the text of each Bash command Claude runs, to tell whether it starts a test runner.
- It reads the last 64 KiB of a run's log: the file the command redirects to (`> file.log|.txt|.out`) or the background task's output file.
- It keeps its list of runs in Claude Code's session state and draws one row above the prompt.
- It makes no network requests, runs no commands and writes no files.
