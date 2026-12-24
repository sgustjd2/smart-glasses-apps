// 짧은 여행 문장의 음성 인식 정확도. 강의 프롬프터가 받아 둔 모델과 인식기를 읽기만 한다.
// 실행: node --experimental-transform-types lab/asr.mjs [말 앞의 조용한 시간(초)] [잡음 크기] [match|para]
// 환경변수 ENGINE=sense 또는 sense-itn이면 강의 프롬프터 모델 대신 .models/sensevoice를 쓴다(itn: 문장부호와 숫자를 붙임)
// match: 저장된 문장을 그대로 말했을 때, 인식한 글과 가장 비슷한 저장된 문장이 맞는지 본다. para: 돌려 말한 문장으로 같은 것을 본다  (macOS의 say, ffmpeg 필요)
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

// 프롬프터 코드는 확장자 없이 불러온다
registerHooks({
  resolve: (spec, ctx, next) => next(/^\.\/\w+$/.test(spec) && ctx.parentURL?.includes('/src/asr/') ? `${spec}.ts` : spec, ctx),
})
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const prompter = here('../../lecture-prompter/')
const require = createRequire(prompter + 'package.json')
const ort = require('onnxruntime-web/wasm')
const { ZipformerRecognizer } = await import(prompter + 'src/asr/zipformer.ts')
const dir = prompter + '.models/sherpa/'
const pick = (part) => readFileSync(dir + readdirSync(dir).find((f) => f.includes(part) && (part === 'tokens' || f.includes('int8'))))
ort.env.wasm.numThreads = 1
const engine = process.env.ENGINE ?? ''
const senseDir = here('../.models/sensevoice/')
const asr = engine
  ? await (await import('./sense.js')).createSense(ort, readFileSync(senseDir + 'model.int8.onnx'), readFileSync(senseDir + 'tokens.txt', 'utf8'))
  : await ZipformerRecognizer.create(ort, {
    encoder: pick('encoder'), decoder: pick('decoder'), joiner: pick('joiner'), tokens: pick('tokens').toString(),
  })
const audio = here('../.models/audio/')
mkdirSync(audio, { recursive: true })

const plain = (t) => t.replace(/[^가-힣0-9a-z]/gi, '')
const distance = (a, b) => {
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]))
    row = next
  }
  return row[b.length]
}
const para = process.argv[4] === 'para'
const match = para || process.argv[4] === 'match'
const { BUILT_IN } = await import('../src/phrases.ts')
const saved = BUILT_IN.flatMap(([, phrases]) => phrases.map(([, ko]) => ko))
const sentences = para ? JSON.parse(readFileSync(here('paraphrases.json'), 'utf8')) : match ? saved.map((ko) => ({ ko, keys: [] })) : JSON.parse(readFileSync(here('sentences.json'), 'utf8'))
const rank = (text) => saved.map((ko) => [distance(plain(ko), plain(text)) / Math.max(plain(ko).length, plain(text).length), ko])
  .sort((a, b) => a[0] - b[0])
const [lead = 0, noise = 0] = process.argv.slice(2).map(Number)
let seed = 1
const hiss = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 2 * noise
const quiet = (seconds) => Float32Array.from({ length: 16000 * seconds }, hiss)
const TAIL = quiet(0.8) // 말을 끝낼 때 밀어 넣는 조용한 소리
/** 숫자는 표기만 다르면 맞은 것으로 본다 */
const digits = (t) => t.replace(/일곱 ?시/g, '7시').replace(/여섯 ?시/g, '6시').replace(/네 ?명/g, '4명').replace(/삼십 ?분/g, '30분')
  .replace(/두 ?장/g, '2장').replace(/이천 ?엔/g, '2000엔').replace(/두 ?번째/g, '2번째')
const out = []
let errors = 0, chars = 0, noTail = 0
for (const [i, s] of sentences.entries()) {
  const name = `${audio}${para ? 'p' : match ? 'm' : ''}${i}`
  const file = `${name}.pcm`
  if (!existsSync(file)) {
    execFileSync('say', ['-v', 'Yuna', '-o', `${name}.aiff`, s.ko])
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${name}.aiff`, '-ar', '16000', '-ac', '1', '-f', 's16le', file])
  }
  const raw = readFileSync(file)
  const samples = Float32Array.from({ length: raw.length >> 1 }, (_, k) => raw.readInt16LE(k * 2) / 32768 + hiss())
  let cut, text, t0
  if (engine) {
    // 한꺼번에 읽는 모델이라 앞뒤 조용한 소리를 붙여 한 번에 넣는다
    t0 = performance.now()
    ;({ text } = await asr.recognize(Float32Array.of(...quiet(lead), ...samples, ...TAIL), engine === 'sense-itn'))
    cut = text
  } else {
    await asr.reset()
    await asr.accept(quiet(lead))
    cut = await asr.accept(samples)
    t0 = performance.now()
    text = (await asr.accept(TAIL)).trim()
  }
  const flush = performance.now() - t0
  if (match) {
    const at = rank(text).findIndex(([, ko]) => ko === (s.want ?? s.ko))
    out.push(at)
    console.log(at === 0 ? '✓' : `✗ ${at + 1}번째`, s.ko, '→', text, `[${rank(text)[0][1]} ${rank(text)[0][0].toFixed(2)}]`)
    continue
  }
  const missing = s.keys.filter((k) => !plain(digits(text)).includes(plain(digits(k))))
  if (plain(cut) !== plain(text)) noTail++
  errors += distance(plain(digits(s.ko)), plain(digits(text)))
  chars += plain(digits(s.ko)).length
  out.push({ ko: s.ko, asr: text, missing, flush: Math.round(flush) })
  console.log(missing.length ? '✗' : '✓', s.ko, '→', text, missing.length ? `[${missing}]` : '')
}
if (match) {
  console.log(`첫 번째로 찾음 ${out.filter((at) => at === 0).length}/${out.length}, 네 번째 안에 있음 ${out.filter((at) => at < 4).length}/${out.length}`)
  process.exit()
}
writeFileSync(here(`../.models/asr-${engine && engine + '-'}${lead}-${noise}.json`), JSON.stringify(out, null, 1))
const ok = out.filter((r) => !r.missing.length).length
console.log(`앞 ${lead}초, 잡음 ${noise}: 핵심 낱말이 모두 맞음 ${ok}/${out.length}, 글자 오류율 ${((errors / chars) * 100).toFixed(1)}%, 빈 소리를 넣지 않으면 끝이 달라지는 문장 ${engine ? '재지 않음' : noTail}, 마무리 시간 중앙값 ${out.map((r) => r.flush).sort((a, b) => a - b)[out.length >> 1]}ms`)
