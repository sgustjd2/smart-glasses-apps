import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES } from '../src/device.ts'
import { edges, fit, pack, unpack } from '../src/plan.ts'
import { type AppState, EMPTY, parseState, parseTour, setText } from '../src/tour.ts'
import { glassesView, mapOf } from '../src/view.ts'

const TEXT = '[1층]\n1. 달항아리\n조선 18세기\n둥근 항아리\n2) 청자\n\n2층\n③ 병풍\n1.5미터 높이\n12번 상자'
const state = (over: Partial<AppState> = {}): AppState => ({ ...EMPTY, text: TEXT, ...over })
const list = parseTour(TEXT)

test('번호와 층으로 전시를 나눈다', () => {
  assert.deepEqual(list.map((x) => [x.area, x.no, x.title, x.text]), [
    ['1층', '1', '달항아리', '조선 18세기\n둥근 항아리'], ['1층', '2', '청자', ''], ['2층', '3', '병풍', '1.5미터 높이'], ['2층', '12', '상자', ''],
  ])
  assert.deepEqual(parseTour('제1전시실 고대\n1. 가').map((x) => x.area), ['제1전시실 고대'])
  assert.deepEqual(parseTour('').length, 0)
})
test('번호가 없으면 빈 줄로 나눈다', () => {
  assert.deepEqual(parseTour('달항아리\n조선\n\n청자\n고려\n12세기').map((x) => [x.no, x.title, x.text]), [['1', '달항아리', '조선'], ['2', '청자', '고려\n12세기']])
})
test('이름이 같은 작품도 자리를 따로 기억한다', () => {
  assert.equal(new Set(parseTour('1. 무제\n2. 무제\n3. 무제').map((x) => x.key)).size, 3)
})
test('글을 고쳐도 남은 전시의 자리와 보던 곳을 지킨다', () => {
  const s = state({ index: 2, points: { [list[0].key]: { x: 0, y: 0 }, [list[2].key]: { x: 1, y: 1 } }, plans: { '1층': { w: 1, h: 1, lines: '' }, '2층': { w: 2, h: 2, lines: '' } } })
  const next = setText(s, '[2층]\n3. 병풍\n4. 새것')
  assert.deepEqual([next.index, Object.keys(next.points), Object.keys(next.plans)], [0, [list[2].key], ['2층']])
  assert.deepEqual(parseState(JSON.stringify(next)), next)
  assert.equal(parseState(''), EMPTY)
  assert.throws(() => parseState('{}'))
})
test('약도에는 같은 층만 나오고, 다음이 다른 층이면 잇지 않는다', () => {
  const s = state({ points: Object.fromEntries(list.map((x, i) => [x.key, { x: i / 10, y: 0.5 }])) })
  assert.deepEqual([mapOf(s, list, 0)!.next!.no, mapOf(s, list, 0)!.others.length], ['2', 0])
  assert.deepEqual([mapOf(s, list, 1)!.next, mapOf(s, list, 1)!.others.length], [null, 1])
  assert.equal(mapOf(state(), list, 0), undefined)
})
test('설명은 세 줄씩 나누고 전시 이름은 장마다 남는다', () => {
  const long = `1. 달항아리\n${'둥근 항아리입니다. '.repeat(30)}\n2. 청자`
  const items = parseTour(long)
  const s = { ...EMPTY, text: long, points: { [items[0].key]: { x: 0.5, y: 0.5 } } }
  for (const useMap of [true, false]) {
    const first = glassesView(s, items, 0, useMap)
    assert.equal(!!first.map, useMap)
    let all = ''
    for (let p = 0; p < first.pages; p++) {
      const v = glassesView(s, items, p, useMap)
      assert.ok(v.body.split('\n').length <= BODY_LINES)
      assert.equal(v.title, '1. 달항아리')
      assert.ok(v.body.split('\n').every((line) => getTextWidth(line) <= 544))
      all += `${v.body} `
    }
    // 장을 모두 넘기면 설명이 빠짐없이 나온다
    assert.equal(all.replace(/\s/g, ''), items[0].text.replace(/\s/g, ''))
    assert.equal(glassesView(s, items, first.pages, useMap).body, first.body)
  }
  assert.match(glassesView(state({ index: 1 }), list, 0).hint, /다음: 2층 3\. 병풍/)
  assert.equal(glassesView(state({ index: 3 }), list, 0).hint, '마지막 전시')
  assert.match(glassesView(EMPTY, [], 0).body, /붙여넣으세요/)
  assert.equal(glassesView(EMPTY, [], 0).title, '폰에서 전시 정보를')
})
test('평면도를 안경 크기의 선으로 바꾼다', () => {
  assert.deepEqual(fit(2000, 1000), { w: 288, h: 144 })
  assert.deepEqual(fit(1000, 2000), { w: 72, h: 144 })
  // 가운데에 세로 벽이 하나 있는 방
  const w = 20
  const gray = Array.from({ length: w * 10 }, (_, i) => (i % w === 10 ? 0 : 255))
  const bits = edges(gray, w, 10)
  assert.deepEqual([bits[9], bits[10], bits[5], bits[15]], [1, 1, 0, 0])
  assert.deepEqual(unpack(pack(bits), bits.length), bits)
  assert.equal(edges(new Array(200).fill(200), w, 10).reduce((a, b) => a + b, 0), 0)
})
