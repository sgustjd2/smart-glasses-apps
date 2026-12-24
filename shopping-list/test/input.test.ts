import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type EvenHubEvent, OsEventTypeList } from '@evenrealities/even_hub_sdk'
import { actionOf } from '../src/input.ts'

const sys = (eventType?: OsEventTypeList) => actionOf({ sysEvent: { eventType } } as EvenHubEvent)
test('누르기는 값이 비어서 오고, 앱이 닫히는 신호를 알아본다', () => {
  assert.equal(sys(), 'tap')
  assert.equal(sys(OsEventTypeList.ABNORMAL_EXIT_EVENT), 'closed')
  assert.equal(sys(OsEventTypeList.SYSTEM_EXIT_EVENT), 'closed')
})
