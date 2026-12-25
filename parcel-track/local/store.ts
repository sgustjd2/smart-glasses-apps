// 택배 목록을 이 컴퓨터의 파일에 저장한다.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { CARRIERS, isDone, type Parcel, type Status } from '../src/parcels.ts'

/** 배달이 끝난 택배는 이만큼 뒤에 목록에서 뺀다 */
const KEEP_DONE_MS = 2 * 24 * 3600_000
/** 소식이 끊긴 택배도 언젠가는 뺀다 */
const KEEP_MS = 21 * 24 * 3600_000

export function createStore(file: string) {
  let parcels: Parcel[] = []
  try { parcels = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  function save() {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(`${file}.new`, JSON.stringify(parcels), { mode: 0o600 })
    renameSync(`${file}.new`, file)
  }
  const later = (a: Status, b: Status) => ((a.time ?? a.at) >= (b.time ?? b.at) ? a : b)
  return {
    list(now: number): Parcel[] {
      return parcels.filter((p) => now - (p.status.time ?? p.status.at) < (isDone(p) ? KEEP_DONE_MS : KEEP_MS))
    },
    /** 문자에서 읽은 것을 넣는다. 늦게 온 옛 소식이 새 상태를 덮지 않는다 */
    merge(p: Parcel) {
      const old = parcels.find((x) => x.id === p.id)
      const named = p.name !== CARRIERS[p.carrier]
      parcels = old ? parcels.map((x) => (x === old ? { ...x, name: named ? p.name : x.name, status: isDone(x) ? x.status : later(p.status, x.status) } : x)) : [...parcels, p]
      save()
    },
    checked(id: string, result: Status | string) {
      parcels = parcels.map((x) => (x.id !== id ? x : typeof result === 'string' ? { ...x, error: result } : { ...x, status: result, error: '' }))
      save()
    },
    remove(id: string) { parcels = parcels.filter((x) => x.id !== id); save() },
  }
}
