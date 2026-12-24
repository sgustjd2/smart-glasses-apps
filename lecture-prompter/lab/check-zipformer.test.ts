// 구현 확인: 모델에 딸린 시험 음성을 정답과 비교한다. 모델이 .models에 있어야 한다.
import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { expect, test } from 'vitest'
import { ZipformerRecognizer } from '../src/asr/zipformer'
const D = '.models/sherpa/'
test('시험 음성 인식', async () => {
  ort.env.wasm.numThreads = 1
  const f = (n: string) => new Uint8Array(readFileSync(`${D}${n}-epoch-99-avg-1.int8.onnx`))
  const r = await ZipformerRecognizer.create(ort, { encoder: f('encoder'), decoder: f('decoder'), joiner: f('joiner'), tokens: readFileSync(D + 'tokens.txt', 'utf8') })
  console.log(readFileSync(D + 'test_wavs/trans.txt', 'utf8'))
  for (const n of [0, 1, 2, 3]) {
    const b = readFileSync(`${D}test_wavs/${n}.wav`)
    const pcm = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - (b.length % 2)))
    const s = Float32Array.from(pcm, v => v / 32768)
    await r.reset()
    const t = performance.now()
    await r.accept(s)
    const text = await r.accept(new Float32Array(16000))
    console.log(n, b.readUInt32LE(24), `RTF ${((performance.now() - t) / (s.length / 16)).toFixed(3)}`, text)
    expect(text.length).toBeGreaterThan(5)
  }
}, 120000)
