import assert from 'node:assert/strict'
import test from 'node:test'
import { act, elapsed, idle, parseState, phase, PRESETS, segments, stateText, totalMs } from '../src/timer.ts'
import { clock, glassesView } from '../src/view.ts'

test('마지막 세트 뒤에는 쉬지 않고, 휴식만 재는 것은 한 구간', () => {
  const tabata = segments(PRESETS[0])
  assert.equal(tabata.length, 1 + 8 + 7)
  assert.equal(totalMs(tabata), (5 + 8 * 20 + 7 * 10) * 1000)
  assert.deepEqual(segments(PRESETS[5]), [{ kind: 'rest', ms: 90_000, set: 1 }])
})

test('밀어서 고르고 누르면 시작, 멈춘 동안에는 시간이 가지 않는다', () => {
  let s = act(idle(0), 'prev', 0)
  assert.equal(s.preset, PRESETS.length - 1)
  s = act(act(s, 'next', 0), 'tap', 1000)
  assert.equal(phase(s, 2000), 'running')
  s = act(s, 'tap', 4000)
  assert.equal(phase(s, 60_000), 'paused')
  assert.equal(elapsed(s, 60_000), 3000)
  assert.equal(act(s, 'tap', 60_000).startedAt, 60_000)
  assert.equal(phase(act(s, 'next', 60_000), 60_000), 'idle')
})

test('시작과 같은 순간에 멈춰도 처음 화면으로 돌아가지 않는다', () => {
  const s = act(act(idle(0), 'tap', 5), 'tap', 5)
  assert.equal(phase(s, 5), 'paused')
})

test('운동 중에 밀면 앞뒤 구간으로 간다', () => {
  let s = act(idle(0), 'tap', 0)
  s = act(s, 'next', 1000)
  assert.equal(elapsed(s, 1000), 5000)
  assert.equal(elapsed(act(s, 'prev', 6000), 6000), 5000)
  assert.equal(elapsed(act(s, 'prev', 1500), 1500), 0)
})

test('안경 글과 끝', () => {
  const s = act(idle(0), 'tap', 0)
  const view = glassesView(s, 8000)
  assert.equal(view.status, '타바타 · 1/8 세트')
  assert.equal(view.body.split('\n')[0], '운동 17초')
  assert.equal(view.body.split('\n')[2], '다음: 휴식 10초')
  assert.equal(phase(s, 235_000), 'finished')
  assert.equal(glassesView(s, 235_000).body.split('\n')[0], '끝났습니다')
  assert.deepEqual(act(s, 'tap', 300_000), idle(0))
  assert.equal(clock(90_000), '1분 30초')
})

test('다시 켜도 운동이 이어지고, 오래전에 끝난 것은 잊는다', () => {
  const running = act(idle(2), 'tap', 1000)
  assert.deepEqual(parseState(stateText(running), 60_000), running)
  assert.equal(elapsed(parseState(stateText(running), 61_000), 61_000), 60_000)
  const paused = act(running, 'tap', 9000)
  assert.deepEqual(parseState(stateText(paused), 9_000_000), paused)
  assert.deepEqual(parseState(stateText(running), 3 * 3600_000), idle(2))
  assert.deepEqual(parseState(PRESETS[3].id, 0), idle(3))
  assert.deepEqual(parseState('{"id":"없음","done":"x"}', 0), idle(0))
})
