// 발표 화면, 노트북 서버, 안경 앱이 함께 쓰는 약속. 안경 앱은 PDF인지 파워포인트인지 모른다.

export type Direction = 'next' | 'prev'

/** 지금 보이는 슬라이드 */
export type Deck = {
  /** 1부터 */
  index: number
  total: number
  title: string
  note: string
  nextTitle: string
  /** 더 넘길 것이 없다. 파워포인트는 남은 애니메이션까지 본다 */
  last: boolean
}

/** 노트북 → 안경. leftMs는 보낸 순간의 남은 시간(넘기면 음수), now는 보낸 순간의 노트북 시각 */
export type State = { type: 'state'; deck: Deck | null; leftMs: number | null; now: number }
/**
 * 안경 → 노트북. at은 민 순간을 노트북 시각으로 어림한 값이다.
 * 와이파이가 잠깐 멈추면 밀기가 쌓였다가 한꺼번에 도착하므로, 노트북이 늦은 것을 버리는 데 쓴다.
 */
export type Go = { type: 'go'; dir: Direction; at: number }
/** 이보다 늦게 도착한 밀기는 버린다 */
export const LATE_MS = 2000

/** 발표 화면 → 노트북 */
export type StageMessage = { type: 'deck'; deck: Deck | null } | { type: 'start' }
/** 노트북 → 발표 화면. replaced: 다른 창에서 새 발표를 열었다 */
export type StageCommand = { type: 'go'; dir: Direction } | { type: 'replaced' }

export const NOTE_MAX = 20_000
export const TITLE_MAX = 200

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100_000 ? (v as number) : 0)

/** 밖에서 온 값을 다듬는다. 쪽 번호가 말이 안 되면 null */
export function parseDeck(raw: any): Deck | null {
  const index = count(raw?.index)
  const total = count(raw?.total)
  if (!index || !total || index > total) return null
  return {
    index, total, title: text(raw.title, TITLE_MAX), note: text(raw.note, NOTE_MAX),
    nextTitle: text(raw.nextTitle, TITLE_MAX), last: raw.last === true,
  }
}

export function parseGo(raw: string): Go | null {
  try {
    const m = JSON.parse(raw)
    return m?.type === 'go' && (m.dir === 'next' || m.dir === 'prev') && Number.isFinite(m.at) ? m : null
  } catch {
    return null
  }
}

/** 안경이 보내면 노트북이 지금 상태로 답한다 */
export const PING = 'ping'
