import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, FOLLOW, settle } from '../src/flow.ts'
import { parsePlan } from '../src/plan.ts'
import { deleteTrip, EMPTY, focusOf, parseState, saveTrip } from '../src/trip.ts'
import { glassesView, hasMore, itemPages, leftText } from '../src/view.ts'

const TODAY = { y: 2026, m: 12, d: 24 }
const plan = parsePlan(`오사카 여행
1일차 12/27
10:30 간사이공항 도착
15:00 호텔 체크인
난바역 5번 출구
예약번호 A1234
1층 편의점 옆
주차 없음
18:30~20:00 저녁 식사
2일차
9:00 교토 이동
4일차
기념품 사기
공항 가기`, TODAY)
const t = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const now = (time: number) => { const f = focusOf(plan, time); return [plan.items[f.index].title, f.when] }

test('시간에 맞는 일정을 고른다', () => {
  assert.deepEqual(now(t(24, 9)), ['간사이공항 도착', 'before'])
  assert.deepEqual(now(t(27, 8)), ['간사이공항 도착', 'during'])
  assert.deepEqual(now(t(27, 12)), ['간사이공항 도착', 'during'])
  assert.deepEqual(now(t(27, 14, 29)), ['간사이공항 도착', 'during'])
  assert.deepEqual(now(t(27, 14, 30)), ['호텔 체크인', 'during'])
  assert.deepEqual(now(t(27, 19)), ['저녁 식사', 'during'])
  // 끝난 일정 뒤에는 다음 일정, 다음 날 새벽에도 마찬가지
  assert.deepEqual(now(t(27, 21)), ['교토 이동', 'during'])
  assert.deepEqual(now(t(28, 5)), ['교토 이동', 'during'])
  assert.deepEqual(now(t(28, 20)), ['교토 이동', 'during'])
})
test('시각이 없는 날과 여행이 끝난 뒤', () => {
  assert.equal(now(t(30, 10))[0], '기념품 사기')
  assert.equal(now(t(31, 5))[1], 'after')
  assert.match(glassesView(plan, FOLLOW, t(31, 5)).status, /끝난 여행/)
})

test('안경 화면: 남은 시간, 자세히, 다음 일정', () => {
  const v = glassesView(plan, FOLLOW, t(27, 14, 40))
  assert.deepEqual([v.status, v.hintBright, v.body.split('\n').at(-1)], ['1일차 12/27(일) · 20분 뒤', true, '다음: 18:30 저녁 식사'])
  assert.match(v.body, /^15:00 호텔 체크인\n난바역 5번 출구 …\n/)
  assert.equal(v.body.split('\n').length, 3)
  assert.match(glassesView(plan, FOLLOW, t(27, 19)).body, /다음: 2일차 09:00 교토 이동/)
  assert.match(glassesView(plan, FOLLOW, t(27, 12)).status, /지금/)
  assert.match(glassesView(null, FOLLOW, 0).body, /붙여넣으세요/)
})
test('밀면 일정을 넘기고, 누르면 자세히 보며, 2분 뒤 지금 일정으로 돌아온다', () => {
  const pages = (i: number) => itemPages(plan, i).length
  let look = act(FOLLOW, 'next', 0, plan.items.length, pages(0), 1000)
  assert.equal(look.index, 1)
  look = act(look, 'tap', 0, plan.items.length, pages(1), 2000)
  look = act(look, 'next', 0, plan.items.length, pages(1), 3000)
  look = act(look, 'next', 0, plan.items.length, pages(1), 4000)
  assert.deepEqual([look.index, look.page], [1, 1])
  assert.match(glassesView(plan, look, t(27, 9)).body, /주차 없음/)
  look = act(look, 'tap', 0, plan.items.length, pages(1), 5000)
  assert.deepEqual([look.index, look.page], [1, null])
  assert.equal(settle(look, 5000 + 119_000), look)
  assert.equal(settle(look, 5000 + 120_000), FOLLOW)
  // 더 볼 것이 없는 일정은 눌러도 그대로다
  assert.equal(act(FOLLOW, 'tap', 0, plan.items.length, 1, 1), FOLLOW)
  assert.equal(act(FOLLOW, 'prev', 0, plan.items.length, 1, 1).index, 0)
})
test('남은 시간', () => assert.deepEqual([1000, 60_000 * 59, 60_000 * 60, 60_000 * 95, 60_000 * 60 * 50].map(leftText), ['1분', '59분', '1시간', '1시간 35분', '2일']))
test('저장과 삭제', () => {
  const trip = { name: '오사카', text: '12/27\n10:00 출발', start: null, savedOn: TODAY }
  let s = saveTrip(saveTrip(EMPTY, null, trip), null, { ...trip, name: '교토' })
  s = saveTrip(s, 1, { ...trip, name: '오사카2' })
  assert.deepEqual([s.trips.map((x) => x.name), s.current], [['오사카2', '교토'], 1])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.equal(deleteTrip(s, 1).current, 2)
  assert.throws(() => parseState('{}'))
})
test('끝난 마지막 일정에는 지금이라고 하지 않는다', () => {
  const p = parsePlan('12/27\n18:00~20:00 저녁 식사', TODAY)
  assert.match(glassesView(p, FOLLOW, t(27, 19)).status, /지금/)
  assert.doesNotMatch(glassesView(p, FOLLOW, t(27, 21)).status, /지금/)
})
test('세 줄인 일정도 눌러서 마지막 줄까지 본다', () => {
  const p = parsePlan('12/27\n15:00 호텔 체크인\n난바역 5번 출구\n예약번호 A1234', TODAY)
  assert.equal(itemPages(p, 0).length, 1)
  assert.doesNotMatch(glassesView(p, FOLLOW, t(27, 9)).body, /예약번호/)
  const open = act(FOLLOW, 'tap', 0, 1, 1, 1, hasMore(p, 0))
  assert.match(glassesView(p, open, t(27, 9)).body, /예약번호/)
  assert.equal(act(open, 'tap', 0, 1, 1, 2, hasMore(p, 0)).page, null)
})
