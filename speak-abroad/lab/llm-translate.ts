// 앱이 실제로 쓰는 지시문으로 36문장을 옮겨 뜻과 시간을 잰다. TALK_MODEL로 모델을 바꾼다.
import { readFileSync, writeFileSync } from 'node:fs'
import { askOllama, toForeign } from '../local/translate.ts'

const sentences: { ko: string }[] = JSON.parse(readFileSync(new URL('./sentences.json', import.meta.url), 'utf8'))
const timed = async <T>(work: Promise<T>) => {
  const start = performance.now()
  return [await work, Number(((performance.now() - start) / 1000).toFixed(2))] as const
}

await toForeign(askOllama, '안녕하세요', 'ja') // 모델을 올리는 시간은 빼고 잰다
const out = []
for (const [i, { ko }] of sentences.entries()) {
  const [ja, jaSec] = await timed(toForeign(askOllama, ko, 'ja'))
  const [en, enSec] = await timed(toForeign(askOllama, ko, 'en'))
  out.push({ n: i + 1, ko, ja: ja.text, pron: ja.pron ?? null, jaSec, en: en.text, enSec })
  console.log(`${i + 1}. ${ko}\n   ${ja.text}\n   ${ja.pron ?? '발음 모름'}\n   ${en.text}`)
}
writeFileSync(new URL('./llm-translations.json', import.meta.url), JSON.stringify(out, null, 1))
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]
console.log(`발음 생성 ${out.filter((x) => x.pron).length}/${out.length}, 중앙값 일본어 ${median(out.map((x) => x.jaSec))}초 영어 ${median(out.map((x) => x.enSec))}초`)
