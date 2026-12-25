// 어떤 단어를 언제 다시 볼지 정한다. 기록은 폰에만 둔다.
import { type Lang, LANGS, type Word } from './words.ts'

/** step 몇 번 이어서 외웠는지, due 다시 볼 날(하루 단위 번호). born 처음 본 날, 아직 안 봤으면 null */
export type Card = { word: Word; step: number; due: number; born: number | null }
/** queue 지금 볼 차례. 맨 앞이 안경에 나온다. open 뜻을 보이는 중인지. dropped 뺀 단어의 id. done 오늘 외운 수 */
export type State = { langs: Lang[]; cards: Card[]; queue: string[]; open: boolean; day: number; done: number; dropped: string[] }
export const EMPTY: State = { langs: ['ja', 'en'], cards: [], queue: [], open: false, day: 0, done: 0, dropped: [] }

/** 하루에 새로 배우는 단어 수 */
export const NEW_PER_DAY = 10
/** 아직 안 본 단어를 언어마다 이만큼 폰에 둔다. 서버가 며칠 꺼져 있어도 쓴다 */
export const KEEP_NEW = 20
/** 외울 때마다 다음에 볼 날까지의 날수 */
const DAYS = [1, 3, 7, 14, 30, 90]
/** 다시 볼 단어는 이만큼 뒤에 나온다 */
const AGAIN_AFTER = 3

export function parseState(raw: string): State {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as State
  if (!Array.isArray(v?.cards) || !Array.isArray(v.queue) || !Array.isArray(v.langs)) throw new Error('저장된 기록을 읽을 수 없음')
  return v
}
/** 폰의 시간대로 센 날. 새벽 4시에 바뀐다 */
export function dayOf(ms: number): number {
  const d = new Date(ms - 4 * 3600_000)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

/** 오늘 볼 것을 채운다. 복습이 먼저고, 새 단어는 두 언어를 번갈아 넣는다 */
export function plan(s: State, day: number): State {
  const fresh = s.day !== day
  const cards = s.cards.filter((c) => s.langs.includes(c.word.lang))
  const kept = (fresh ? [] : s.queue).filter((id) => cards.some((c) => c.word.id === id))
  const rest = cards.filter((c) => !kept.includes(c.word.id))
  const review = rest.filter((c) => c.born !== null && c.due <= day).sort((a, b) => a.due - b.due)
  // 한 언어의 단어가 먼저 만들어져도 하루치를 다 차지하지 않게 언어마다 몫을 둔다.
  const share = NEW_PER_DAY / s.langs.length
  const lanes = s.langs.map((lang) => {
    const mine = cards.filter((c) => c.word.lang === lang)
    const started = mine.filter((c) => c.born === day || (c.born === null && kept.includes(c.word.id))).length
    return rest.filter((c) => c.born === null && c.word.lang === lang).slice(0, Math.max(0, share - started))
  })
  const news: Card[] = []
  for (let i = 0; lanes.some((l) => i < l.length); i++) for (const lane of lanes) if (lane[i]) news.push(lane[i])
  const queue = [...kept, ...[...review, ...news].map((c) => c.word.id)]
  if (!fresh && queue.length === s.queue.length && queue.every((id, i) => id === s.queue[i])) return s
  return { ...s, queue, day, open: s.open && queue[0] === s.queue[0], done: fresh ? 0 : s.done }
}
export const current = (s: State): Card | undefined => s.cards.find((c) => c.word.id === s.queue[0])

export const reveal = (s: State): State => (current(s) && !s.open ? { ...s, open: true } : s)
/** 뜻을 본 뒤 외웠는지 적는다 */
export function grade(s: State, knew: boolean, day: number): State {
  const now = current(s)
  if (!now || !s.open) return s
  const step = knew ? now.step + 1 : 0
  const cards = s.cards.map((c) => (c === now ? { ...c, step, due: knew ? day + DAYS[Math.min(step, DAYS.length) - 1] : day, born: c.born ?? day } : c))
  const [id, ...rest] = s.queue
  const queue = knew ? rest : [...rest.slice(0, AGAIN_AFTER), id, ...rest.slice(AGAIN_AFTER)]
  return { ...s, cards, queue, open: false, done: s.done + (knew ? 1 : 0) }
}

export function add(s: State, words: Word[]): State {
  const had = new Set([...s.cards.map((c) => c.word.id), ...s.dropped])
  const news = words.filter((w) => !had.has(w.id) && w.lang in LANGS)
  return news.length ? { ...s, cards: [...s.cards, ...news.map((word) => ({ word, step: 0, due: 0, born: null }))] } : s
}
/** 잘못된 단어를 뺀다. 다시 나오지 않는다 */
export const drop = (s: State, id: string): State => ({ ...s, cards: s.cards.filter((c) => c.word.id !== id), queue: s.queue.filter((x) => x !== id), open: s.open && s.queue[0] !== id, dropped: [...s.dropped, id] })
/** 가장 모자란 언어에 필요한 새 단어 수 */
export const lacking = (s: State): number => Math.max(0, ...s.langs.map((lang) => KEEP_NEW - s.cards.filter((c) => c.born === null && c.word.lang === lang).length))
