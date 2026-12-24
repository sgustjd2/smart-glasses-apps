// 저장하는 여행 목록과, 지금 보여 줄 일정 고르기
import { LEAD_MS } from './device.ts'
import type { Day, Plan } from './plan.ts'

export type Trip = { id: number; name: string; text: string; start: Day | null; savedOn: Day }
export type AppState = { trips: Trip[]; current: number | null }
export const EMPTY: AppState = { trips: [], current: null }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.trips)) throw new Error('저장된 내용을 읽을 수 없음')
  return { trips: v.trips, current: v.trips.some((t) => t.id === v.current) ? v.current : v.trips.at(-1)?.id ?? null }
}
/** id가 null이면 새로 넣고, 저장한 여행을 안경에 띄운다 */
export function saveTrip(s: AppState, id: number | null, trip: Omit<Trip, 'id'>): AppState {
  const target = id ?? s.trips.reduce((max, t) => Math.max(max, t.id), 0) + 1
  const saved = { id: target, ...trip }
  return { trips: id === null ? [...s.trips, saved] : s.trips.map((t) => (t.id === id ? saved : t)), current: target }
}
export const chooseTrip = (s: AppState, id: number): AppState => ({ ...s, current: id })
export function deleteTrip(s: AppState, id: number): AppState {
  const trips = s.trips.filter((t) => t.id !== id)
  return { trips, current: s.current === id ? trips.at(-1)?.id ?? null : s.current }
}

export const today = (now: number): Day => { const t = new Date(now); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() } }
const at = (d: Day, minutes: number) => new Date(d.y, d.m - 1, d.d, 0, minutes).getTime()

/** 폰의 시간대로 본 시작과 끝. 시각이나 날짜가 없으면 null */
export function timesOf(plan: Plan, i: number): { start: number; end: number | null } | null {
  const { span, day } = plan.items[i]
  const date = plan.days[day].date
  return span && date && { start: at(date, span.start), end: span.end === null ? null : at(date, span.end) }
}

export type When = 'before' | 'during' | 'after' | 'unknown'
/** 지금 보여 줄 일정과 여행이 시작됐는지 */
export function focusOf(plan: Plan, now: number): { index: number; when: When } {
  const dated = plan.days.flatMap((d) => (d.date ? [d.date] : []))
  if (!plan.items.length || !dated.length) return { index: 0, when: 'unknown' }
  const dayStarts = dated.map((d) => at(d, 0))
  const first = Math.min(...dayStarts)
  // 자정을 넘긴 일정이 있을 수 있어 하루는 새벽 4시에 끝난다고 본다.
  const dayEnd = (d: Day) => at(d, 28 * 60)
  const timed = plan.items.flatMap((_, i) => { const t = timesOf(plan, i); return t ? [{ i, ...t }] : [] }).sort((a, b) => a.start - b.start)
  const over = Math.max(...dated.map(dayEnd), ...timed.map((t) => t.end ?? t.start))
  if (now >= over) return { index: plan.items.length - 1, when: 'after' }
  const when = now < first ? 'before' : 'during'
  if (when === 'before') return { index: 0, when }

  const next = timed.find((t) => t.start > now)
  if (next && next.start - now <= LEAD_MS) return { index: next.i, when }
  // 가장 최근에 시작한 일정이 아직 끝나지 않았으면 지금 일정이다.
  const latest = timed.filter((t) => t.start <= now).at(-1)
  if (latest && now < (latest.end ?? dayEnd(plan.days[plan.items[latest.i].day].date!))) return { index: latest.i, when }
  // 시각이 없는 날은 그날의 첫 일정을 보여 준다.
  const untimed = plan.items.findIndex((x) => {
    const { date } = plan.days[x.day]
    return !x.span && date && now >= at(date, 0) && now < at(date, 24 * 60)
  })
  return { index: untimed >= 0 ? untimed : next?.i ?? plan.items.length - 1, when }
}
