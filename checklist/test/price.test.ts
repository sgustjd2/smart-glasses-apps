import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFlow } from '../src/flow.ts'
import { currentList, EMPTY, saveList, setDone, setPrice } from '../src/lists.ts'
import { amountOf, countIn, nameOf, readWon, totalOf, withPrice } from '../src/price.ts'
import { glassesView } from '../src/view.ts'

test('원이 붙은 가격을 읽는다', () => {
  for (const [text, want] of [
    ['우유 3200원', 3200], ['우유 3,200원', 3200], ['우유3200원', 3200], ['고기 2만5천원', 25000], ['고기 2만 5천 원', 25000], ['과자 3천원', 3000], ['과자 3천5백원', 3500], ['쌀 1.5만원', 15000], ['쌀 12만원', 120000], ['껌 999원', 999],
    ['라면 900원 5개', 4500], ['라면 900원x5', 4500], ['라면 900원 × 5', 4500], ['라면 900원씩 5개', 4500], ['라면 5개 900원씩', 4500], ['라면 5개 4,500원', 4500], ['두부 1500원 두 모', 3000], ['물 2L 1,000원 6병', 6000],
    ['딸기(9,900원)', 9900], ['귤 5천원어치', 5000], ['사과 3,000원~5,000원', 5000], ['삼겹살 600g 12000원', 12000], ['3200원 우유', 3200],
    ['우유 3,200원(1L)', 3200], ['라면 900원5개', 4500], ['커피 4500원 2잔', 9000], ['양파 3000원 2망', 6000], ['포도 5000원 두 송이', 10000], ['세제 1만2000원', 12000], ['세제 1만 2,500원', 12500], ['세제 1만500원', 10500], ['과자 1천500원', 1500], ['맥주 4캔 만원', 10000], ['과자 천원', 1000], ['양말 천원 3켤레', 3000], ['고기 만5천원', 15000], ['두부 2개 x 1500원', 3000], ['두부 2 x 1500원', 3000],
  ] as const) assert.equal(amountOf(text), want, text)
})
test('가격이 아닌 것은 더하지 않는다', () => {
  for (const text of ['우유', '물 500ml', '계란 30구', '양말 3켤레', '콜라 1.5L', '다이소 1000원샵 가기', '병원 3층', '쿠폰 1000원 할인', '우유 0원', '우유 1000원 빵 2000원', '원두 200g', '백만원', '우유 12.34.5원', '전화 010-1234-5678']) assert.equal(amountOf(text), null, text)
})
test('가격 고치기', () => {
  for (const [text, unit, want] of [['우유 3200원', 3500, '우유 3,500원'], ['우유', 3500, '우유 3,500원'], ['라면 900원씩 5개', 1000, '라면 1,000원씩 5개'], ['고기 2만5천원 두 팩', 27000, '고기 27,000원 두 팩'], ['딸기(9,900원)', 8900, '딸기(8,900원)'], ['우유 3200원', null, '우유']] as const)
    assert.equal(withPrice(text, unit), want, text)
  assert.deepEqual(['라면 900원 5개', '딸기(9,900원)', '라면 900원씩 5개', '우유 3200원', '3200원', '여권'].map(nameOf), ['라면 5개', '딸기', '라면 5개', '우유', '3200원', '여권'])
  assert.deepEqual(['3200', '3,200원', '3천', ' 2만5천 원 ', '', '우유', '0', '-5', '3200 500'].map(readWon), [3200, 3200, 3000, 25000, null, null, null, null, null])
})

const list = (text: string, budget: number | null = null) => saveList(EMPTY, null, '장보기', text, budget)
const texts = (s: typeof EMPTY) => currentList(s)!.items.map((e) => `${e.done ? '■' : '□'}${e.text}`)

test('합계', () => {
  let s = list('우유 3200원\n라면 900원 5개\n대파')
  s = setDone(s, 1, 1, true)
  assert.deepEqual(totalOf(currentList(s)!.items), { picked: 4500, all: 7700, missing: 1 })
  assert.equal(totalOf(currentList(list('여권\n노트북'))!.items), null)
})
test('폰에서 가격을 고치면 글도 바뀌고 다른 것은 그대로다', () => {
  let s = list('[냉장]\n- 우유 3200원, 계란\n- 우유 3200원\n우유 3200원짜리 말고 큰 것 5000원')
  s = setDone(s, 1, 0, true)
  s = setPrice(s, 1, 2, 3500)!
  assert.deepEqual(texts(s).slice(0, 3), ['■우유 3200원', '□계란', '□우유 3,500원'])
  s = setPrice(s, 1, 1, 7900)!
  assert.match(currentList(s)!.text, /^\[냉장\]\n- 우유 3200원, 계란 7,900원\n- 우유 3,500원\n/)
  s = setPrice(s, 1, 0, null)!
  assert.deepEqual(texts(s).slice(0, 3), ['■우유', '□계란 7,900원', '□우유 3,500원'])
  assert.equal(currentList(setPrice(list('우유\t 큰 것'), 1, 0, 3000)!)!.items[0].text, '우유 큰 것 3,000원')
})
test('고쳐도 합계가 바뀌지 않는 글이면 실패로 알린다', () => {
  assert.equal(setPrice(list('우유 할인 2500원'), 1, 0, 2000), null)
  assert.equal(setPrice(list('우유 1000원 빵 2000원'), 1, 0, 2000), null)
  assert.equal(setPrice(list('사과 3,000원~5,000원'), 1, 0, null), null)
  // 가격을 적은 줄은 묶음 이름이 되지 않는다
  assert.deepEqual(texts(list('우유 3200원\n- 저지방')), ['□우유 3200원', '□저지방'])
  assert.deepEqual(['라면 5개', '물 두 병', '우유', '라면 900원 5개'].map(countIn), ['5개', '두 병', null, '5개'])
})
test('글에서 가격만 고쳐도 챙긴 표시가 남는다', () => {
  let s = setDone(list('우유 3200원\n계란'), 1, 0, true)
  s = saveList(s, 1, '장보기', '계란 7000원\n우유 3,500원', 10000)
  assert.deepEqual([texts(s), currentList(s)!.budget], [['□계란 7,000원'.replace('7,000', '7000'), '■우유 3,500원'], 10000])
})

test('안경에 금액과 예산을 보여 준다', () => {
  let s = list('우유 3200원\n라면 900원 5개\n대파', 4000)
  let v = glassesView(currentList(s), 1)
  assert.deepEqual([v.body, v.status, v.hint], ['□ 라면 900원 5개 = 4,500원', '0/3 · 담음 0 / 7,700원', ' '])
  s = setDone(s, 1, 1, true)
  v = glassesView(currentList(s), 0)
  assert.deepEqual([v.hint, v.hintBright], ['1/3 · 예산 500원 넘음', true])
  assert.match(glassesView(currentList(s), 1).next, /^누르면 되돌리기\n/)
  s = setDone(setDone(s, 1, 0, true), 1, 2, true)
  v = glassesView(currentList(s), 3)
  assert.deepEqual([v.body, v.next], ['모두 챙겼습니다', '합계 7,700원 · 가격 없음 1개'])
})
test('가격이 없는 목록은 금액 없이 보여 준다', () => {
  const v = glassesView(currentList(list('여권\n노트북')), null)
  assert.deepEqual([v.status, v.body, v.next, v.hint], ['0/2 · 장보기', '□ 여권', '□ 노트북', ' '])
  assert.equal(createFlow()(currentList(list('여권'))!.items, null, 'tap', 0).mark?.done, true)
})
