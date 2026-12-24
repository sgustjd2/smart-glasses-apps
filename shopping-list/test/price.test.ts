import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEntry, won } from '../src/price.ts'

const read = (t: string) => { const e = parseEntry(t); return e && [e.name, e.price, e.count] }

test('말한 가격과 적은 가격', () => {
  for (const [text, name, price] of [
    ['우유 삼천이백 원', '우유', 3200], ['우유 3200원', '우유', 3200], ['우유 3,200원', '우유', 3200], ['우유 3천2백원', '우유', 3200], ['우유 3200', '우유', 3200],
    ['삼겹살 만 이천팔백 원', '삼겹살', 12800], ['김치만오천구백원', '김치', 15900], ['쌀 5만 6900원', '쌀', 56900], ['상추 구백구십 원', '상추', 990],
    ['소고기 십이만 원', '소고기', 120000], ['오이이천구백팔십원', '오이', 2980], ['참치캔 9,900원.', '참치캔', 9900], ['봉투 100원', '봉투', 100],
    ['생수 2리터 1200원', '생수 2리터', 1200], ['계란 30구 7990원', '계란 30구', 7990], ['삼천이백 원', '상품', 3200],
  ] as const) assert.deepEqual(read(text), [name, price, 1], text)
})

test('가격 뒤의 개수는 곱하고, 앞의 개수는 이름에 남긴다', () => {
  assert.deepEqual(read('우유 3200원 2개'), ['우유', 3200, 2])
  assert.deepEqual(read('우유 삼천이백 원 두 개'), ['우유', 3200, 2])
  assert.deepEqual(read('라면 900원 12개'), ['라면', 900, 12])
  assert.deepEqual(read('요구르트 두 개 삼천 원'), ['요구르트 두 개', 3000, 1])
})

test('가격이 없거나 말이 안 되면 담지 않는다', () => {
  for (const text of ['', '우유', '우유 원', '우유 0원', '우유 3205원', '우유 이이천 원', '우유 천만 원']) assert.equal(read(text), null, text)
})

test('천 단위 쉼표', () => assert.deepEqual([won(0), won(990), won(12800), won(1234560)], ['0원', '990원', '12,800원', '1,234,560원']))
