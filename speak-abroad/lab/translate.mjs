// 여행 문장 번역. 실행: node lab/translate.mjs clean|bare|<인식 결과 JSON 이름, 예: asr-sense-itn-0.5-0>
// clean: 부호가 있는 바른 문장, bare: 문장부호를 뺀 문장
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createTranslator } from './bergamot.js'
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const dir = here('../.models/bergamot/')
const kind = process.argv[2] ?? 'clean'
const translate = await createTranslator(readFileSync(dir + 'bergamot-translator.js', 'utf8'), readFileSync(dir + 'bergamot-translator.wasm'), (f) => readFileSync(dir + f))
const list = kind.startsWith('asr') ? JSON.parse(readFileSync(here(`../.models/${kind}.json`), 'utf8')).map((r) => ({ ko: r.ko, input: r.asr }))
  : JSON.parse(readFileSync(here('sentences.json'), 'utf8')).map(({ ko }) => ({ ko, input: kind === 'bare' ? ko.replace(/[.,?!]/g, '') : ko }))
translate('안녕하세요', 'ja') // 첫 실행은 느려서 뺀다
const out = list.map(({ ko, input }, i) => {
  const t0 = performance.now(), en = translate(input, 'en'), t1 = performance.now(), ja = translate(input, 'ja'), t2 = performance.now()
  console.log(`${i + 1}. ${input}${input === ko ? '' : `  (원래: ${ko})`}\n   ${en}\n   ${ja}`)
  return { ko, input, en, ja, msEn: t1 - t0, msJa: t2 - t1 }
})
writeFileSync(here(`../.models/mt-${kind}.json`), JSON.stringify(out, null, 1))
const mid = (k) => out.map((r) => r[k]).sort((a, b) => a - b)[out.length >> 1].toFixed(0)
console.log(`번역 시간 중앙값(Node): 영어 ${mid('msEn')}ms, 일본어 ${mid('msJa')}ms`)
