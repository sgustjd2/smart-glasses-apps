// 상품과 가격을 말했을 때 얼마나 맞게 알아듣는지 잰다. macOS의 say, ffmpeg와 .models/offline의 모델이 필요하다.
// 실행: node lab/measure.mjs lab/say.json [빠르기] [잡음 크기]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as ort from 'onnxruntime-web/wasm'
import { createRecognizer } from '../src/asr/recognizer.ts'
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const dir = here('../.models/offline/')
const pick = (p) => readFileSync(dir + readdirSync(dir).find((f) => f.startsWith(p)))
ort.env.wasm.numThreads = 1
const recognize = await createRecognizer(ort, { encoder: pick('encoder'), decoder: pick('decoder'), joiner: pick('joiner'), tokens: pick('tokens').toString() })
const [file, rate = '180', noise = '0'] = process.argv.slice(2)
const list = JSON.parse(readFileSync(file, 'utf8'))
let seed = 1
const hiss = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 2 * Number(noise)
mkdirSync(here('../.models/audio'), { recursive: true })
let first = 0, any = 0, names = 0
const times = []
for (const [text, total] of list) {
  const f = here(`../.models/audio/${text.replace(/ /g, '_')}-${rate}`)
  if (!existsSync(f + '.pcm')) {
    execFileSync('say', ['-v', 'Yuna', '-r', rate, '-o', f + '.aiff', text])
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f + '.aiff', '-ar', '16000', '-ac', '1', '-f', 's16le', f + '.pcm'])
  }
  const raw = readFileSync(f + '.pcm')
  const wav = new Float32Array(raw.length / 2 + 14400).map((_, k) => (k >= 6400 && k - 6400 < raw.length / 2 ? raw.readInt16LE((k - 6400) * 2) / 32768 : 0) + hiss())
  const t = performance.now()
  const got = await recognize(wav, [])
  times.push(performance.now() - t)
  const at = got.findIndex((e) => e.price * e.count === total)
  first += at === 0; any += at >= 0
  names += at >= 0 && text.startsWith(got[at].name)
  console.log(at === 0 ? '✓' : at > 0 ? '△' : '✗', text, '→', got.map((e) => `${e.name} ${e.price}${e.count > 1 ? 'x' + e.count : ''}`).join(' | '))
}
times.sort((a, b) => a - b)
console.log(`빠르기 ${rate}, 잡음 ${noise}: 첫 후보 ${first}, 후보 안 ${any}, 이름까지 ${names} /${list.length}. 시간 중앙값 ${Math.round(times[times.length >> 1])}ms, 최대 ${Math.round(times.at(-1))}ms, 메모리 ${Math.round(process.memoryUsage().rss / 1e6)}MB`)
