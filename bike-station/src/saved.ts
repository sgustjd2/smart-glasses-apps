// 저장한 대여소와 안경에 볼 차례
import type { Near, Station } from './bikes.ts'

export type AppState = { saved: Station[] }
export const EMPTY: AppState = { saved: [] }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.saved)) throw new Error('저장된 내용을 읽을 수 없음')
  return { saved: v.saved.filter((x) => typeof x?.id === 'string' && typeof x.name === 'string') }
}
export const addStation = (s: AppState, { id, name }: Station): AppState => (s.saved.some((x) => x.id === id) ? s : { saved: [...s.saved, { id, name }] })
export const removeStation = (s: AppState, id: string): AppState => ({ saved: s.saved.filter((x) => x.id !== id) })

/** 가까운 곳부터, 그 뒤에 가깝지 않은 저장한 곳 */
export const allStations = (s: AppState, near: Near[]): Station[] => [...near, ...s.saved.filter((x) => !near.some((n) => n.id === x.id))]
/** 지금 있는 곳에서 먼저 볼 대여소. 저장한 곳이 가까이 있으면 그것이 먼저다 */
export const pickNear = (s: AppState, near: Near[]): string | null => (near.find((n) => s.saved.some((x) => x.id === n.id)) ?? near[0])?.id ?? null
