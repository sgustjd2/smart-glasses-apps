// 서버, 수강생 웹, 강사 앱이 함께 쓰는 약속.

export type Reaction = 'ok' | 'hard'
/** 강사에게만 보낸다 */
export type HostQuestion = { id: number; text: string; done: boolean; hidden: boolean }
export type Counts = { ok: number; hard: number; round: number }

export type HostCommand =
  | { type: 'done'; id: number; value: boolean }
  | { type: 'hide'; id: number; value: boolean }
  | { type: 'delete'; id: number }
  | { type: 'newRound'; round: number }
  | { type: 'close' }

export type HostMessage =
  | ({ type: 'counts' } & Counts)
  | { type: 'questions'; questions: HostQuestion[] }

export type StudentCommand =
  | { type: 'react'; value: Reaction | null; round: number }
  | { type: 'ask'; key: string; text: string }

export type AskError = 'empty' | 'long' | 'wait' | 'limit' | 'full'

export type StudentMessage =
  /** 자기 반응. 접속 직후, 바뀔 때마다, 거절됐을 때도 온다 */
  | { type: 'me'; reaction: Reaction | null; round: number }
  | { type: 'full' }
  | { type: 'asked'; key: string }
  | { type: 'askFailed'; key: string; error: AskError; waitMs?: number }

/** 방이 닫혔다. 종료 번호가 늦거나 빠질 수 있어 메시지로도 알린다 */
export type ClosedMessage = { type: 'closed' }

export type OpenedRoom = { code: string; hostKey: string; expiresAt: number }

export const QUESTION_MAX = 100

/** 헷갈리는 글자(0·O, 1·I·L, U·V)와 모음을 뺐다 */
const CODE_CHARS = '23456789BCDFGHJKMNPQRSTVWXZ'
export const CODE_LENGTH = 6
const CODE_PATTERN = new RegExp(`^[${CODE_CHARS}]{${CODE_LENGTH}}$`)

export function makeCode(): string {
  let code = ''
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1))
    // 나머지 연산이 앞 글자에 쏠리지 않게 넘치는 값은 버린다.
    if (byte < 256 - (256 % CODE_CHARS.length)) code += CODE_CHARS[byte % CODE_CHARS.length]
  }
  return code
}

/** 사람이 입력한 코드. 소문자, 공백, 줄표를 받아 준다. 형식이 틀리면 null */
export function parseCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '')
  return CODE_PATTERN.test(code) ? code : null
}

/** 128비트 임의 값. HTTPS가 아닌 시험 주소에서도 되도록 randomUUID를 쓰지 않는다 */
export function makeToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}
export const isToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v)

// 비밀값이 주소에 남지 않도록 WebSocket 하위 프로토콜로 보낸다.
export const PROTOCOL = 'lecture-feedback'
export const protocolsWith = (token: string) => [PROTOCOL, `t.${token}`]
export function tokenFrom(header: string | null): string | null {
  const token = header?.split(',').map((p) => p.trim()).find((p) => p.startsWith('t.'))?.slice(2)
  return isToken(token) ? token : null
}

export const PING = 'ping'
export const PONG = 'pong'

/** WebSocket 종료 번호. CLOSED와 NO_ROOM은 다시 잇지 않는다 */
export const CLOSE = { NO_ROOM: 4404, CLOSED: 4410, BUSY: 4429 } as const
