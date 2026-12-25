// 내 컴퓨터의 서버에서 정류장과 도착 정보를 받는다.
import type { Arrivals, NearStation, RelayError, Station } from './bus.ts'

/** 설치 파일에는 서버 주소를 넣는다. 서버가 화면까지 줄 때는 비워 둔다 */
const BASE = `${import.meta.env.VITE_SERVER ?? ''}/relay`
const TIMEOUT_MS = 12_000

const MESSAGES: Record<RelayError | 'offline', string> = {
  offline: '내 서버에 연결되지 않습니다',
  key: '서버의 인증키를 확인해야 합니다',
  quota: '오늘 받을 수 있는 횟수를 다 썼습니다',
  upstream: '버스 서버가 답하지 않습니다',
  bad: '정류장을 다시 골라 주세요',
}

/** message는 화면에 그대로 보여 준다 */
async function get<T>(path: string): Promise<T> {
  let code: RelayError | 'offline' = 'offline'
  try {
    const response = await fetch(BASE + path, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body as T
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(MESSAGES[code] ?? MESSAGES.upstream)
}

export const findStations = (q: string) => get<{ stations: Station[] }>(`/stations?q=${encodeURIComponent(q)}`).then((r) => r.stations)
export const findNear = (latitude: number, longitude: number) => get<{ stations: NearStation[] }>(`/near?x=${longitude.toFixed(4)}&y=${latitude.toFixed(4)}`).then((r) => r.stations)
export const getArrivals = (ars: string) => get<Arrivals>(`/arrivals?ars=${ars}`)
