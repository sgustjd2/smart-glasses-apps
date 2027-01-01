// 묶음의 모든 앱이 R1 반지의 누르기, 위아래 밀기, 두 번 누르기를 받는지 본다.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { APPS } from '../local/apps.ts'

const REPO = join(import.meta.dirname, '../..')
/** 입력 코드가 없는 앱은 지하철 도착의 것을 같이 쓴다 */
const SHARED = ['commute', 'caption', 'cave-light']
/** 앱마다 부르는 이름이 다르다 */
const WANT: Record<string, [tap: string, down: string, up: string, double: string]> = {
  'lecture-timer': ['toggle', 'next', 'prev', 'exit'],
  'lecture-prompter': ['toggle', 'next', 'previous', 'exit'],
  'speak-abroad': ['press', 'next', 'prev', 'doublePress'],
}
const RING = 2
// 누르기(0)는 값이 비어서 온다. 밀기 2는 아래, 1은 위, 3은 두 번 누르기.
const EVENTS = [undefined, 2, 1, 3]

for (const { id } of APPS) {
  test(`${id}: 반지 조작을 받는다`, async () => {
    const own = join(REPO, id, 'src/input.ts')
    assert.equal(existsSync(own), !SHARED.includes(id))
    const input = await import(SHARED.includes(id) ? join(REPO, 'subway-arrival/src/input.ts') : own)
    const read = input.actionOf ?? input.toInput
    const got = EVENTS.map((eventType) => read({ sysEvent: { eventType, eventSource: RING } }))
    assert.deepEqual(got, WANT[id] ?? ['tap', 'next', 'prev', 'exit'])
  })
}
