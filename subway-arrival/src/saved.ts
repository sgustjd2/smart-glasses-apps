// 저장한 역과 안경에 볼 차례
import type { Near } from './subway.ts'

export type AppState = { saved: string[] }
export const EMPTY: AppState = { saved: [] }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.saved)) throw new Error('저장된 내용을 읽을 수 없음')
  return { saved: v.saved.filter((x) => typeof x === 'string') }
}
export const addStation = (s: AppState, name: string): AppState => (s.saved.includes(name) ? s : { saved: [...s.saved, name] })
export const removeStation = (s: AppState, name: string): AppState => ({ saved: s.saved.filter((x) => x !== name) })

/** 저장한 역 뒤에, 저장하지 않은 가까운 역을 붙인다 */
export const allStations = (s: AppState, near: Near[]): string[] => [...s.saved, ...near.map((n) => n.name).filter((n) => !s.saved.includes(n))]
/** 지금 있는 곳에서 볼 역. 저장한 역이 가까이 있으면 그것이 먼저다 */
export const pickNear = (s: AppState, near: Near[]): string | null => (near.find((n) => s.saved.includes(n.name)) ?? near[0])?.name ?? null
