// 내 컴퓨터의 서버에서 대여소와 자전거 수를 받는다.
import type { Count, Near, RelayError, Station } from './bikes.ts'

const TIMEOUT_MS = 20_000
const MESSAGES: Record<RelayError | 'offline', string> = {
  offline: '내 서버에 연결되지 않습니다',
  key: '서버의 인증키를 확인해야 합니다',
  quota: '오늘 받을 수 있는 횟수를 다 썼습니다',
  upstream: '서울시 서버가 답하지 않습니다',
  bad: '대여소를 다시 골라 주세요',
}

export class Failed extends Error {
  code: RelayError | 'offline'
  constructor(code: RelayError | 'offline') { super(MESSAGES[code] ?? MESSAGES.upstream); this.code = code }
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
  throw new Failed(code)
}

export const findStations = (q: string) => get<{ stations: Station[] }>(`/stations?q=${encodeURIComponent(q)}`).then((r) => r.stations)
export const findNear = (lat: number, lon: number) => get<{ stations: Near[]; age: number }>(`/near?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`)
export const getBikes = (ids: string[]) => get<{ stations: Count[]; age: number }>(`/bikes?${ids.map((id) => `id=${encodeURIComponent(id)}`).join('&')}`)
