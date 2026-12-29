// 안경에 띄울 글을 만든다.
import type { Big } from './big.ts'
import { kanaToHangul } from './kana.ts'
import { current, type State } from './study.ts'
import { oneLine } from './text.ts'
import { hiragana, LANGS, type Word } from './words.ts'

/** 위에서부터 남은 수, 본문. hint가 있으면 제목 대신 띄우고, hintBright면 밝게 한다. focus는 밝게 보일 줄.
 *  big은 크게 보여 줄 때의 글이고, 큰 글자를 못 쓰면 위의 글을 그대로 쓴다. of가 바뀌면 화면을 다시 만든다 */
export type GlassesView = { bar?: string; frame?: boolean; status: string; body: string; hint: string; hintBright: boolean; focus?: number; big?: { of: string; items: Big[]; body: string; hint?: string; focus?: number } }

const JAPANESE = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif'

/** 이 가나만 남으면 조사로 읽히므로 낱말의 소리를 따로 적는다 */
const NOT_PARTICLE: Record<string, string> = { は: '하', へ: '헤', では: '데하', には: '니하', とは: '토하' }

/** 한자와 가나가 만나는 곳에서 읽기를 나눈다. '思う'의 う나 '受け入れる'의 い는 앞 소리를 늘이는 것이 아니다 */
function pieces(word: string, reading: string): string[] {
  const runs = word.match(/[\p{Script=Han}々]+|[^\p{Script=Han}々]+/gu) ?? []
  const pattern = runs.map((r) => (/[\p{Script=Han}々]/u.test(r) ? '(.+?)' : `(${hiragana(r)})`)).join('')
  const parts = reading.match(new RegExp(`^${pattern}$`))?.slice(1) ?? [reading]
  return parts.reduce<string[]>((out, part) => {
    if (out.length && !/^[あいうえお]/.test(part)) out[out.length - 1] += part
    else out.push(part)
    return out
  }, [])
}

/** 일본어 읽기와 한글 발음 */
export function soundOf({ word, reading }: Word): string {
  const sounds = reading ? pieces(word, reading).map((p) => NOT_PARTICLE[p] ?? kanaToHangul(p)) : []
  const hangul = sounds.every((x) => x !== null) ? sounds.join('') : ''
  return [reading === word ? '' : reading, hangul].filter(Boolean).join(' · ')
}

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 12); return '━'.repeat(n) + '─'.repeat(12 - n) }
/** 오늘 외운 만큼의 막대와, 뜻을 볼 때의 테두리. 볼 단어가 없으면 비운다 */
export function decorOf(s: State): Pick<GlassesView, 'bar' | 'frame'> {
  if (!current(s)) return {}
  const total = s.done + s.queue.length
  return { bar: `${barOf(s.done, total)}  외움 ${s.done}/${total}`, frame: s.open }
}

/** trouble 서버에서 단어를 받지 못한 까닭 */
export function glassesView(s: State, making: boolean, trouble: string): GlassesView {
  const card = current(s)
  const notice = (body: string): GlassesView => ({ status: '오늘의 단어', body, hint: ' ', hintBright: false, focus: 0 })
  if (!card) {
    const left = s.cards.some((c) => s.langs.includes(c.word.lang))
    if (left) return notice(`오늘 볼 단어를 다 봤습니다\n외운 단어 ${s.done}개`)
    return notice(trouble || (making ? '컴퓨터가 단어를 만드는 중입니다\n2분쯤 걸립니다' : '단어를 받는 중입니다'))
  }
  const w = card.word
  const status = oneLine(`${LANGS[w.lang]} ${card.born === null ? '새 단어' : '복습'} · ${s.queue.length}개 남음`)
  if (!s.open) return { status, body: oneLine(w.word), hint: ' ', hintBright: false,
    big: { of: w.word, items: [{ value: w.word, notes: [], ...(w.lang === 'ja' ? { font: JAPANESE } : null) }], body: ' ' } }
  // 뜻을 볼 때는 단어와 소리를 제목 자리에 밝게 둔다.
  return { status, body: [w.meaning, w.example, w.translation].map(oneLine).join('\n'), hint: oneLine([w.word, soundOf(w)].filter(Boolean).join(' ')), hintBright: true, focus: 0 }
}
