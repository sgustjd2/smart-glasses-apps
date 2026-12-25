// 단어를 만들고 검사한다. 확실하지 않은 것은 버린다.
import { hasMissing, rowsOf } from '../src/text.ts'
import { hiragana, idOf, type Lang, LANGS, type Word } from '../src/words.ts'

/** 모델에 묻고 정한 모양의 답을 받는다 */
export type Ask = (system: string, user: string, format: object, temperature: number) => Promise<unknown>
/** used 예문에 나온 모양 그대로. '間に合う'는 예문에서 '間に合い'가 된다 */
export type Draft = Omit<Word, 'id' | 'lang'> & { used: string }

const TOPICS = ['교통과 길 찾기', '음식과 식당', '숙소', '쇼핑과 계산', '날씨와 계절', '건강과 병원', '직장과 회의', '감정과 성격', '집안일과 물건', '약속과 시간', '전화와 인터넷', '취미와 문화', '학교와 공부', '사람과 관계', '생각과 의견']
/** 예문과 번역이 안경에서 차지할 수 있는 줄 */
const EXAMPLE_ROWS = 1

const text = { type: 'string' }
const listOf = (properties: object) => ({ type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties, required: Object.keys(properties) } } }, required: ['items'] })
/** 모델이 모양을 어기거나 빠뜨린 것은 뺀다 */
function readItems<T>(raw: unknown, keys: (keyof T & string)[]): T[] {
  const items = (raw as { items?: unknown[] })?.items
  if (!Array.isArray(items)) return []
  return items.filter((x) => x && keys.every((k) => (x as Record<string, unknown>)[k] !== undefined && (x as Record<string, unknown>)[k] !== '')) as T[]
}

export async function draft(ask: Ask, lang: Lang, topic: string, avoid: string[]): Promise<Draft[]> {
  const name = LANGS[lang]
  const system = `한국인에게 ${name} 단어를 가르칠 카드를 만든다.
word: ${lang === 'ja' ? '일본에서 보통 쓰는 표기의 사전형' : '사전형. 고유명사가 아니면 소문자'}.
reading: ${lang === 'ja' ? 'word의 히라가나 읽기' : "언제나 '-'"}.
meaning: 짧은 한국어 뜻. 예문에서 쓰인 품사와 뜻에 맞춘다.
example: word가 들어간 짧고 자연스러운 ${name} 문장. ${lang === 'ja' ? '15자' : '7단어'} 안.
used: example에 나온 word의 모양 그대로.
translation: example의 자연스러운 한국어 번역.`
  const user = `주제: ${topic}. 실제로 자주 쓰는 중급 단어 10개. 한국 사람이 이미 아는 아주 쉬운 단어는 뺀다.${avoid.length ? `\n이미 배운 단어는 빼고: ${avoid.join(', ')}` : ''}`
  return readItems<Draft>(await ask(system, user, listOf({ word: text, reading: text, meaning: text, example: text, used: text, translation: text }), 0.8), ['word', 'reading', 'meaning', 'example', 'used', 'translation'])
}

/** 모델에 묻지 않고 알 수 있는 잘못. 없으면 빈 글 */
export function fault(d: Draft, lang: Lang): string {
  // '検討する'는 '検討します'가 되고 모델이 모양을 잘못 적을 때가 많아, 앞의 한자만 같아도 된다.
  const stem = d.word.match(/^\p{Script=Han}+/u)?.[0]
  if (!d.example.includes(d.used) && !(stem && d.example.includes(stem))) return '예문에 단어가 없음'
  if ([d.word, d.meaning, d.example, d.translation].some((s) => hasMissing(s) || /[\n?]{2}|\n/.test(s))) return '안경에 없는 글자'
  if (!/[가-힣]/.test(d.meaning) || !/[가-힣]/.test(d.translation) || /[ぁ-ヿ\u4e00-\u9fff]/.test(d.meaning + d.translation)) return '한국어 뜻이 아님'
  if (lang === 'ja' ? !/[ぁ-ヿ\u4e00-\u9fff]/.test(d.word) || hiragana(d.reading) !== d.reading : !/^[A-Za-z][A-Za-z' -]*$/.test(d.word)) return '글자가 맞지 않음'
  if (rowsOf(`${d.word} ${d.reading}`).length > 1 || rowsOf(d.meaning).length > 1 || rowsOf(d.example).length > EXAMPLE_ROWS || rowsOf(d.translation).length > EXAMPLE_ROWS) return '너무 김'
  return ''
}

/** 답을 가린 채 다시 읽게 하고, 그 뜻과 카드의 뜻을 견준다. 통과한 것만 돌려준다 */
export async function check(ask: Ask, lang: Lang, drafts: Draft[]): Promise<Draft[]> {
  if (!drafts.length) return []
  const name = LANGS[lang]
  type Blind = { n: number; reading: string; part: string; meaning: string }
  const blind = readItems<Blind>(await ask(
    `${name} 문장 속 단어를 읽고 뜻을 쓴다. n은 받은 번호. reading은 ${lang === 'ja' ? '단어의 사전형을 히라가나로 읽은 것' : "언제나 '-'"}. part는 그 문장에서의 품사. meaning은 그 문장에서의 짧은 한국어 뜻.`,
    drafts.map((d, i) => `${i + 1}. 단어 ${d.word} / 문장 ${d.example}`).join('\n'), listOf({ n: { type: 'integer' }, reading: text, part: text, meaning: text }), 0), ['n', 'reading', 'part', 'meaning'])
  const read = drafts.flatMap((d, i) => {
    const b = blind.find((x) => x.n === i + 1)
    return b && (lang === 'en' || hiragana(b.reading) === d.reading) ? [{ d, b, n: i + 1 }] : []
  })
  if (!read.length) return []
  type Verdict = { n: number; samePart: boolean; sameMeaning: boolean; translationRight: boolean }
  const verdicts = readItems<Verdict>(await ask(
    `${name} 단어 카드를 엄격하게 검수한다. n은 받은 번호.
samePart: '카드의 뜻'의 한국어 품사가 '문장에서의 품사'와 같은가. 문장에서 명사인데 카드의 뜻이 '~하다'이면 false.
sameMeaning: '카드의 뜻'과 '문장에서의 뜻'이 같은 말인가. 하나라도 다른 뜻이면 false.
translationRight: 번역이 문장의 뜻을 바르게 옮겼는가.
확실하지 않으면 false.`,
    read.map(({ d, b, n }) => `${n}. 단어 ${d.word} / 카드의 뜻: ${d.meaning} / 문장에서의 품사: ${b.part} / 문장에서의 뜻: ${b.meaning} / 문장: ${d.example} / 번역: ${d.translation}`).join('\n'),
    listOf({ n: { type: 'integer' }, samePart: { type: 'boolean' }, sameMeaning: { type: 'boolean' }, translationRight: { type: 'boolean' } }), 0), ['n', 'samePart', 'sameMeaning', 'translationRight'])
  return read.filter(({ n }) => { const v = verdicts.find((x) => x.n === n); return v?.samePart && v.sameMeaning && v.translationRight }).map(({ d }) => d)
}

/** 새 단어 한 묶음. known 이미 만들었거나 뺀 단어의 id */
export async function makeWords(ask: Ask, lang: Lang, turn: number, known: Set<string>): Promise<Word[]> {
  // 겹치는 것은 아래에서 코드로 거른다. 모델에는 최근 것만 알려 준다.
  const avoid = [...known].filter((id) => id.startsWith(`${lang}:`)).slice(-80).map((id) => id.slice(3))
  const seen = new Set(known)
  const drafts = (await draft(ask, lang, TOPICS[turn % TOPICS.length], avoid)).filter((d) => {
    const id = idOf(lang, d.word)
    if (seen.has(id) || fault(d, lang)) return false
    seen.add(id)
    return true
  })
  return (await check(ask, lang, drafts)).map(({ word, reading, meaning, example, translation }) => ({ id: idOf(lang, word), lang, word, reading: lang === 'ja' ? reading : '', meaning, example, translation }))
}
