// 안경과 반지의 조작 규칙
import type { Card } from './cards.ts'
import { DOUBLE_TAP_MS, LEAD_MS } from './device.ts'
import type { Action } from './input.ts'
import type { Song } from './songs.ts'

/** song 곡의 id, at 보고 있는 카드. null이면 곡 제목. zero 저절로 넘기는 중이면 노래의 0초에 해당하는 시각 */
export type Place = { song: number | null; at: number | null; zero: number | null }
export const START: Place = { song: null, at: null, zero: null }

export const titleOf = (song: number | null): Place => ({ song, at: null, zero: null })

/** 보던 곡이 지워졌으면 첫 곡으로, 가사나 박자가 바뀌었으면 그 곡의 제목으로 간다 */
export function settle(p: Place, before: Song[], after: Song[]): Place {
  const now = after.find((x) => x.id === p.song)
  if (!now) return titleOf(after[0]?.id ?? null)
  const old = before.find((x) => x.id === p.song)
  return old && old.text === now.text && JSON.stringify(old.times) === JSON.stringify(now.times) ? p : titleOf(p.song)
}

/** 시간이 지난 만큼 넘긴다. 마지막 카드에 닿으면 멈춘다 */
export function follow(p: Place, cards: Card[], now: number): Place {
  if (p.zero === null || p.at === null) return p
  let at = p.at
  while (at + 1 < cards.length && cards[at + 1].at! <= now - p.zero + LEAD_MS) at++
  if (at === p.at) return p
  return { ...p, at, zero: at === cards.length - 1 ? null : p.zero }
}

export function createFlow() {
  let tappedAt = -Infinity
  /** 누르기 전 자리. 두 번 누르기 앞에 한 번 누르기가 먼저 올 때 되돌린다 */
  let beforeTap = START

  /** exit가 true면 앱을 끝낸다 */
  return (before: Place, action: Action, ids: number[], cards: Card[], now: number): { place: Place; exit: boolean } => {
    const p = follow(before, cards, now)
    const stay = { place: p, exit: false }
    const go = (place: Place) => ({ place, exit: false })
    // 노래 중에 두 번 누르면 곡 제목으로, 곡 제목에서 두 번 누르면 끝낸다.
    if (action === 'exit') {
      const from = now - tappedAt < DOUBLE_TAP_MS ? beforeTap : p
      tappedAt = -Infinity
      return from.at === null ? { place: from, exit: true } : go(titleOf(from.song))
    }
    if (action === 'refresh' || p.song === null) return stay
    const song = ids.indexOf(p.song)

    if (action === 'tap') {
      if (now - tappedAt < DOUBLE_TAP_MS) return stay
      tappedAt = now
      beforeTap = p
      if (p.at === null) return cards.length ? go({ ...p, at: 0 }) : stay
      const { at } = cards[p.at]
      // 박자가 있으면 시작하거나 멈춘다. 마지막 카드에서는 다음 곡으로 간다.
      if (at !== null && p.at < cards.length - 1) return go({ ...p, zero: p.zero === null ? now - at : null })
      return go(forward(p, cards, ids, song, now))
    }
    if (p.at === null) return go(titleOf(ids[song + (action === 'next' ? 1 : -1)] ?? p.song))
    if (action === 'next') return go(forward(p, cards, ids, song, now))
    return p.at === 0 ? go(titleOf(p.song)) : go(jump(p, cards, p.at - 1, now))
  }
}

/** 저절로 넘기는 중이면 옮긴 카드가 지금 시작하는 것으로 박자를 다시 맞춘다 */
function jump(p: Place, cards: Card[], at: number, now: number): Place {
  const start = cards[at].at
  return { ...p, at, zero: p.zero === null || start === null || at === cards.length - 1 ? null : now - start }
}
function forward(p: Place, cards: Card[], ids: number[], song: number, now: number): Place {
  if (p.at! + 1 < cards.length) return jump(p, cards, p.at! + 1, now)
  // 마지막 곡이 끝나면 그 곡의 제목으로 돌아간다.
  return titleOf(ids[song + 1] ?? p.song)
}
