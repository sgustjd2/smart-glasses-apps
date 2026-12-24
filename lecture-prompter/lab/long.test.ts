// 앱의 Worker를 그대로 불러 clean 음성을 5번 이어 듣게 한다. 글이 쌓이면 새로 시작하는지, 뒤로 갈수록 나빠지지 않는지 본다.
import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
const D = '.models/sherpa/'
vi.mock('../src/asr/model-store', () => ({ loadModel: async () => {
  const f = (n: string) => new Uint8Array(readFileSync(`${D}${n}-epoch-99-avg-1.int8.onnx`))
  return { encoder: f('encoder'), decoder: f('decoder'), joiner: f('joiner'), tokens: readFileSync(D + 'tokens.txt', 'utf8') }
} }))
test('5분 연속 인식', async () => {
  let resets = 0, text = '', wake = () => {}
  const self: any = { postMessage(m: any) { if (m.type === 'text') { if (!m.text) resets++; text = m.text } else { if (m.type === 'error') throw new Error(m.message); wake() } } }
  vi.stubGlobal('self', self)
  await import('../src/asr/worker')
  await new Promise<void>(r => { wake = r; self.onmessage({ data: { type: 'init' } }) })
  const b = readFileSync('.models/audio/clean.pcm')
  const x = Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), v => v / 32768)
  const laps: string[] = []
  for (let lap = 0; lap < 5; lap++) {
    let best = ''
    const post = self.postMessage
    self.postMessage = (m: any) => { if (m.text) best = m.text; post(m) }
    for (let at = 0; at < x.length; at += 1600) self.onmessage({ data: { type: 'audio', samples: x.slice(at, at + 1600) } })
    await new Promise<void>(r => { const n = setInterval(() => { if (idle()) { clearInterval(n); r() } }, 300); let seen = ''; let same = 0; const idle = () => (same = best === seen ? same + 1 : 0, seen = best, same > 6) })
    self.postMessage = post
    laps.push(best)
  }
  console.log('resets', resets, laps.map(l => `${l.length} ${l.slice(-22)}`))
  expect(resets).toBe(5)
  expect(Math.max(...laps.map(l => l.length)) - Math.min(...laps.map(l => l.length))).toBeLessThan(60)
}, 90000)
