// @vitest-environment jsdom
import { evenHubEventFromJson } from '@evenrealities/even_hub_sdk'
import { describe, expect, test } from 'vitest'
import { actionOf } from '../src/input'
import { Prompter } from '../src/prompter'

const SOURCES = [['반지', 2], ['안경 오른쪽', 1], ['안경 왼쪽', 3], ['값 없음', undefined]] as const
// 폰 앱이 보내는 JSON을 SDK의 실제 해석기로 바꾼다.
const from = (type: 'sysEvent' | 'textEvent', eventType?: number, eventSource?: number) =>
  evenHubEventFromJson({ type, jsonData: { ...(eventType !== undefined && { eventType }), ...(eventSource !== undefined && { eventSource }) } })

describe.each(SOURCES)('%s 조작', (_, source) => {
  test.each([
    ['누르기(값이 비어서 옴)', undefined, 'toggle'], ['누르기', 0, 'toggle'],
    ['위로 밀기', 1, 'previous'], ['아래로 밀기', 2, 'next'], ['두 번 누르기', 3, 'exit'],
  ])('%s', (_, type, action) => {
    expect(actionOf(from('sysEvent', type, source))).toBe(action)
    expect(actionOf(from('textEvent', type, source))).toBe(action)
  })
  test('시작, 넘기기, 되돌리기, 멈춤이 이어진다', () => {
    const p = new Prompter(Array.from({ length: 20 }, (_, i) => `${i + 1}번째 줄입니다.`).join('\n'), 0, { follow: false, charsPerMinute: 300 })
    const seen = [undefined, 2, 1, undefined].map((type, i) => {
      const now = i * 2000
      const action = actionOf(from('sysEvent', type, source))
      if (action === 'toggle') p.toggle(now)
      if (action === 'next') p.swipe(1, now)
      if (action === 'previous') p.swipe(-1, now)
      return [p.running, p.view(now).rows.find(r => r.bright)!.text]
    })
    expect(seen).toEqual([[true, '1번째 줄입니다.'], [true, '4번째 줄입니다.'], [true, '1번째 줄입니다.'], [false, '1번째 줄입니다.']])
  })
})

test('조작이 아닌 이벤트는 누르기로 보지 않는다', () => {
  expect(actionOf(evenHubEventFromJson({ type: 'audioEvent', jsonData: { audioPcm: [0, 0] } }))).toBeUndefined()
  expect(actionOf(from('sysEvent', 5, 2))).toBeUndefined()
  expect(actionOf(from('sysEvent', 9, 2))).toBeUndefined()
})
