import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDecoder } from '../src/asr/decode.ts'

const TOKENS = ['<blk>', '<sos/eos>', '<unk>', '▁우유', '▁삼', '천', '▁이', '백', '▁원', '▁두', '개', '▁여', '유', '▁구', '.', '▁가', '방', '3']
/** 말한 조각은 높게, 섞여 들린 조각은 그보다 낮게 준다 */
const say = (said: string[], mixed: Record<number, string> = {}) => async (f: number, contexts: unknown[]) => {
  const one = new Float32Array(TOKENS.length).fill(-12)
  one[TOKENS.indexOf(said[f])] = 5
  if (mixed[f]) one[TOKENS.indexOf(mixed[f])] = 4
  const all = new Float32Array(TOKENS.length * contexts.length)
  contexts.forEach((_, i) => all.set(one, i * TOKENS.length))
  return all
}
const hear = (said: string[], mixed?: Record<number, string>) => createDecoder(TOKENS, ['우유'])(said.length, say(said, mixed))

test('상품과 가격을 고르고, 헷갈린 금액은 다음 후보로 준다', async () => {
  const got = await hear(['▁우유', '<blk>', '▁삼', '천', '▁이', '백', '▁원'], { 4: '▁구' })
  assert.deepEqual(got.slice(0, 2).map((e) => [e.name, e.price]), [['우유', 3200], ['우유', 3900]])
})
test('가격이 되지 않는 말은 고르지 않는다', async () => {
  const got = await hear(['▁우유', '▁삼', '천', '▁원'], { 1: '▁여' })
  assert.deepEqual(got.map((e) => e.price)[0], 3000)
  assert.deepEqual(await hear(['▁우유', '<blk>']), [])
})
test('목록에 없는 상품은 들린 대로 적고, 가격 뒤 개수는 곱한다', async () => {
  const [e] = await hear(['▁가', '방', '▁삼', '천', '▁원', '▁두', '개'])
  assert.deepEqual(e, { name: '가방', price: 3000, count: 2 })
})
