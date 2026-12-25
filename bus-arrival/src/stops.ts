// 저장하는 정류장
export type Route = { id: string; name: string }
/** name 직접 붙인 이름, station 정류장 이름, routes 안경에 보여 줄 버스 */
export type Stop = { id: number; ars: string; name: string; station: string; routes: Route[] }
export type AppState = { stops: Stop[] }
export const EMPTY: AppState = { stops: [] }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.stops)) throw new Error('저장된 내용을 읽을 수 없음')
  return { stops: v.stops }
}
/** id가 null이면 맨 뒤에 넣는다 */
export function saveStop(s: AppState, id: number | null, stop: Omit<Stop, 'id'>): { state: AppState; id: number } {
  if (id !== null) return { state: { stops: s.stops.map((x) => (x.id === id ? { ...stop, id } : x)) }, id }
  const next = s.stops.reduce((max, x) => Math.max(max, x.id), 0) + 1
  return { state: { stops: [...s.stops, { ...stop, id: next }] }, id: next }
}
export const deleteStop = (s: AppState, id: number): AppState => ({ stops: s.stops.filter((x) => x.id !== id) })
export function moveStop(s: AppState, id: number, by: 1 | -1): AppState {
  const from = s.stops.findIndex((x) => x.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= s.stops.length) return s
  const stops = [...s.stops]
  ;[stops[from], stops[to]] = [stops[to], stops[from]]
  return { stops }
}
