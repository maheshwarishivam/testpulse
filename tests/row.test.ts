import { describe, expect, test } from 'claude-code/testing'
import { colour, finished, marks, running } from '../hooks/register'
import { base } from './helpers'

describe('colour', () => {
  test('green when nothing failed or was flaky', () => expect(colour({ ...base, skipped: 3 })).toBe('green'))
  test('yellow when something was flaky', () => expect(colour({ ...base, flaky: 1 })).toBe('yellow'))
  test('red when something failed', () => expect(colour({ ...base, failed: 1 })).toBe('red'))
  test('a failure beats a flaky test', () => expect(colour({ ...base, failed: 1, flaky: 2 })).toBe('red'))
})

describe('marks', () => {
  test('none when every count is 0', () => expect(marks(base)).toBe(''))
  test('failed, flaky, skipped in that order, each only above 0', () => expect(marks({ ...base, failed: 1, skipped: 3 })).toBe('✕1 ⊘3'))
})

describe('finished', () => {
  const r = { ...base, kind: 'jest', passed: 24, total: 26, failed: 1, skipped: 1, summary: '24 passed' }
  test('counts', () => expect(finished(r, false)).toBe('jest ✕1 ⊘1 ✓24/26'))
  test('the runner’s own words when it printed no counts', () => expect(finished({ ...base, kind: 'gradle', summary: 'BUILD FAILED', failed: 1 }, false)).toBe('✗ gradle BUILD FAILED'))
  test('stalled wins over counts', () => expect(finished({ ...r, summary: 'stalled at 3/10' }, true)).toBe('⚠ jest stalled at 3/10'))
})

describe('running', () => {
  test('a bar when the runner printed its total', () => expect(running({ ...base, kind: 'e2e', done: 380, total: 760 }, 0).text).toBe('▶ e2e ██████░░░░░░ 380/760'))
  test('a full bar at the end', () => expect(running({ ...base, kind: 'e2e', done: 760, total: 760 }, 0).text).toBe('▶ e2e ████████████ 760/760'))
  test('a block that moves every 2 s without a total', () => {
    expect(running({ ...base, kind: 'jest' }, 0).text).toBe('▶ jest ███░░░░░░░░░')
    expect(running({ ...base, kind: 'jest' }, 4).text).toBe('▶ jest ░░███░░░░░░░')
  })
  test('marks ride alongside', () => expect(running({ ...base, kind: 'go', failed: 2 }, 0).marks).toBe('✕2'))
})
