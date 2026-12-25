// 서버와 앱이 함께 쓰는 택배의 모양

/** code 서비스와 같은 상태 이름, time은 택배사가 기록한 때(ms), at은 서버가 알게 된 때 */
export type Status = { code: string; time: number | null; text: string; place: string; at: number }
/** id 택배사와 송장 번호. number 송장 번호. 문자에 없으면 빈 글 */
export type Parcel = { id: string; name: string; carrier: string; number: string; status: Status; error: string }

export const CARRIERS: Record<string, string> = {
  'kr.cjlogistics': 'CJ대한통운', 'kr.epost': '우체국택배', 'kr.coupangls': '쿠팡', 'kr.hanjin': '한진택배', 'kr.lotte': '롯데택배', 'kr.logen': '로젠택배',
}
export const isDone = (p: Parcel) => p.status.code === 'DELIVERED'
const rank = (p: Parcel) => (isDone(p) ? 2 : ['OUT_FOR_DELIVERY', 'AVAILABLE_FOR_PICKUP', 'ATTEMPT_FAIL'].includes(p.status.code) ? 0 : 1)
/** 곧 받을 것부터, 그 안에서는 새 소식부터. 받은 것은 맨 뒤 */
export const inOrder = (parcels: Parcel[]): Parcel[] => [...parcels].sort((a, b) => rank(a) - rank(b) || (b.status.time ?? b.status.at) - (a.status.time ?? a.status.at))
