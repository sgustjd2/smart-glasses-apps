// 내 컴퓨터의 서버에서 역과 도착 정보를 받는다.
import type { Arrivals, Near, RelayError } from './subway.ts'

const TIMEOUT_MS = 12_000
const MESSAGES: Record<RelayError | 'offline', string> = {
  offline: '내 서버에 연결되지 않습니다',
  key: '서버의 인증키를 확인해야 합니다',
  quota: '오늘 받을 수 있는 횟수를 다 썼습니다',
  upstream: '지하철 정보 서버가 답하지 않습니다',
  bad: '역을 다시 골라 주세요',
}

/** message는 화면에 그대로 보여 준다 */
async function get<T>(path: string): Promise<T> {
  let code: RelayError | 'offline' = 'offline'
  try {
    const response = await fetch(`/relay${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body as T
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(MESSAGES[code] ?? MESSAGES.upstream)
}

export const findStations = (q: string) => get<{ stations: string[] }>(`/stations?q=${encodeURIComponent(q)}`).then((r) => r.stations)
export const findNear = (lat: number, lon: number) => get<{ stations: Near[] }>(`/near?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`).then((r) => r.stations)
export const getArrivals = (station: string) => get<Arrivals>(`/arrivals?q=${encodeURIComponent(station)}`)
