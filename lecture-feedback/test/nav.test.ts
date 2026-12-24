import test from 'node:test'
import assert from 'node:assert/strict'
import type { HostQuestion } from '../shared/protocol.ts'
import { CONFIRM_GUARD_MS, CONFIRM_TIMEOUT_MS, DOUBLE_TAP_MS } from '../src/device.ts'
import { createStepper, HOME, type Nav, settle, step } from '../src/nav.ts'

const T = 1_800_000_000_000
const q = (id: number, extra: Partial<HostQuestion> = {}): HostQuestion => ({ id, text: `질문 ${id}`, done: false, hidden: false, ...extra })
const three = [q(1), q(2), q(5)]
const at = (id: number): Nav => ({ at: 'question', id })
const confirm = (id: number): Nav => ({ at: 'confirm', id, since: T })

test('요약: 누르면 가장 오래된 질문, 두 번 누르면 종료, 밀기는 무시', () => {
  assert.deepEqual(step(HOME, 'tap', three, true, T), { nav: at(1) })
  assert.deepEqual(step(HOME, 'tap', [], true, T), { nav: HOME })
  assert.deepEqual(step(HOME, 'exit', three, true, T), { nav: HOME, exit: true })
  assert.deepEqual(step(HOME, 'next', three, true, T), { nav: HOME })
})

test('밀어서 넘기고, 끝에서는 멈춘다', () => {
  assert.deepEqual(step(at(1), 'next', three, true, T).nav, at(2))
  assert.deepEqual(step(at(2), 'next', three, true, T).nav, at(5))
  assert.deepEqual(step(at(5), 'next', three, true, T).nav, at(5))
  assert.deepEqual(step(at(2), 'prev', three, true, T).nav, at(1))
  assert.deepEqual(step(at(1), 'prev', three, true, T).nav, at(1))
  assert.deepEqual(step(at(2), 'exit', three, true, T), { nav: HOME }, '질문에서 두 번 누르면 종료가 아니라 요약')
})

test('가린 질문과 답변한 질문은 건너뛴다', () => {
  const list = [q(1), q(2, { hidden: true }), q(3, { done: true }), q(4)]
  assert.deepEqual(step(at(1), 'next', list, true, T).nav, at(4))
  assert.deepEqual(step(HOME, 'tap', [q(1, { done: true })], true, T).nav, HOME)
})

test('답변 완료는 두 번 눌러야 하고, 바로 이어진 누르기는 무시한다', () => {
  const asked = step(at(2), 'tap', three, true, T)
  assert.deepEqual(asked, { nav: confirm(2) })
  assert.deepEqual(step(asked.nav, 'tap', three, true, T + CONFIRM_GUARD_MS - 1), { nav: confirm(2) })
  assert.deepEqual(step(asked.nav, 'tap', three, true, T + CONFIRM_GUARD_MS), { nav: at(5), done: 2 })
})

test('완료한 뒤에는 다음, 없으면 앞, 그것도 없으면 요약', () => {
  const later = T + 1000
  assert.deepEqual(step(confirm(5), 'tap', three, true, later), { nav: at(2), done: 5 })
  assert.deepEqual(step(confirm(1), 'tap', [q(1)], true, later), { nav: HOME, done: 1 })
})

test('완료 확인은 밀기, 두 번 누르기, 시간, 끊김으로 취소된다', () => {
  for (const action of ['next', 'prev', 'exit'] as const) assert.deepEqual(step(confirm(2), action, three, true, T), { nav: at(2) })
  assert.deepEqual(settle(confirm(2), three, true, T + CONFIRM_TIMEOUT_MS - 1), confirm(2))
  assert.deepEqual(settle(confirm(2), three, true, T + CONFIRM_TIMEOUT_MS), at(2))
  assert.deepEqual(settle(confirm(2), three, false, T), at(2))
  assert.deepEqual(step(confirm(2), 'tap', three, false, T + 1000), { nav: at(2) }, '끊긴 동안은 완료하지 않는다')
  assert.deepEqual(step(at(2), 'tap', three, false, T), { nav: at(2) })
})

test('새 질문이 와도 보던 질문과 확인이 그대로다', () => {
  const more = [...three, q(6), q(7)]
  assert.deepEqual(settle(at(2), more, true, T), at(2))
  assert.deepEqual(settle(confirm(2), more, true, T + 1000), confirm(2))
})

test('보던 질문을 폰에서 치우면 완료할 수 없고, 밀면 가까운 질문으로 간다', () => {
  const list = [q(1), q(2, { hidden: true }), q(5)]
  assert.deepEqual(settle(confirm(2), list, true, T), at(2))
  assert.deepEqual(step(at(2), 'tap', list, true, T).nav, at(2))
  assert.deepEqual(step(confirm(2), 'tap', list, true, T + 1000), { nav: at(2) })
  assert.deepEqual(step(at(2), 'next', list, true, T).nav, at(5))
  assert.deepEqual(step(at(2), 'prev', list, true, T).nav, at(1))
  assert.deepEqual(step(at(9), 'next', list, true, T).nav, at(5))
  assert.deepEqual(step(at(2), 'next', [], true, T).nav, HOME)
})

test('두 번 누르기 앞에 누르기가 먼저 와도 요약에서는 종료된다', () => {
  const go = createStepper()
  const opened = go(HOME, 'tap', three, true, T)
  assert.deepEqual(opened.nav, at(1))
  assert.deepEqual(go(opened.nav, 'exit', three, true, T + DOUBLE_TAP_MS - 1), { nav: HOME, exit: true })
  const again = go(HOME, 'tap', three, true, T + 5000)
  assert.deepEqual(go(again.nav, 'exit', three, true, T + 5000 + DOUBLE_TAP_MS), { nav: HOME }, '읽다가 두 번 누르면 요약')
  // 질문에서 누르기가 먼저 와도 확인만 떴다 사라지고 요약으로 간다.
  const asked = go(at(2), 'tap', three, true, T + 9000)
  assert.deepEqual(go(asked.nav, 'exit', three, true, T + 9100), { nav: HOME })
})
