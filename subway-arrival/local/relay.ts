// 서울시 지하철 실시간 도착정보를 앱에 전한다. 가까운 역과 역 검색은 저장소의 좌표표로 답한다.
import type { Near, RelayError, Train } from '../src/subway.ts'
import alias from './names.json' with { type: 'json' }
import table from './stations.json' with { type: 'json' }

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
type Row = Record<string, unknown>
export type Station = { name: string; lat: number; lon: number }

// https로는 연결되지 않는다. 인증키가 주소 안에 들어가므로 주소를 어디에도 남기지 않는다.
const UPSTREAM = 'http://swopenapi.seoul.go.kr/api/subway'
const TIMEOUT_MS = 8000
const ARRIVALS_MS = 20_000
/** 이보다 오래전에 만든 도착 정보는 버린다 */
const STALE_S = 600
/** 앞 역에 있다는 정보(3~5)는 금방 낡는다 */
const NEXT_STALE_S = 180
const NEAR_M = 1000
const NEAR_MAX = 3

const LINES: Record<string, string> = {
  1001: '1호선', 1002: '2호선', 1003: '3호선', 1004: '4호선', 1005: '5호선', 1006: '6호선', 1007: '7호선', 1008: '8호선', 1009: '9호선',
  1032: 'GTX-A', 1063: '경의중앙', 1065: '공항철도', 1067: '경춘', 1075: '수인분당', 1077: '신분당', 1081: '경강', 1092: '우이신설', 1093: '서해', 1094: '신림',
}

class Failure extends Error {
  code: RelayError
  constructor(code: RelayError) { super(code); this.code = code }
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/** 좌표표의 이름과 도착 정보의 이름이 다른 역. 노선마다 이름이 다른 역은 둘 다 묻는다 */
export const apiNames = (name: string): string[] => (alias as Record<string, string[]>)[name] ?? [name]

export function readTrains(rows: Row[], now: number): Train[] {
  return rows.flatMap((x): Train[] => {
    const code = text(x.arvlCd)
    const age = Math.max(0, (now - Date.parse(`${text(x.recptnDt).replace(' ', 'T')}+09:00`)) / 1000)
    // 2는 이 역을 떠난 열차
    if (code === '2' || age > STALE_S || (['3', '4', '5'].includes(code) && age > NEXT_STALE_S)) return []
    const barvl = Number(x.barvlDt)
    // 0초는 '곧 도착'이 아니라 모른다는 뜻일 때가 많다. 이 역에 들어왔을 때만 0으로 보고, 그 뒤 지난 시간을 뺀다.
    const passed = Number.isFinite(age) ? age : 0
    const sec = barvl > 0 || code === '0' || code === '1' ? Math.round((barvl > 0 ? barvl : 0) - passed) : null
    if (sec !== null && sec < -60) return []
    const [dest = '', toward = ''] = text(x.trainLineNm).replace(/\s*\(급행\)/, '').split(' - ')
    return [{
      line: LINES[text(x.subwayId)] ?? '기타', dir: text(x.updnLine), toward: toward.trim(), // 긴 이름은 두 열차가 한 줄에 들어가게 줄인다.
      dest: dest.replace(/행$/, '').replace(/인천공항(\d)터미널/, '인천공항T$1').trim(),
      // ordkey의 셋째~다섯째 자리가 남은 역 수다.
      stops: Number(text(x.ordkey).slice(2, 5)) || 0,
      sec, note: text(x.arvlMsg2).replace(/\[(\d+)\]/g, '$1').replace(/\s*\(.*\)$/, ''),
      express: /급행|특급/.test(text(x.btrainSttus)), last: text(x.lstcarAt) === '1',
    }]
  })
}

/** 결과가 없는 것은 오류가 아니다 */
export function readAnswer(body: string): Row[] {
  let data: { code?: unknown; errorMessage?: { code?: unknown }; realtimeArrivalList?: Row[] }
  try { data = JSON.parse(body) } catch { throw new Failure('upstream') }
  const code = text(data.errorMessage?.code ?? data.code)
  if (code === 'INFO-000') return data.realtimeArrivalList ?? []
  if (code === 'INFO-200') return []
  const message = text((data as { message?: unknown }).message ?? (data.errorMessage as { message?: unknown } | undefined)?.message)
  throw new Failure(code === 'INFO-100' ? 'key' : code === 'ERROR-337' || /횟수|요청.*초과/.test(message) ? 'quota' : 'upstream')
}

const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 111_000, (a.lon - b.lon) * 111_000 * Math.cos((a.lat * Math.PI) / 180))

/** 가까운 곳부터. 환승역은 한 번만 */
export function nearStations(lat: number, lon: number, stations: Station[]): Near[] {
  // 도착 정보가 같은 이름(서울과 서울역)은 한 곳으로 센다.
  const best = new Map<string, Near>()
  for (const s of stations) {
    const dist = Math.round(meters({ lat, lon }, s))
    const same = apiNames(s.name).join()
    if (dist <= NEAR_M && dist < (best.get(same)?.dist ?? Infinity)) best.set(same, { name: s.name, dist })
  }
  return [...best.values()].sort((a, b) => a.dist - b.dist).slice(0, NEAR_MAX)
}

/** 좌표표에 없는 이름도 그대로 물어볼 수 있게 맨 뒤에 둔다 */
export function findStations(q: string, stations: Station[]): string[] {
  const bare = q.length > 2 ? q.replace(/역$/, '') : q
  const found = [...new Set(stations.map((s) => s.name).filter((n) => n.includes(bare)))].slice(0, 20)
  return found.includes(bare) || found.includes(`${bare}역`) ? found : [...found, bare]
}

export function createRelay(fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now, stations: Station[] = table) {
  const cache = new Map<string, { at: number; trains: Train[] }>()

  async function arrivals(name: string, key: string) {
    const hit = cache.get(name)
    if (hit && now() - hit.at < ARRIVALS_MS) return { trains: hit.trains, age: now() - hit.at }
    // sample 키는 5건까지만 준다.
    const end = key === 'sample' ? 5 : 100
    const rows = await Promise.all(apiNames(name).map(async (station) => {
      let body: string
      try {
        const response = await fetcher(`${UPSTREAM}/${encodeURIComponent(key)}/json/realtimeStationArrival/0/${end}/${encodeURIComponent(station)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
        body = await response.text()
      } catch {
        throw new Failure('upstream')
      }
      return readAnswer(body)
    }))
    const trains = readTrains(rows.flat(), now())
    if (cache.size >= 500) cache.clear()
    cache.set(name, { at: now(), trains })
    return { trains, age: 0 }
  }

  async function answer(url: URL, key: string): Promise<object> {
    const q = (url.searchParams.get('q') ?? '').normalize('NFC').trim()
    if (url.pathname === '/near') {
      const lat = Number(url.searchParams.get('lat'))
      const lon = Number(url.searchParams.get('lon'))
      // 수도권 안의 좌표만 받는다.
      if (!(lat > 36.7 && lat < 38.3 && lon > 126.3 && lon < 127.9)) throw new Failure('bad')
      return { stations: nearStations(lat, lon, stations) }
    }
    if (q.length < 1 || q.length > 30 || /[/\\?#%]/.test(q)) throw new Failure('bad')
    if (url.pathname === '/stations') return { stations: findStations(q, stations) }
    if (url.pathname === '/arrivals') return arrivals(q, key)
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
