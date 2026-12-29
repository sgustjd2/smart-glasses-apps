// 내 컴퓨터의 서버에서 지하철과 버스 정보를 받는다.
import type { Arrivals as BusArrivals, NearStation } from '../../bus-arrival/src/bus.ts'
import type { Arrivals as TrainArrivals, Near } from '../../subway-arrival/src/subway.ts'

const TIMEOUT_MS = 12_000
const MESSAGES: Record<string, string> = {
  offline: '내 서버에 연결되지 않습니다',
  key: '서버의 인증키를 확인해야 합니다',
  quota: '오늘 받을 수 있는 횟수를 다 썼습니다',
  upstream: '교통 정보 서버가 답하지 않습니다',
}

/** code가 nokey면 그쪽 키가 없고, bad면 서울 밖이다 */
export class RelayFailure extends Error {
  code: string
  constructor(code: string) {
    super(MESSAGES[code] ?? MESSAGES.upstream)
    this.code = code
  }
}

async function get<T>(path: string): Promise<T> {
  let code = 'offline'
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body as T
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new RelayFailure(code)
}

export const nearStations = (lat: number, lon: number) => get<{ stations: Near[] }>(`/subway/near?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`).then((r) => r.stations)
export const nearStops = (lat: number, lon: number) => get<{ stations: NearStation[] }>(`/bus/near?x=${lon.toFixed(4)}&y=${lat.toFixed(4)}`).then((r) => r.stations)
export const trainsAt = (station: string) => get<TrainArrivals>(`/subway/arrivals?q=${encodeURIComponent(station)}`)
export const busesAt = (ars: string) => get<BusArrivals>(`/bus/arrivals?ars=${ars}`)
