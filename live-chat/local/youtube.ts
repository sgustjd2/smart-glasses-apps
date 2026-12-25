// 유튜브 공식 API(Data API v3)로 공개 방송의 채팅을 읽는다. 앱이 물을 때만 받으므로 쓰지 않으면 하루 한도가 줄지 않는다.
import type { Answer, Message, State } from '../src/chat.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
type Json = Record<string, any>

const API = 'https://www.googleapis.com/youtube/v3'
/** 하루 10,000점, 채팅 한 번에 5점. 6초마다 받으면 세 시간에 9,000점이다 */
const POLL_MS = 6000
/** 방송 찾기는 하루 100번까지다 */
const FIND_MS = 5 * 60_000
const HURRY_MS = 60_000
const RETRY_MS = 15_000
const QUOTA_MS = 10 * 60_000
const KEEP = 300

class Failure extends Error {
  code: State
  reason: string
  constructor(code: State, reason = '') { super(code); this.code = code; this.reason = reason }
}
type Room = {
  who: string; id: string; state: State; title: string; channel: string; chat: string; token: string
  messages: Message[]; seq: number; nextAt: number; foundAt: number; busy: Promise<void> | null
}

/** 이모지만 있는 글과 지워진 글은 null */
export function readMessage(item: Json): Omit<Message, 'seq'> | null {
  const s = item.snippet ?? {}
  const name = String(item.authorDetails?.displayName ?? '').replace(/^@/, '').trim()
  // 채널 이모지는 :이름: 으로 온다.
  const clean = (v: unknown) => String(v ?? '').replace(/:[\w-]+:/g, ' ').replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f]/gu, ' ').replace(/\s+/g, ' ').trim()
  const paid = s.superChatDetails?.amountDisplayString ?? s.superStickerDetails?.amountDisplayString
  const text = clean(s.superChatDetails ? s.superChatDetails.userComment : s.superStickerDetails ? '' : s.displayMessage)
  if (!name || (!text && !paid)) return null
  return { name, text, ...(paid ? { paid: String(paid) } : null) }
}

export function createYoutube(key: string, fetcher: Fetch = (url, init) => fetch(url, init), now = Date.now) {
  let room: Room | null = null
  let made = 0

  async function get(path: string, params: Record<string, string>): Promise<Json> {
    let status = 0
    let body: Json = {}
    try {
      const response = await fetcher(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(10_000) })
      status = response.status
      body = await response.json()
    } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
    if (status === 200) return body
    const reason = String(body.error?.errors?.[0]?.reason ?? '')
    if (/quota|dailyLimit/i.test(reason)) throw new Failure('quota', reason)
    if (status === 401 || /key|accessNotConfigured|forbidden/i.test(reason) || /API key/i.test(body.error?.message ?? '')) throw new Failure('key', reason)
    throw new Failure('upstream', reason)
  }

  async function find(r: Room) {
    let video = r.who.startsWith('v:') ? r.who.slice(2) : ''
    if (!video) {
      if (!r.channel) r.channel = r.who.startsWith('UC') ? r.who : (await get('channels', { part: 'id', forHandle: r.who })).items?.[0]?.id ?? ''
      if (!r.channel) throw new Failure('nochannel')
      video = (await get('search', { part: 'id', channelId: r.channel, eventType: 'live', type: 'video', maxResults: '1' })).items?.[0]?.id?.videoId ?? ''
    }
    const item = video ? (await get('videos', { part: 'snippet,liveStreamingDetails', id: video })).items?.[0] : null
    const chat = item?.liveStreamingDetails?.activeLiveChatId
    if (!chat) { r.state = 'waiting'; return }
    Object.assign(r, { chat, title: String(item.snippet?.title ?? ''), token: '', messages: [], seq: 0, id: `${now()}-${++made}`, state: 'live' })
  }
  async function read(r: Room) {
    const data = await get('liveChat/messages', { liveChatId: r.chat, part: 'snippet,authorDetails', maxResults: '200', ...(r.token ? { pageToken: r.token } : null) })
    r.token = data.nextPageToken ?? r.token
    for (const item of data.items ?? []) {
      const m = readMessage(item)
      if (m) r.messages.push({ ...m, seq: ++r.seq })
    }
    r.messages = r.messages.slice(-KEEP)
    r.state = 'live'
    r.nextAt = now() + Math.max(POLL_MS, Number(data.pollingIntervalMillis) || 0)
    if (data.offlineAt) leave(r)
  }
  function leave(r: Room) {
    r.chat = ''
    r.state = 'waiting'
    r.nextAt = now() + FIND_MS
  }
  async function step(r: Room) {
    try {
      if (!r.chat) {
        r.foundAt = now()
        r.nextAt = now() + FIND_MS
        await find(r)
      }
      if (r.chat) await read(r)
    } catch (error) {
      const f = error instanceof Failure ? error : new Failure('upstream')
      if (r.chat && /liveChat(Ended|NotFound|Disabled)/i.test(f.reason)) return leave(r)
      // 오래된 자리표는 거절된다. 방송을 다시 찾아 처음부터 받는다.
      if (r.chat && /pageToken/i.test(f.reason)) { r.chat = ''; r.nextAt = now() + RETRY_MS; return }
      r.state = f.code
      r.nextAt = now() + (f.code === 'quota' ? QUOTA_MS : f.code === 'nochannel' ? FIND_MS : f.code === 'key' || !r.chat ? HURRY_MS : RETRY_MS)
    }
  }

  /** id와 after는 앱이 마지막으로 받은 방송과 글이다 */
  return async (who: string, id: string, after: number, hurry: boolean): Promise<Answer> => {
    if (room?.who !== who) room = { who, id: '', state: 'waiting', title: '', channel: '', chat: '', token: '', messages: [], seq: 0, nextAt: -Infinity, foundAt: -Infinity, busy: null }
    const r = room
    const due = now() >= r.nextAt || (hurry && !r.chat && r.state !== 'quota' && now() - r.foundAt >= HURRY_MS)
    if (due && !r.busy) r.busy = step(r).finally(() => { r.busy = null })
    if (r.busy) await r.busy
    return { id: r.id, state: r.state, title: r.title, messages: r.messages.filter((m) => r.id !== id || m.seq > after) }
  }
}
