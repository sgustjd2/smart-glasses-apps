// 채팅 목록. 받은 글을 쌓고, 안경에 어디까지 보여 줄지 정한다. 글과 닉네임은 저장하지 않는다.

/** seq 받은 차례, paid 후원 금액 */
export type Message = { seq: number; name: string; text: string; paid?: string }
/** live 방송 중, waiting 방송을 기다림, nochannel 채널을 못 찾음 */
export type State = 'live' | 'waiting' | 'nochannel' | 'key' | 'quota' | 'upstream' | 'offline'
/** id가 바뀌면 다른 방송이거나 서버가 다시 켜진 것이다 */
export type Answer = { id: string; state: State; title: string; messages: Message[] }

/** all 받은 글, shown 화면에 풀어 놓은 마지막 seq, end 멈춰서 보는 마지막 seq. 따라가는 중이면 null */
export type Log = { id: string; all: Message[]; shown: number; end: number | null }
export const EMPTY: Log = { id: '', all: [], shown: 0, end: null }

const KEEP = 500
/** 몰려서 온 글을 이만큼에 나눠 보여 준다(초) */
const SPREAD = 5

export function merge(log: Log, { id, messages }: Pick<Answer, 'id' | 'messages'>): Log {
  const fresh = log.id !== id
  const all = [...(fresh ? [] : log.all), ...messages].slice(-KEEP)
  // 오래 멈춰 두어 보던 글이 밀려났으면 남은 것 가운데 가장 오래된 글을 보여 준다.
  const end = log.end === null ? null : Math.max(log.end, all[0]?.seq ?? 0)
  // 처음 받은 글은 이미 지난 채팅이므로 한꺼번에 보여 준다.
  return fresh ? { id, all, shown: all.at(-1)?.seq ?? 0, end: null } : { ...log, all, end, shown: log.all.length ? log.shown : all.at(-1)?.seq ?? 0 }
}
/** 1초마다 부른다 */
export function reveal(log: Log): Log {
  const left = log.all.filter((m) => m.seq > log.shown)
  return left.length ? { ...log, shown: left[Math.ceil(left.length / SPREAD) - 1].seq } : log
}
/** 화면에 나올 수 있는 글 */
export const visible = (log: Log): Message[] => log.all.filter((m) => m.seq <= (log.end ?? log.shown))
/** 멈춘 뒤로 온 글의 수 */
export const unread = (log: Log): number => (log.end === null ? 0 : log.all.filter((m) => m.seq > log.end!).length)

/** count 지금 화면에 나온 글의 수 */
export function move(log: Log, action: 'tap' | 'prev' | 'next', count: number): Log {
  const list = visible(log)
  if (action === 'tap') return log.end === null ? (list.length ? { ...log, end: log.shown } : log) : { ...log, shown: log.all.at(-1)!.seq, end: null }
  if (action === 'prev') return list.length > count ? { ...log, end: list[list.length - count - 1].seq } : log
  if (log.end === null) return log
  const later = log.all.filter((m) => m.seq > log.end!)
  return later.length > count ? { ...log, end: later[Math.max(count, 1) - 1].seq } : { ...log, shown: log.all.at(-1)!.seq, end: null }
}

/** 채널 이름이나 방송 주소를 하나로 맞춘다. v:영상, @이름, UC채널 번호. 읽지 못하면 빈 글 */
export function readWho(raw: string): string {
  let text = raw.trim()
  try { text = decodeURIComponent(text) } catch { /* %가 든 이름 */ }
  const video = text.match(/(?:[?&]v=|youtu\.be\/|\/live\/|\/video\/|^v:)([\w-]{11})(?![\w-])/)
  if (video) return `v:${video[1]}`
  const channel = text.match(/(?:^|\/channel\/)(UC[\w-]{22})(?![\w-])/)
  if (channel) return channel[1]
  const handle = text.match(/^(?:(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/)?@([\p{L}\p{M}\p{N}._·-]{3,30})(?:[/?].*)?$/u) ?? text.match(/^([\p{L}\p{M}\p{N}._·-]{3,30})$/u)
  return handle ? `@${handle[1]}` : ''
}
