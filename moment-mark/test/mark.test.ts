import assert from 'node:assert/strict'
import test from 'node:test'
import { add, copyText, counts, cycle, emptyState, MAX_MARKS, parseState, tap, UNDO } from '../src/mark.ts'
import { AWAKE_MS, glassesView } from '../src/view.ts'

const AT = new Date(2027, 0, 1, 14, 32).getTime()

test('누르면 고른 종류를 남기고, 지우기를 고르고 누르면 마지막 것을 지운다', () => {
  let s = tap(emptyState(), AT)
  s = tap(cycle(s, 1), AT + 1000)
  assert.deepEqual(counts(s), [1, 1, 0])
  s = cycle(cycle(s, 1), 1)
  assert.equal(s.pick, UNDO)
  s = tap(s, AT + 2000)
  assert.deepEqual(counts(s), [1, 0, 0])
  assert.equal(s.pick, 0)
  assert.equal(cycle(s, -1).pick, UNDO)
  assert.equal(copyText(s), '1/1 14:32 질문')
})

test('저장한 것을 다시 읽고, 깨진 값은 버리며, 500개를 넘기지 않는다', () => {
  assert.deepEqual(parseState(''), emptyState())
  assert.deepEqual(parseState('{'), emptyState())
  assert.deepEqual(parseState('{"marks":[{"at":1,"kind":9},{"at":2,"kind":1}],"pick":7}'), { marks: [{ at: 2, kind: 1 }], pick: 0 })
  let s = emptyState()
  for (let i = 0; i <= MAX_MARKS; i++) s = add(s, 0, i)
  assert.equal(s.marks.length, MAX_MARKS)
  assert.equal(s.marks[0].at, 1)
})

test('안경은 조작이 없으면 비운다', () => {
  const s = add(emptyState(), 0, AT)
  assert.equal(glassesView(s, AT, AT, '').body, '누르면 남김 · 질문')
  assert.equal(glassesView(s, AT, AT, '').note, '질문 1 · 중요 0 · 고칠 것 0')
  assert.deepEqual(glassesView(s, AT + AWAKE_MS, AT, '14:32 질문 남김'), { title: ' ', body: ' ', note: ' ' })
})
