// 소절을 안경에 한 번에 띄울 만큼 나눈다.
import { BODY_LINES } from './device.ts'
import type { Lyrics } from './lyrics.ts'
import { rowsOf } from './text.ts'

/** at 이 카드로 넘어갈 때(ms). 박자가 없으면 null */
export type Card = { part: string; rows: string[]; at: number | null }

/** 긴 소절의 뒷부분을 이보다 늦게 넘기지 않는다. 소절 뒤에 긴 쉼이 있을 수 있다 */
const LONGEST = 10_000

export function cardsOf({ lines, times }: Lyrics): Card[] {
  return lines.flatMap(({ part, text }, i) => {
    const rows = rowsOf(text)
    if (!rows.length) rows.push('…')
    const count = Math.ceil(rows.length / BODY_LINES)
    const start = times?.[i] ?? null
    const length = Math.min((times?.[i + 1] ?? Infinity) - (start ?? 0), LONGEST)
    return Array.from({ length: count }, (_, n) => ({ part, rows: rows.slice(n * BODY_LINES, (n + 1) * BODY_LINES), at: start === null ? null : start + (length * n) / count }))
  })
}
