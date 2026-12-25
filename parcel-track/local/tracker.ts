// tracker.delivery에서 배송 상태를 받는다.
import type { Status } from '../src/parcels.ts'

const URL_ = 'https://apis.tracker.delivery/graphql'
const TIMEOUT_MS = 15_000
const QUERY = `query Track($carrier: ID!, $number: String!) {
  track(carrierId: $carrier, trackingNumber: $number) {
    lastEvent { time description status { code name } location { name } }
  }
}`

export const BAD_KEY = '조회 키가 틀리거나 만료됨'
const MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: BAD_KEY,
  FORBIDDEN: '이 키로는 조회할 수 없습니다',
  NOT_FOUND: '아직 조회되지 않습니다',
  BAD_REQUEST: '택배사와 송장 번호를 확인하세요',
}

type Reply = {
  errors?: { extensions?: { code?: string } }[]
  data?: { track?: { lastEvent?: { time?: string | null; description?: string | null; status: { code: string; name?: string | null }; location?: { name?: string | null } | null } | null } | null } | null
}

/** 받지 못했으면 까닭을 준다 */
export async function track(key: string, carrier: string, number: string): Promise<Status | string> {
  let reply: Reply
  try {
    const response = await fetch(URL_, {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', Authorization: `TRACKQL-API-KEY ${key}` },
      body: JSON.stringify({ query: QUERY, variables: { carrier, number } }),
    })
    if (response.status === 429) return '조회가 너무 잦습니다. 잠시 뒤 누르세요'
    reply = await response.json()
  } catch {
    return '조회 서비스에 연결되지 않습니다'
  }
  // 오류도 200으로 온다.
  if (reply.errors?.length) return MESSAGES[reply.errors[0].extensions?.code ?? ''] ?? '택배사가 답하지 않습니다'
  const event = reply.data?.track?.lastEvent
  if (!event) return MESSAGES.NOT_FOUND
  return { code: event.status.code, time: event.time ? Date.parse(event.time) : null, text: event.description || event.status.name || '', place: event.location?.name ?? '', at: Date.now() }
}
