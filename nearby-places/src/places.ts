// 앱에 담아 둔 장소에서 가까운 곳을 찾는다. 위치는 여기 밖으로 나가지 않는다.

export const KINDS = [
  { id: 'convenience', name: '편의점' },
  { id: 'toilets', name: '화장실' },
  { id: 'cafe', name: '카페' },
  { id: 'pharmacy', name: '약국' },
]
/** [종류 번호, 위도, 경도, 이름, 손님만 쓰는 곳이면 1] */
export type Row = [number, number, number, string, number?]
export type Data = { date: string; places: Row[] }
export type At = { latitude: number; longitude: number }
export type Found = { name: string; meters: number; direction: string; customers: boolean }

/** 이보다 먼 곳은 걸어갈 곳으로 보지 않는다 */
export const MAX_METERS = 2000
const DIRECTIONS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서']

/** 직선거리(m)와 지도 방위. 걸어서 찾을 만한 거리에서는 평면으로 계산해도 충분하다 */
export function relative(at: At, lat: number, lon: number) {
  const north = (lat - at.latitude) * 111_200
  const east = (lon - at.longitude) * 111_200 * Math.cos((at.latitude * Math.PI) / 180)
  const degrees = (Math.atan2(east, north) * 180) / Math.PI
  return { meters: Math.hypot(north, east), direction: DIRECTIONS[Math.round((degrees + 360) / 45) % 8] }
}

export function nearest(data: Data, kind: number, at: At, count: number): Found[] {
  return data.places
    .flatMap(([k, lat, lon, name, customers]) => (k === kind ? [{ name: name || (KINDS[kind].id === 'toilets' ? '공중화장실' : KINDS[kind].name), customers: customers === 1, ...relative(at, lat, lon) }] : []))
    .filter((p) => p.meters <= MAX_METERS)
    .sort((a, b) => a.meters - b.meters)
    .slice(0, count)
}

export const distanceText = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : `${(m / 1000).toFixed(1)}km`)
