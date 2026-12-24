import test from 'node:test'
import assert from 'node:assert/strict'
import {
  type AppState, deltaMs, elapsedMs, emptyState, nextSection, parseState, prevSection,
  remainingMs, reset, serializeState, togglePlay,
} from '../src/timer.ts'

const MIN = 60_000
const T0 = 1_800_000_000_000
const at = (minutes: number) => T0 + minutes * MIN

function ready(...minutes: number[]): AppState {
  return { ...emptyState(), sections: minutes.map((m, i) => ({ name: `${i + 1}장`, minutes: m })) }
}
const started = (...minutes: number[]) => togglePlay(ready(...minutes), at(0))

test('시작 전에는 시간이 흐르지 않는다', () => {
  const s = ready(10, 20)
  assert.equal(elapsedMs(s, at(99)), 0)
  assert.equal(remainingMs(s, at(99)), 30 * MIN)
  assert.equal(deltaMs(s, at(99)), 0)
})

test('시작하면 시각 차이만큼 흐른다', () => {
  const s = started(10, 20)
  assert.equal(s.status, 'running')
  assert.equal(elapsedMs(s, at(7)), 7 * MIN)
  assert.equal(remainingMs(s, at(7)), 23 * MIN)
})

test('일시정지 동안은 멈추고 재개하면 이어진다', () => {
  let s = togglePlay(started(10, 20), at(5))
  assert.equal(s.status, 'paused')
  assert.equal(elapsedMs(s, at(50)), 5 * MIN)
  s = togglePlay(s, at(50))
  assert.equal(s.status, 'running')
  assert.equal(elapsedMs(s, at(52)), 7 * MIN)
})

test('구간이 없으면 시작할 수 없다', () => {
  assert.equal(togglePlay(emptyState(), at(0)).status, 'idle')
})

test('다음·이전 구간으로 옮기고 처음과 끝에서는 그대로다', () => {
  let s = started(10, 10)
  assert.equal(prevSection(s), s)
  s = nextSection(s, at(9))
  assert.deepEqual(s.entries, [0, 9 * MIN])
  assert.equal(nextSection(s, at(12)), s)
  assert.deepEqual(prevSection(s).entries, [0])
})

test('시작 전에는 구간을 옮기지 않는다', () => {
  const s = ready(10, 10)
  assert.equal(nextSection(s, at(3)), s)
  assert.equal(prevSection(s), s)
})

test('일시정지 중에도 구간을 옮길 수 있고 시간은 그대로다', () => {
  let s = togglePlay(started(10, 10), at(8))
  s = nextSection(s, at(30))
  assert.deepEqual(s.entries, [0, 8 * MIN])
  assert.equal(s.status, 'paused')
  assert.equal(elapsedMs(s, at(40)), 8 * MIN)
})

test('구간 예정 시간을 넘기면 넘긴 만큼 늦다', () => {
  const s = started(10, 10)
  assert.equal(deltaMs(s, at(9)), 0)
  assert.equal(deltaMs(s, at(14)), 4 * MIN)
})

test('늦게 들어간 구간은 들어가자마자 늦음이고, 그 구간도 넘기면 더 늦어진다', () => {
  const s = nextSection(started(10, 10, 10), at(14))
  assert.equal(deltaMs(s, at(14)), 4 * MIN)
  assert.equal(deltaMs(s, at(19)), 4 * MIN)
  assert.equal(deltaMs(s, at(26)), 6 * MIN)
})

test('일찍 들어가면 빠름이고, 번 시간을 다 쓰면 줄어든다', () => {
  const s = nextSection(started(10, 10), at(7))
  assert.equal(deltaMs(s, at(7)), -3 * MIN)
  assert.equal(deltaMs(s, at(16)), -3 * MIN)
  assert.equal(deltaMs(s, at(19)), -1 * MIN)
  assert.equal(deltaMs(s, at(22)), 2 * MIN)
})

test('잘못 넘겼다가 돌아와도 원래 진도가 남는다', () => {
  const before = nextSection(started(10, 10, 10), at(14))
  const after = prevSection(nextSection(before, at(16)))
  assert.deepEqual(after, before)
  assert.equal(deltaMs(after, at(17)), 4 * MIN)
})

test('전체 예정 시간을 넘기면 남은 시간이 음수로 계속 간다', () => {
  const s = nextSection(started(10, 10), at(10))
  assert.equal(remainingMs(s, at(20)), 0)
  assert.equal(remainingMs(s, at(27)), -7 * MIN)
  assert.equal(deltaMs(s, at(27)), 7 * MIN)
})

test('처음부터는 구간만 남기고 진행을 지운다', () => {
  const s = reset(nextSection(started(10, 10), at(3)))
  assert.deepEqual(s, ready(10, 10))
})

test('저장 후 복원하면 앱이 멈춘 동안의 시간도 흐른다', () => {
  const s = nextSection(started(10, 20), at(9))
  const restored = parseState(serializeState(s))
  assert.deepEqual(restored, s)
  assert.equal(elapsedMs(restored, at(21)), 21 * MIN)
})

test('일시정지 상태로 저장하면 복원해도 흐르지 않는다', () => {
  const s = togglePlay(started(10, 20), at(9))
  assert.equal(elapsedMs(parseState(serializeState(s)), at(500)), 9 * MIN)
})

test('비었거나 깨진 저장값은 빈 상태로 연다', () => {
  for (const raw of ['', 'null', '{', '[]', '{"sections":3}', '{"sections":[{"name":1}]}']) {
    assert.deepEqual(parseState(raw), emptyState(), raw)
  }
})

test('진행 기록만 깨졌으면 구간은 살린다', () => {
  const s = started(10, 20)
  for (const broken of [
    { entries: [] }, { entries: [0, 1, 2] }, { status: 'x' }, { runningSince: null }, { accumulatedMs: -1 },
  ]) {
    assert.deepEqual(parseState(JSON.stringify({ ...s, ...broken })), ready(10, 20), JSON.stringify(broken))
  }
})

test('폰 시계가 뒤로 가도 지난 시간이 음수가 되지 않는다', () => {
  const s = started(10)
  assert.equal(elapsedMs(s, at(-5)), 0)
  assert.equal(togglePlay(s, at(-5)).accumulatedMs, 0)
})
