// 택배 문자에서 택배사, 송장 번호, 상품, 상태를 읽는다.
import { CARRIERS, type Parcel } from '../src/parcels.ts'

const NAMES: [RegExp, string][] = [
  [/대한통운|CJ\s*택배/i, 'kr.cjlogistics'], [/한진/, 'kr.hanjin'], [/롯데(?:택배|글로벌)/, 'kr.lotte'], [/로젠/, 'kr.logen'], [/우체국|우편물|집배원/, 'kr.epost'], [/쿠팡/, 'kr.coupangls'],
]
// 앞의 것이 먼저다. '배송출발'과 '배송완료 예정'이 함께 있으면 아직 오지 않은 것이다.
const STATES: [RegExp, string][] = [
  [/부재|배달하지 못|배송하지 못|미배달/, 'ATTEMPT_FAIL'],
  [/(?:배송|배달)\s*(?:을|를)?\s*(?:출발|시작|중)|(?:배송|배달|방문|도착|완료)\s*(?:할\s*)?예정/, 'OUT_FOR_DELIVERY'],
  [/(?:배송|배달)\s*(?:이|을|를)?\s*완료|배달했|배송했|문\s*앞에?\s*(?:놓|두|보관)|전달했/, 'DELIVERED'],
  [/접수|발송|출고|집화|상품\s*준비|수거|인수/, 'INFORMATION_RECEIVED'],
]
// 택배를 흉내 낸 사기 문자가 흔히 쓰는 말. 이런 문자는 택배로 넣지 않는다.
const SCAM = /주소[^\n]{0,12}(?:불일치|오류|불명|잘못|수정|변경|확인)|통관|관세|본인\s*확인|반송\s*처리/
const MOVING = /(?:배송|배달)\s*(?:을|를)?\s*(?:출발|시작|중)/
const TODAY = /오늘|금일|\d\s*시/
const LATER = /내일|모레|익일/
/** 단축어가 보낼 문자를 고르는 말. 화면의 안내와 같아야 한다 */
export const TRIGGERS = ['택배', '배송']
const LINK = /(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|kr|net|ly|me|to|link|xyz)\/\S*/gi

/** 날짜가 적혀 있는데 오늘이 아니면 참 */
function otherDay(text: string, at: number): boolean {
  const d = new Date(at)
  const days = [...text.matchAll(/(?<!\d)(\d{1,2})\s*(?:월\s*|\/)(\d{1,2})(?!\d)/g)]
  return !/오늘|금일/.test(text) && days.length > 0 && !days.some((m) => Number(m[1]) === d.getMonth() + 1 && Number(m[2]) === d.getDate())
}

/** 택배 소식이 아니면 null. at은 문자를 받은 때 */
export function readMessage(raw: string, at: number): Parcel | null {
  if (SCAM.test(raw)) return null
  const text = raw.replace(LINK, ' ').normalize('NFC')
  const carrier = NAMES.find(([word]) => word.test(text))?.[1]
  let code = STATES.find(([word]) => word.test(text))?.[1]
  // '내일 배송 예정'이나 다른 날짜가 적힌 것은 아직 배달 중이 아니다.
  if (code === 'OUT_FOR_DELIVERY' && (otherDay(text, at) || (!MOVING.test(text) && (LATER.test(text) || !TODAY.test(text))))) code = 'IN_TRANSIT'
  const number = text.match(/(?:송장|운송장|등기|접수)\s*(?:번호)?\s*[:：\])]?\s*\[?\s*(\d[\d -]{8,18}\d)/)?.[1].replace(/\D/g, '') ?? ''
  if (!carrier || !code) return null
  const name = text.match(/(?:상품명?|품명|상품\s*정보|물품명?)\s*[:：\])]\s*([^\n]+)/)?.[1].trim().slice(0, 30) ?? ''
  // 번호가 없으면 상품 이름으로 가린다. 둘 다 없으면 다른 택배와 섞일 수 있어 날마다 하나로 본다.
  const id = `${carrier}:${number || name || new Date(at).toDateString()}`
  return { id, name: name || CARRIERS[carrier], carrier, number, status: { code, time: at, text: '', place: '', at }, error: '' }
}
