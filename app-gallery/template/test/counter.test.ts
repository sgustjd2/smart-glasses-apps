import assert from 'node:assert/strict'
import test from 'node:test'
import { next, screenText } from '../src/counter.ts'

test('누르면 늘고, 0 아래로는 내려가지 않는다', () => {
  assert.equal(next(1, 'tap'), 2)
  assert.equal(next(0, 'down'), 0)
  assert.equal(next(5, 'up'), 0)
  assert.match(screenText(3), /횟수 3/)
})
