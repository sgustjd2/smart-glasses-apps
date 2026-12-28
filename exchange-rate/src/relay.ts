// 내 컴퓨터의 서버에서 환율을 받는다.
import type { Rates, RelayError } from './rates.ts'

const TIMEOUT_MS = 12_000
const MESSAGES: Record<RelayError | 'offline', string> = {
  offline: '내 서버에 연결되지 않습니다',
  quota: '잠시 뒤에 다시 받아 주세요',
  upstream: '환율 서버가 답하지 않습니다',
  bad: '환율을 읽지 못했습니다',
}

/** message는 화면에 그대로 보여 준다 */
export async function getRates(): Promise<Rates> {
  let code: RelayError | 'offline' = 'offline'
  try {
    const response = await fetch('/relay/rates', { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(MESSAGES[code] ?? MESSAGES.upstream)
}
