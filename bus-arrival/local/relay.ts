// 서울 버스 서버의 정보를 앱에 전한다. 정류장 검색, 가까운 정류장, 도착 정보 세 가지만 전한다.
import type { Arrival, Arrivals, Bus, NearStation, RelayError, Station } from '../src/bus.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
type Item = Record<string, unknown>

const UPSTREAM = 'http://ws.bus.go.kr/api/rest/stationinfo'
const TIMEOUT_MS = 8000
const ARRIVALS_MS = 20_000
const STATIONS_MS = 24 * 3600_000
const CACHE_MAX = 500
const NEAR_M = 300
const NEAR_MAX = 4

class Failure extends Error {
  code: RelayError
  constructor(code: RelayError) { super(code); this.code = code }
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/** '3분25초후[2번째 전]', '곧 도착', '출발대기', '운행종료' 같은 글을 읽는다 */
export function readArrival(raw: unknown, last: unknown, full: unknown): Arrival | null {
  const message = text(raw)
  if (!message) return null
  const time = message.match(/(?:(\d+)\s*시간\s*)?(?:(\d+)\s*분\s*)?(?:(\d+)\s*초\s*)?후/)
  const sec = time && (time[1] || time[2] || time[3]) ? Number(time[1] ?? 0) * 3600 + Number(time[2] ?? 0) * 60 + Number(time[3] ?? 0)
    : /곧\s*도착/.test(message) ? 0 : null
  const left = message.match(/(\d+)\s*번째\s*전/)
  return {
    sec, left: left ? Number(left[1]) : null, note: sec === null ? message.replace(/\[.*?\]/g, '').trim() || message : '',
    last: text(last) === '1' || message.includes('막차'), full: text(full) === '1',
  }
}

export function readArrivals(items: Item[]): Omit<Arrivals, 'age'> {
  const running = items.filter((x) => text(x.busRouteId) && text(x.rtNm))
  // 순환하거나 되돌아오는 노선은 같은 정류장에 두 번 선다. 정류장 차례와 방향으로 나눈다.
  const twice = (x: Item) => running.filter((y) => text(y.busRouteId) === text(x.busRouteId)).length > 1
  const buses = running.map((x): Bus => ({
    id: twice(x) ? `${text(x.busRouteId)}:${text(x.staOrd)}` : text(x.busRouteId),
    name: twice(x) && text(x.adirection) ? `${text(x.rtNm)}(${text(x.adirection)})` : text(x.rtNm), toward: text(x.adirection),
    first: readArrival(x.arrmsg1, x.isLast1, x.isFullFlag1), second: readArrival(x.arrmsg2, x.isLast2, x.isFullFlag2),
  }))
  return { station: text(items[0]?.stNm), next: [...new Set(items.map((x) => text(x.nxtStn)).filter(Boolean))], buses }
}

export function readStations(items: Item[]): Station[] {
  const found = new Map<string, Station>()
  // 번호가 0이면 버스가 서지 않는 곳이라 도착 정보가 없다.
  for (const x of items) {
    const ars = text(x.arsId).padStart(5, '0')
    if (/^\d{5}$/.test(ars) && ars !== '00000') found.set(ars, { ars, name: text(x.stNm) })
  }
  return [...found.values()]
}

/** 가까운 곳부터 */
export function readNear(items: Item[]): NearStation[] {
  const dist = new Map(items.map((x) => [text(x.arsId).padStart(5, '0'), Number(x.dist)]))
  return readStations(items.map((x) => ({ arsId: x.arsId, stNm: x.stationNm })))
    .map((s) => ({ ...s, dist: Math.round(dist.get(s.ars)!) })).filter((s) => s.name && Number.isFinite(s.dist))
    .sort((a, b) => a.dist - b.dist).slice(0, NEAR_MAX)
}
/** 서울과 그 둘레의 좌표만 받는다. 소수점 네 자리(약 10m)로 줄여 보낸다 */
function readPlace(params: URLSearchParams): { x: string; y: string } | null {
  const x = Number(params.get('x'))
  const y = Number(params.get('y'))
  return x > 126.6 && x < 127.4 && y > 37.3 && y < 37.8 ? { x: x.toFixed(4), y: y.toFixed(4) } : null
}

async function ask(path: string, params: Record<string, string>, rawKey: string, fetcher: Fetch): Promise<Item[]> {
  // 공공데이터포털은 같은 키를 두 가지로 준다. 이미 바꿔 적은 키(%2B)를 넣어도 되게 한다.
  const key = /%[0-9a-f]{2}/i.test(rawKey) ? decodeURIComponent(rawKey) : rawKey
  let body: string
  try {
    const query = new URLSearchParams({ serviceKey: key, ...params, resultType: 'json' })
    const response = await fetcher(`${UPSTREAM}/${path}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    body = await response.text()
  } catch {
    // 주소에 인증키가 들어 있으므로 오류 내용을 남기거나 전하지 않는다.
    throw new Failure('upstream')
  }
  let data: { msgHeader?: { headerCd?: unknown }; msgBody?: { itemList?: Item | Item[] | null } } | null = null
  try { data = JSON.parse(body) } catch { /* 오류는 JSON이 아닌 글로 올 때가 있다 */ }
  const code = text(data?.msgHeader?.headerCd)
  // 4는 결과 없음
  if (!data || (code !== '0' && code !== '4')) {
    if (/LIMITED[_ ]NUMBER|한도|초과/i.test(body)) throw new Failure('quota')
    if (/SERVICE[_ ]KEY|서비스키|인증|Unauthorized|ACCESS[_ ]DENIED/i.test(body)) throw new Failure('key')
    throw new Failure('upstream')
  }
  const list = data.msgBody?.itemList
  return Array.isArray(list) ? list : list ? [list] : []
}

export function createRelay(fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now) {
  const cache = new Map<string, { at: number; value: object }>()

  async function cached<T extends object>(key: string, keep: number, load: () => Promise<T>): Promise<{ value: T; age: number }> {
    const hit = cache.get(key)
    if (hit && now() - hit.at < keep) return { value: hit.value as T, age: now() - hit.at }
    const value = await load()
    cache.delete(key)
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
    cache.set(key, { at: now(), value })
    return { value, age: 0 }
  }

  async function answer(request: Request, key: string): Promise<object> {
    const url = new URL(request.url)
    if (request.method !== 'GET') throw new Failure('bad')
    if (url.pathname === '/near') {
      const place = readPlace(url.searchParams)
      if (!place) throw new Failure('bad')
      return (await cached(`n:${place.x},${place.y}`, STATIONS_MS, async () => ({ stations: readNear(await ask('getStationByPos', { tmX: place.x, tmY: place.y, radius: String(NEAR_M) }, key, fetcher)) }))).value
    }
    const q = (url.searchParams.get('q') ?? '').normalize('NFC').trim()
    const ars = url.searchParams.get('ars') ?? ''
    const isStations = url.pathname === '/stations' && q.length >= 2 && q.length <= 30
    const isArrivals = url.pathname === '/arrivals' && /^\d{5}$/.test(ars)
    if (!isStations && !isArrivals) throw new Failure('bad')
    if (isStations) return (await cached(`s:${q}`, STATIONS_MS, async () => ({ stations: readStations(await ask('getStationByName', { stSrch: q }, key, fetcher)) }))).value
    const { value, age } = await cached(`a:${ars}`, ARRIVALS_MS, async () => readArrivals(await ask('getStationByUid', { arsId: ars }, key, fetcher)))
    return { ...value, age }
  }

  return async (request: Request, key: string): Promise<Response> => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    try {
      return new Response(JSON.stringify(await answer(request, key)), { headers })
    } catch (error) {
      const code: RelayError = error instanceof Failure ? error.code : 'upstream'
      return new Response(JSON.stringify({ error: code }), { status: { bad: 400, quota: 503, key: 503, upstream: 502 }[code], headers })
    }
  }
}
