// LG ThinQ API 호출. 문서: https://smartsolution.developer.lge.com/en/apiManage/thinq_connect
import { createHash, randomUUID } from 'node:crypto'

// 비밀값이 아니다. LG 문서가 모두에게 같은 값을 쓰라고 공개한 고정 키다.
const PUBLIC_API_KEY = 'v6GFvkweNo7DK7yD3ylIZ9w52aKBU0eJ7wLXkSR3'
const READ_TIMEOUT_MS = 8_000
const CONTROL_TIMEOUT_MS = 15_000

export type LgDevice = { deviceId: string; deviceInfo?: { deviceType?: string; alias?: string } }

export interface LgApi {
  devices(): Promise<LgDevice[]>
  profile(deviceId: string): Promise<unknown>
  state(deviceId: string): Promise<unknown>
  control(deviceId: string, payload: object): Promise<void>
}

export class LgError extends Error {
  readonly code: string | null
  readonly status: number
  constructor(code: string | null, status: number) {
    super(`LG 오류 ${code ?? '코드 없음'} (HTTP ${status})`)
    this.code = code
    this.status = status
  }
}

export type LgConfig = { token: string; country: string; region?: string }

export function createLg({ token, country, region = 'kic' }: LgConfig, fetcher: typeof fetch = fetch): LgApi {
  // LG는 클라이언트를 자주 새로 만들면 막을 수 있다고 안내한다. 파일을 남기지 않고 늘 같은 값을 쓰려고 토큰의 해시로 만든다.
  const clientId = createHash('sha256').update(`home-appliances:${token}`).digest('hex').slice(0, 32)

  async function request(path: string, timeoutMs: number, payload?: object): Promise<any> {
    const res = await fetcher(`https://api-${region}.lgthinq.com/devices${path}`, {
      method: payload ? 'POST' : 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        'x-country': country,
        'x-message-id': Buffer.from(randomUUID().replaceAll('-', ''), 'hex').toString('base64url'),
        'x-client-id': clientId,
        'x-api-key': PUBLIC_API_KEY,
        'x-service-phase': 'OP',
        ...(payload && { 'content-type': 'application/json', 'x-conditional-control': 'true' }),
      },
      body: payload && JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error',
    })
    const body: any = await res.json().catch(() => null)
    if (!res.ok || body?.error) throw new LgError(body?.error?.code ?? null, res.status)
    if (!body) throw new LgError(null, res.status)
    return body.response
  }

  const at = (deviceId: string) => `/${encodeURIComponent(deviceId)}`
  return {
    devices: async () => {
      const list = await request('', READ_TIMEOUT_MS)
      if (!Array.isArray(list)) throw new LgError(null, 200)
      return list
    },
    profile: (id) => request(`${at(id)}/profile`, READ_TIMEOUT_MS),
    state: (id) => request(`${at(id)}/state`, READ_TIMEOUT_MS),
    control: (id, payload) => request(`${at(id)}/control`, CONTROL_TIMEOUT_MS, payload),
  }
}
