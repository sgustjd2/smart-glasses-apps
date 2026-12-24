import test from 'node:test'
import assert from 'node:assert/strict'
import { evenHubEventFromJson, EventSourceType } from '@evenrealities/even_hub_sdk'
import { actionOf } from '../src/input.ts'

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
