// 역 좌표표(stations.json)를 다시 만든다. 서울 열린데이터광장 인증키가 필요하다. 새 역이 생기면 names.json의 이름도 확인한다.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { askKey } from './server.ts'

const key = process.env.SEOUL_OPEN_KEY || process.env.SEOUL_SUBWAY_API_KEY || (process.stdin.isTTY ? await askKey('일반 인증키') : '')
if (!key) {
  console.error('SEOUL_OPEN_KEY가 없습니다.')
  process.exit(1)
}
type Row = { BLDN_NM: string; LAT: string; LOT: string }
const response = await fetch(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/subwayStationMaster/1/1000/`, { signal: AbortSignal.timeout(20_000) })
  // 주소에 인증키가 있으므로 오류 내용을 출력하지 않는다.
  .catch(() => null)
const data = response && ((await response.json().catch(() => null)) as { subwayStationMaster?: { list_total_count: number; row: Row[] } } | null)
const master = data?.subwayStationMaster
if (!master || master.row.length < master.list_total_count) {
  console.error('좌표를 모두 받지 못했습니다. 일반 인증키인지 확인하세요.')
  process.exit(1)
}
const rows = master.row
  .map((x) => ({ name: x.BLDN_NM.trim(), lat: Number(x.LAT), lon: Number(x.LOT) }))
  .filter((x) => x.name && x.lat > 0 && x.lon > 0)
writeFileSync(join(import.meta.dirname, 'stations.json'), JSON.stringify(rows) + '\n')
console.log(`역 ${new Set(rows.map((x) => x.name)).size}곳(${rows.length}줄)을 저장했습니다.`)
