// Open-Meteo의 날씨와 대기질 예보를 앱에 전한다. 인증키는 없고, 같은 곳의 예보는 잠깐 기억해 둔다.
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import type { Air, Forecast, Hour, RelayError } from '../src/forecast.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

const UPSTREAM = 'https://api.open-meteo.com/v1/forecast'
const AIR_UPSTREAM = 'https://air-quality-api.open-meteo.com/v1/air-quality'
const TIMEOUT_MS = 8000
// 대기질 서버는 연결에 0.3초가 걸릴 때가 있는데, Node는 주소 하나에 0.25초만 기다리고 포기한다.
setDefaultAutoSelectFamilyAttemptTimeout(2000)
const CACHE_MS = 9 * 60_000

class Failure extends Error {
  code: RelayError
  constructor(code: RelayError) { super(code); this.code = code }
}

type Answer = {
  current?: { temperature_2m?: unknown; precipitation?: unknown; snowfall?: unknown }
  hourly?: { time?: unknown[]; temperature_2m?: unknown[]; precipitation?: unknown[]; snowfall?: unknown[]; precipitation_probability?: unknown[] }
}
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function readForecast(body: string): Forecast {
  let data: Answer
  try { data = JSON.parse(body) } catch { throw new Failure('upstream') }
  const temp = number(data.current?.temperature_2m)
  const now = number(data.current?.precipitation)
  const h = data.hourly
  if (temp === null || now === null || !h?.time) throw new Failure('upstream')
  const hours = h.time.flatMap((time, i): Hour[] => {
    const end = number(time)
    // 강수량은 그 시각까지 한 시간의 것이고 기온은 그 시각의 것이다. 기온은 그 시간이 시작할 때의 값을 쓴다.
    const t = number(h.temperature_2m?.[i - 1]) ?? number(h.temperature_2m?.[i])
    const mm = number(h.precipitation?.[i])
    // 값이 빈 시간은 비가 안 온다고 보지 않고 뺀다.
    if (end === null || t === null || mm === null) return []
    return [{ end: end * 1000, temp: t, mm, snow: (number(h.snowfall?.[i]) ?? 0) > 0, chance: number(h.precipitation_probability?.[i]) }]
  })
  if (!hours.length) throw new Failure('upstream')
  return { temp, wet: now > 0, snow: (number(data.current?.snowfall) ?? 0) > 0, hours }
}

const airOf = (pm10: unknown, pm25: unknown): Air | undefined => {
  const [a, b] = [number(pm10), number(pm25)]
  return a === null || b === null ? undefined : { pm10: a, pm25: b }
}

/** 예보에 먼지 값을 붙인다. 읽지 못하면 예보만 그대로 둔다 */
export function addAir(forecast: Forecast, body: string): Forecast {
  let data: { current?: { pm10?: unknown; pm2_5?: unknown }; hourly?: { time?: unknown[]; pm10?: unknown[]; pm2_5?: unknown[] } }
  try { data = JSON.parse(body) } catch { return forecast }
  const h = data?.hourly
  const at = new Map((h?.time ?? []).flatMap((time, i) => {
    const air = airOf(h!.pm10?.[i], h!.pm2_5?.[i])
    return air ? [[number(time), air] as const] : []
  }))
  // 기온처럼 그 시간이 시작할 때의 값을 쓴다.
  const hours = forecast.hours.map((hour) => ({ ...hour, air: at.get(hour.end / 1000 - 3600) }))
  return { ...forecast, air: airOf(data?.current?.pm10, data?.current?.pm2_5), hours }
}

export function createRelay(fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now) {
  const cache = new Map<string, { at: number; forecast: Forecast }>()

  async function forecast(lat: string, lon: string) {
    const key = `${lat},${lon}`
    const hit = cache.get(key)
    if (hit && now() - hit.at < CACHE_MS) return { forecast: hit.forecast, age: now() - hit.at }
    const query = new URLSearchParams({
      latitude: lat, longitude: lon, timeformat: 'unixtime', forecast_hours: '14',
      current: 'temperature_2m,precipitation,snowfall',
      hourly: 'temperature_2m,precipitation,snowfall,precipitation_probability',
    })
    // 먼지는 덤이라, 받지 못해도 비 예보는 보여 준다.
    const airQuery = new URLSearchParams({ latitude: lat, longitude: lon, timeformat: 'unixtime', forecast_hours: '14', current: 'pm10,pm2_5', hourly: 'pm10,pm2_5' })
    const air = fetcher(`${AIR_UPSTREAM}?${airQuery}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '')
    let response: Response
    let body: string
    try {
      response = await fetcher(`${UPSTREAM}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      body = await response.text()
    } catch {
      throw new Failure('upstream')
    }
    if (!response.ok) throw new Failure(response.status === 429 ? 'quota' : 'upstream')
    const value = addAir(readForecast(body), await air)
    if (cache.size >= 200) cache.clear()
    cache.set(key, { at: now(), forecast: value })
    return { forecast: value, age: 0 }
  }

  return async (request: Request): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    try {
      const url = new URL(request.url)
      const lat = Number(url.searchParams.get('lat') ?? NaN)
      const lon = Number(url.searchParams.get('lon') ?? NaN)
      if (request.method !== 'GET' || url.pathname !== '/forecast' || !url.searchParams.get('lat') || !url.searchParams.get('lon') || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Failure('bad')
      // 밖으로는 1km쯤으로 줄인 위치만 보낸다.
      return new Response(JSON.stringify(await forecast(lat.toFixed(2), lon.toFixed(2))), { headers })
    } catch (error) {
      const code: RelayError = error instanceof Failure ? error.code : 'upstream'
      return new Response(JSON.stringify({ error: code }), { status: { bad: 400, quota: 503, upstream: 502 }[code], headers })
    }
  }
}
