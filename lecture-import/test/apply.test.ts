import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseState, serializeState, emptyState } from '../../lecture-timer/src/timer.ts'
import { toPrompterScript, toTimerSections } from '../src/apply.ts'
import type { Section } from '../src/protocol.ts'

const s = (name: string, minutes: number | null, script = ''): Section => ({ name, minutes, script })

test('타이머에는 이름과 시간만 넘긴다', () => {
  assert.deepEqual(toTimerSections([s('도입', 10, '안녕하세요'), s('실습', 600)]), [
    { name: '도입', minutes: 10 }, { name: '실습', minutes: 600 },
  ])
})

test('시간이 하나라도 잘못되면 타이머에 넘기지 않는다', () => {
  for (const bad of [null, 0, 601, 1.5, -1, NaN]) assert.equal(toTimerSections([s('도입', 10), s('실습', bad)]), null)
  assert.equal(toTimerSections([]), null)
})

test('넘긴 구간을 실제 타이머가 저장했다가 다시 읽는다', () => {
  const sections = toTimerSections([s('도입', 10), s('실습', 90)])!
  assert.deepEqual(parseState(serializeState({ ...emptyState(), sections })).sections, sections)
})

test('프롬프터에는 구간 이름과 대본을 이어서 넘긴다', () => {
  assert.equal(toPrompterScript([s('도입', 10, '안녕하세요.\n반갑습니다.'), s('휴식', null), s('실습', 5, '해 봅시다.')]),
    '도입\n안녕하세요.\n반갑습니다.\n\n휴식\n\n실습\n해 봅시다.')
})
