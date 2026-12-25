// 서버와 앱이 함께 쓰는 도착 정보의 모양

/** sec 도착까지 남은 초. 없으면 note를 그대로 보여 준다. left 남은 정거장 */
export type Arrival = { sec: number | null; left: number | null; note: string; last: boolean; full: boolean }
export type Bus = { id: string; name: string; toward: string; first: Arrival | null; second: Arrival | null }
/** ars 정류소 번호 다섯 자리 */
export type Station = { ars: string; name: string }
/** dist 내 위치에서 떨어진 거리(m) */
export type NearStation = Station & { dist: number }
/** age 버스 서버에서 받은 지 지난 시간(ms) */
export type Arrivals = { station: string; next: string[]; buses: Bus[]; age: number }
/** key 인증키 문제, quota 하루 한도, upstream 버스 서버 문제, bad 잘못된 요청 */
export type RelayError = 'key' | 'quota' | 'upstream' | 'bad'
