// 발표 상태를 한곳에 모은다. 파워포인트 슬라이드 쇼가 켜져 있으면 그것을, 아니면 발표 화면의 PDF를 넘긴다.
import type { Deck, Direction, State } from '../shared/protocol.ts'

export type Source = 'pdf' | 'ppt'

export function createRemote(onChange: () => void, now: () => number = Date.now) {
  const decks: Record<Source, Deck | null> = { pdf: null, ppt: null }
  const go: Record<Source, (dir: Direction) => void> = { pdf: () => {}, ppt: () => {} }
  let minutes: number | null = null
  let endAt: number | null = null

  const source = (): Source | null => (decks.ppt ? 'ppt' : decks.pdf ? 'pdf' : null)
  const deck = () => decks.ppt ?? decks.pdf

  return {
    source,
    onGo(from: Source, run: (dir: Direction) => void) { go[from] = run },
    setDeck(from: Source, next: Deck | null) {
      if (JSON.stringify(decks[from]) === JSON.stringify(next)) return
      decks[from] = next
      onChange()
    },
    /** 넘길 것이 없으면 아무것도 하지 않는다. 마지막에서 다음을 보내면 파워포인트가 발표를 끝낸다 */
    move(dir: Direction) {
      const from = source()
      const at = deck()
      if (!from || !at || (dir === 'next' && at.last)) return
      go[from](dir)
    },
    /** 강의 시간(분). null이면 시간을 보여 주지 않는다. 바꾸면 재던 시간은 멈춘다 */
    setMinutes(next: number | null) {
      minutes = next
      endAt = null
      onChange()
    },
    /** 지금부터 잰다 */
    startTimer() {
      endAt = minutes === null ? null : now() + minutes * 60_000
      onChange()
    },
    /** 발표 화면을 전체 화면으로 열 때 부른다. 이미 재고 있으면 그대로 둔다 */
    startTimerOnce() {
      if (endAt === null && minutes !== null) this.startTimer()
    },
    info: () => ({ minutes, running: endAt !== null, leftMs: endAt === null ? null : endAt - now() }),
    state: (): State => ({ type: 'state', deck: deck(), leftMs: endAt === null ? null : endAt - now(), now: now() }),
  }
}
export type Remote = ReturnType<typeof createRemote>
