// ExchangeRate-API의 환율을 원화 기준으로 바꿔 앱에 전한다. 인증키는 없고, 몇 시간 기억해 둔다.
import type { Rates, RelayError } from '../src/rates.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

const UPSTREAM = 'https://open.er-api.com/v6/latest/USD'
const TIMEOUT_MS = 8000
const CACHE_MS = 6 * 60 * 60_000

class Failure extends Error {
  code: RelayError
  constructor(code: RelayError) { super(code); this.code = code }
}

export function readRates(body: string): Rates {
  let data: { result?: unknown; time_last_update_unix?: unknown; rates?: Record<string, unknown> }
  try { data = JSON.parse(body) } catch { throw new Failure('upstream') }
  const at = Number(data.time_last_update_unix)
  if (data.result !== 'success' || !(at > 0) || !data.rates) throw new Failure('upstream')
  // 받은 값은 1달러가 그 통화로 얼마인지다. 원화를 기준으로 받으면 값이 너무 작아 자릿수가 잘려 온다.
  const krw = data.rates.KRW
  if (typeof krw !== 'number' || !(krw > 0)) throw new Failure('upstream')
  const won = Object.fromEntries(Object.entries(data.rates).flatMap(([code, v]) => (typeof v === 'number' && v > 0 ? [[code, krw / v]] : [])))
  return { at: at * 1000, won }
}

export function createRelay(fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now) {
  let cache: { got: number; rates: Rates } | undefined
  let loading: Promise<Rates> | undefined

  async function load() {
    let response: Response
    let body: string
    try {
      response = await fetcher(UPSTREAM, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      body = await response.text()
    } catch {
      throw new Failure('upstream')
    }
    if (!response.ok) throw new Failure(response.status === 429 ? 'quota' : 'upstream')
    const rates = readRates(body)
    cache = { got: now(), rates }
    return rates
  }

  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    try {
      if (request.method !== 'GET' || new URL(request.url).pathname !== '/rates') throw new Failure('bad')
      const rates = cache && now() - cache.got < CACHE_MS ? cache.rates : await (loading ??= load().finally(() => { loading = undefined }))
      return new Response(JSON.stringify(rates), { headers })
    } catch (error) {
      const code: RelayError = error instanceof Failure ? error.code : 'upstream'
      return new Response(JSON.stringify({ error: code }), { status: { bad: 400, quota: 503, upstream: 502 }[code], headers })
    }
  }
}
