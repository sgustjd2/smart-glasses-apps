import test from 'node:test'
import assert from 'node:assert/strict'
import { evenHubEventFromJson, EventSourceType } from '@evenrealities/even_hub_sdk'
import { SWIPE_GAP_MS, TAP_GUARD_MS } from '../src/device.ts'
import { actionOf, createInputFilter } from '../src/input.ts'

// 호스트가 보내는 원본 JSON을 SDK 파서에 넣어, 실제로 앱이 받는 모양으로 시험한다.
const receive = (type: string, jsonData: Record<string, unknown>) => evenHubEventFromJson({ type, jsonData })

const sources: [string, number | undefined][] = [
  ['반지', EventSourceType.TOUCH_EVENT_FROM_RING],
  ['안경 오른쪽', EventSourceType.TOUCH_EVENT_FROM_GLASSES_R],
  ['안경 왼쪽', EventSourceType.TOUCH_EVENT_FROM_GLASSES_L],
  ['값 없음', undefined],
]

for (const [name, eventSource] of sources) {
  test(`${name}: 누르기·밀기·두 번 누르기를 똑같이 처리한다`, () => {
    const source = eventSource === undefined ? {} : { eventSource }
    assert.equal(receive('sysEvent', source).sysEvent?.eventSource, eventSource)
    for (const type of ['sysEvent', 'textEvent']) {
      assert.equal(actionOf(receive(type, source)), 'toggle')
      assert.equal(actionOf(receive(type, { ...source, eventType: 0 })), 'toggle')
      assert.equal(actionOf(receive(type, { ...source, eventType: 2 })), 'next')
      assert.equal(actionOf(receive(type, { ...source, eventType: 1 })), 'prev')
      assert.equal(actionOf(receive(type, { ...source, eventType: 3 })), 'exit')
    }
  })
}

test('길게 누르기와 다른 종류의 이벤트는 무시한다', () => {
  assert.equal(actionOf(receive('sysEvent', { eventType: 9, eventSource: 2 })), null)
  assert.equal(actionOf(receive('sysEvent', { eventType: 10, eventSource: 2 })), null)
  assert.equal(actionOf(receive('listEvent', {})), null)
  assert.equal(actionOf({}), null)
})

const T = 1_800_000_000_000

test('밀기 직후의 누르기는 무시하고, 충분히 지난 누르기는 처리한다', () => {
  const accept = createInputFilter()
  assert.equal(accept('toggle', T), true)
  assert.equal(accept('next', T + 1000), true)
  assert.equal(accept('toggle', T + 1000), false)
  assert.equal(accept('toggle', T + 1000 + TAP_GUARD_MS - 1), false)
  assert.equal(accept('toggle', T + 1000 + TAP_GUARD_MS), true)
  assert.equal(accept('toggle', T + 1001 + TAP_GUARD_MS), true)
})

test('연속으로 밀면 마지막 밀기부터 다시 센다', () => {
  const accept = createInputFilter()
  assert.equal(accept('next', T), true)
  assert.equal(accept('prev', T + 1000), true)
  assert.equal(accept('toggle', T + TAP_GUARD_MS), false)
  // 겹쳐서 버린 밀기도 손가락이 움직인 것이므로 센다.
  assert.equal(accept('prev', T + 1400), false)
  assert.equal(accept('toggle', T + 1000 + TAP_GUARD_MS), false)
  assert.equal(accept('toggle', T + 1400 + TAP_GUARD_MS), true)
})

test('무시한 누르기는 대기 시간을 늘리지 않는다', () => {
  const accept = createInputFilter()
  accept('next', T)
  assert.equal(accept('toggle', T + TAP_GUARD_MS - 100), false)
  assert.equal(accept('toggle', T + TAP_GUARD_MS), true)
})

test('밀기 직후에도 종료와 화면 복귀는 처리한다', () => {
  const accept = createInputFilter()
  accept('next', T)
  assert.equal(accept('exit', T + 10), true)
  assert.equal(accept('refresh', T + 10), true)
})

test('겹친 밀기는 한 번만 처리한다', () => {
  const accept = createInputFilter()
  assert.equal(accept('next', T), true)
  assert.equal(accept('next', T + SWIPE_GAP_MS - 1), false)
  assert.equal(accept('next', T + 2 * SWIPE_GAP_MS), true)
})
