// 내 컴퓨터의 서버에서 예보를 받는다.
import type { Forecast, RelayError } from './forecast.ts'

const TIMEOUT_MS = 12_000
const MESSAGES: Record<RelayError | 'offline', string> = {
  offline: '내 서버에 연결되지 않습니다',
  quota: '오늘 받을 수 있는 횟수를 다 썼습니다',
  upstream: '예보 서버가 답하지 않습니다',
  bad: '위치를 확인할 수 없습니다',
}

/** message는 화면에 그대로 보여 준다 */
export async function getForecast(lat: number, lon: number): Promise<{ forecast: Forecast; age: number }> {
  let code: RelayError | 'offline' = 'offline'
  try {
    // 예보에는 1km쯤의 위치면 충분하다.
    const response = await fetch(`/relay/forecast?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(MESSAGES[code] ?? MESSAGES.upstream)
}
