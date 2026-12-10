import { describe, expect, test } from 'claude-code/testing'
import { kindOf, redirectOf } from '../hooks/register'

// [command, the runner or wrapper it starts, or null when it starts none]
const COMMANDS: [string, string | null][] = [
  ['SP=/tmp/s; L=$SP/pw.log; cd /p/tests/e2e && (npx playwright test --reporter=line > $L 2>&1 &)', 'e2e'],
  ['CI=true npx craco test --watchAll=false', 'jest'],
  ['cd src/backend && .venv/bin/python -m pytest tests/x.py -q', 'pytest'],
  ['uv run pytest -x', 'pytest'],
  ['pnpm exec vitest run', 'vitest'],
  ['npx mocha', 'mocha'],
  ['npx ava --verbose', 'ava'],
  ['node --test test/', 'node'],
  ['npx tape test/*.js', 'tap'],
  ['bun test', 'bun'],
  ['deno test -A', 'deno'],
  ['npx cypress run --browser chrome', 'cypress'],
  ['npx karma start --single-run', 'karma'],
  ['npx jasmine', 'jasmine'],
  ['python3 -m unittest discover -s tests', 'unittest'],
  ['python manage.py test app', 'django'],
  ['nose2 -v', 'nose2'],
  ['go test ./... -v', 'go'],
  ['go test -json ./...', 'go'],
  ['gotestsum --format pkgname', 'go'],
  ['cargo test --workspace', 'cargo'],
  ['cargo +nightly nextest run', 'nextest'],
  ['bundle exec rspec spec/models', 'rspec'],
  ['bin/rails test', 'rails'],
  ['bundle exec rake test', 'minitest'],
  ['ruby -Itest test/calc_test.rb', 'minitest'],
  ['vendor/bin/phpunit', 'phpunit'],
  ['php vendor/bin/phpunit --testdox', 'phpunit'],
  ['./vendor/bin/pest', 'pest'],
  ['dotnet test App.sln', 'dotnet'],
  ['./gradlew :app:test', 'gradle'],
  ['gradle check', 'gradle'],
  ['./mvnw -q test', 'mvn'],
  ['mvn -B verify', 'mvn'],
  ['sbt clean test', 'sbt'],
  ['swift test --parallel', 'swift'],
  ["xcodebuild -scheme App -destination 'platform=iOS Simulator,name=iPhone 15' test", 'xcodebuild'],
  ['cmake --build build && ctest --test-dir build', 'ctest'],
  ['MIX_ENV=test mix test', 'mix'],
  ['dart test', 'dart'],
  ['flutter test', 'flutter'],
  ['npm test', 'npm test'],
  ['yarn test:unit', 'yarn test:unit'],
  ['pnpm run test', 'pnpm run test'],
  ['bun run test', 'bun run test'],
  ['make -C src test', 'make'],
  ['tox -e py311', 'tox'],
  ['nox -s tests', 'nox'],
  ['just test', 'just'],
  ['ng test --watch=false', 'ng'],
  ['php artisan test', 'artisan'],
  ['grep -r pytest .', null],
  ['cat jest.config.js', null],
  ['brew tap foo/bar', null],
  ['git commit -m "fix pytest run"', null],
  ['npm install', null],
  ['npm run build', null],
  ['cargo build', null],
  ['make build', null],
  ['xcodebuild -scheme App build', null],
  ['npx react-scripts test --watchAll=false', 'jest'],
  ['make check', 'make'],
  ['npm run test:e2e && echo ok', 'npm run test:e2e'],
  ['pnpm test', 'pnpm test'],
]

// [command, the log it redirects to, or null]
const REDIRECTS: [string, string | null][] = [
  ['SP=/private/tmp/x/scratchpad; L=$SP/pw-diag.log; cd /p/tests/e2e && (npx playwright test --reporter=line > $L 2>&1 & echo started)', '/private/tmp/x/scratchpad/pw-diag.log'],
  ['L="${SP}/a.log"; SP=/tmp/s; npx jest > ${L} 2>&1', '/tmp/s/a.log'],
  ['cd /p && npx playwright test > run.log 2>&1', 'run.log'],
  ['npx playwright test > /dev/null 2>&1', null],
  ['npx playwright test > $UNSET 2>&1', null],
  ['npx jest 2>&1 | tee out.txt', null],
  ['L=/tmp/a.out; cargo test >"$L" 2>&1', '/tmp/a.out'],
]

describe('kindOf', () => {
  for (const [cmd, want] of COMMANDS) test(cmd, () => expect(kindOf(cmd)).toBe(want))
})

describe('redirectOf', () => {
  for (const [cmd, want] of REDIRECTS) test(cmd, () => expect(redirectOf(cmd)).toBe(want))
})
