// 서울시 공공자전거 실시간 대여정보를 앱에 전한다. 전체 대여소를 한 번에 받아 잠깐 기억해 둔다.
import type { Count, Near, RelayError, Station } from '../src/bikes.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
export type Row = Record<string, unknown>
export type Rack = Count & { lat: number; lon: number }

// https로는 연결되지 않는다. 인증키가 주소 안에 들어가므로 주소를 어디에도 남기지 않는다.
const UPSTREAM = 'http://openapi.seoul.go.kr:8088'
const TIMEOUT_MS = 8000
const CACHE_MS = 30_000
/** 한 번에 받을 수 있는 가장 많은 수 */
const PAGE = 1000
const MAX_PAGES = 10
const NEAR_M = 1000
const NEAR_MAX = 5
const IDS_MAX = 40

class Failure extends Error {
  code: RelayError
  constructor(code: RelayError) { super(code); this.code = code }
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

export function readRacks(rows: Row[]): Rack[] {
  return rows.flatMap((x): Rack[] => {
    const id = text(x.stationId)
    // 앞에 붙은 대여소 번호는 좁은 화면에서 뺀다.
    const name = text(x.stationName).replace(/^\d+\.\s*/, '')
    const bikes = text(x.parkingBikeTotCnt)
    if (!id || !name) return []
    return [{ id, name, bikes: /^\d+$/.test(bikes) ? Number(bikes) : null, lat: Number(x.stationLatitude), lon: Number(x.stationLongitude) }]
  })
}

/** 결과가 없는 것은 오류가 아니다. 오류는 json을 달라고 해도 XML로 오기도 한다 */
export function readAnswer(body: string): Row[] {
  let data: { rentBikeStatus?: { RESULT?: { CODE?: unknown }; row?: Row[] }; RESULT?: { CODE?: unknown } } = {}
  try { data = JSON.parse(body) } catch { /* 아래에서 글자로 판단한다 */ }
  const code = text(data.rentBikeStatus?.RESULT?.CODE ?? data.RESULT?.CODE ?? body.match(/<CODE>([^<]+)<\/CODE>/)?.[1])
  if (code === 'INFO-000') return data.rentBikeStatus?.row ?? []
  if (code === 'INFO-200') return []
  throw new Failure(code === 'INFO-100' ? 'key' : code === 'ERROR-337' || /횟수|요청.*초과/.test(body) ? 'quota' : 'upstream')
}

const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 111_000, (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180))

export function nearStations(lat: number, lon: number, racks: Rack[]): Near[] {
  return racks
    .map((r) => ({ id: r.id, name: r.name, bikes: r.bikes, dist: Math.round(meters({ lat, lon }, r)) }))
    .filter((r) => r.dist <= NEAR_M)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, NEAR_MAX)
}

export function findStations(q: string, racks: Rack[]): Station[] {
  const bare = (s: string) => s.replace(/\s/g, '').toLowerCase()
  return racks.filter((r) => bare(r.name).includes(bare(q))).slice(0, 20).map(({ id, name }) => ({ id, name }))
}

export function createRelay(fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now) {
  let cache: { at: number; racks: Rack[] } | undefined
  let loading: Promise<{ at: number; racks: Rack[] }> | undefined

  async function load(key: string) {
    const rows: Row[] = []
    for (let page = 0; page < MAX_PAGES; page++) {
      let body: string
      try {
        const response = await fetcher(`${UPSTREAM}/${encodeURIComponent(key)}/json/bikeList/${page * PAGE + 1}/${(page + 1) * PAGE}/`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
        body = await response.text()
      } catch {
        throw new Failure('upstream')
      }
      // 한 쪽이라도 실패하면 전체를 버린다. 일부만 기억하면 대여소가 사라진 것처럼 보인다.
      const got = readAnswer(body)
      rows.push(...got)
      // list_total_count는 그 쪽의 수라서 쓰지 않는다.
      if (got.length < PAGE) break
    }
    if (!rows.length) throw new Failure('upstream')
    return (cache = { at: now(), racks: readRacks(rows) })
  }

  /** 함께 온 요청은 한 번만 받는다 */
  function snapshot(key: string) {
    if (cache && now() - cache.at < CACHE_MS) return Promise.resolve(cache)
    return (loading ??= load(key).finally(() => { loading = undefined }))
  }

  async function answer(url: URL, key: string): Promise<object> {
    if (url.pathname === '/near') {
      const lat = Number(url.searchParams.get('lat'))
      const lon = Number(url.searchParams.get('lon'))
      // 서울과 그 둘레의 좌표만 받는다.
      if (!(lat > 37.3 && lat < 37.8 && lon > 126.6 && lon < 127.3)) throw new Failure('bad')
      const { at, racks } = await snapshot(key)
      return { stations: nearStations(lat, lon, racks), age: now() - at }
    }
    if (url.pathname === '/stations') {
      const q = (url.searchParams.get('q') ?? '').normalize('NFC').trim()
      if (q.length < 1 || q.length > 30) throw new Failure('bad')
      return { stations: findStations(q, (await snapshot(key)).racks) }
    }
    if (url.pathname === '/bikes') {
      const ids = new Set(url.searchParams.getAll('id'))
      if (!ids.size || ids.size > IDS_MAX) throw new Failure('bad')
      const { at, racks } = await snapshot(key)
      return { stations: racks.filter((r) => ids.has(r.id)).map(({ id, name, bikes }) => ({ id, name, bikes })), age: now() - at }
    }
    throw new Failure('bad')
  }

  return async (request: Request, key: string): Promise<Response> => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    try {
      if (request.method !== 'GET') throw new Failure('bad')
      return new Response(JSON.stringify(await answer(new URL(request.url), key)), { headers })
    } catch (error) {
      const code: RelayError = error instanceof Failure ? error.code : 'upstream'
      return new Response(JSON.stringify({ error: code }), { status: { bad: 400, quota: 503, key: 503, upstream: 502 }[code], headers })
    }
  }
}
