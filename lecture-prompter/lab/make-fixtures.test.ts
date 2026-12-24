// 시험 음성 전체를 인식해 부분 결과를 추적기 테스트 자료로 저장한다. t는 소리 위치(초)이고 계산 시간은 뺀 값이다.
// 실행: npm run lab:fixtures
import { readFileSync, writeFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { test } from 'vitest'
import { ZipformerRecognizer } from '../src/asr/zipformer'
const D = '.models/sherpa/'
const meta = JSON.parse(readFileSync('.models/audio/meta.json', 'utf8'))
const names = Object.keys(meta.scenarios).filter(n => !process.env.ONLY || n.startsWith(process.env.ONLY))
test.each(names)('%s', async name => {
  ort.env.wasm.numThreads = 1
  const f = (n: string) => new Uint8Array(readFileSync(`${D}${n}-epoch-99-avg-1.int8.onnx`))
  const r = await ZipformerRecognizer.create(ort, { encoder: f('encoder'), decoder: f('decoder'), joiner: f('joiner'), tokens: readFileSync(D + 'tokens.txt', 'utf8') })
  const b = readFileSync(`.models/audio/${name}.pcm`)
  const x = Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), v => v / 32768)
  const events: { t: number; text: string }[] = []
  let last = ''
  const t0 = performance.now()
  for (let at = 0; at < x.length; at += 1600) {
    const text = await r.accept(x.slice(at, at + 1600))
    if (text !== last) events.push({ t: +(Math.min(at + 1600, x.length) / 16000).toFixed(1), text: (last = text) })
  }
  const rtf = +((performance.now() - t0) / 1000 / (x.length / 16000)).toFixed(3)
  writeFileSync(`lab/fixtures/${name}.json`, JSON.stringify({ script: meta.scenarios[name].script ?? meta.script, rtf, segments: meta.scenarios[name].segments, events }, null, 1))
}, 300000)
