// 강의 반응판 서버. 방 하나가 Durable Object 하나이고, 이름은 방 코드다.
// 질문, 코드, 비밀값, IP를 로그로 찍지 않는다.
import { DurableObject } from 'cloudflare:workers'
import { CLOSE, makeCode, makeToken, type OpenedRoom, parseCode, PING, PONG, PROTOCOL, tokenFrom } from '../shared/protocol.ts'
import { createRoom, isExpired, isHost, type Room } from '../shared/room.ts'
import { createSession, MAX_SOCKETS, type Who } from '../shared/session.ts'

type Env = {
  ROOMS: DurableObjectNamespace<RoomObject>
  OPEN_LIMIT: RateLimit
  JOIN_LIMIT: RateLimit
  ROOM_TTL_MS: string
}

const HOST = 'host'
const STUDENT = 'student'

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

const upgraded = (webSocket: WebSocket) =>
  new Response(null, { status: 101, webSocket, headers: { 'Sec-WebSocket-Protocol': PROTOCOL } })

/** 브라우저는 거절된 접속의 이유를 알 수 없다. 일단 연결한 뒤 종료 번호로 알린다 */
function refuse(code: number): Response {
  const { 0: client, 1: server } = new WebSocketPair()
  server.accept()
  server.close(code)
  return upgraded(client)
}

export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null
  private session = createSession<WebSocket>({
    hosts: () => this.ctx.getWebSockets(HOST),
    students: (token = STUDENT) => this.ctx.getWebSockets(token),
    tokenOf: (ws) => this.ctx.getTags(ws)[1],
    save: () => this.save(),
    end: () => this.end(),
  })

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
    // 읽기만 한다. 없는 코드를 찔러 본 것만으로 저장 공간이 생기지 않는다.
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>('room')) ?? null
    })
  }

  async open(hostHash: string, ttlMs: number): Promise<number | null> {
    const now = Date.now()
    if (this.room && !isExpired(this.room, now)) return null
    if (this.room) await this.end()
    this.room = createRoom(hostHash, now, now + ttlMs)
    this.save()
    void this.ctx.storage.setAlarm(this.room.expiresAt)
    return this.room.expiresAt
  }

  override async fetch(request: Request): Promise<Response> {
    const asHost = new URL(request.url).pathname.endsWith('/host')
    const token = tokenFrom(request.headers.get('Sec-WebSocket-Protocol'))
    // await는 방을 살피기 전에 끝낸다. 그 사이에 방이 닫힐 수 있다.
    const hash = asHost && token ? await sha256(token) : ''
    const room = this.room
    // 비밀값이 틀린 것과 방이 없는 것을 구분해 주지 않는다.
    if (!room || isExpired(room, Date.now()) || !token || (asHost && !isHost(room, hash))) return refuse(CLOSE.NO_ROOM)
    if (!asHost && this.ctx.getWebSockets().length >= MAX_SOCKETS) return refuse(CLOSE.BUSY)

    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server, asHost ? [HOST] : [STUDENT, token])
    this.session.welcome(room, server, this.whoIs(server))
    return upgraded(client)
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const room = this.room
    if (!room || isExpired(room, Date.now())) return this.end()
    return this.session.receive(room, ws, this.whoIs(ws), raw)
  }

  /** 권한은 접속할 때 정한 꼬리표로만 판단한다. 메시지 내용은 믿지 않는다 */
  private whoIs(ws: WebSocket): Who {
    const [role, token] = this.ctx.getTags(ws)
    return role === HOST ? { role: 'host' } : { role: 'student', token }
  }

  override webSocketClose(ws: WebSocket): void {
    ws.close()
  }

  override async alarm(): Promise<void> {
    await this.end()
  }

  /** 방을 끝내고 저장한 것을 모두 지운다. 예약된 만료 알람도 함께 지워진다 */
  private async end(): Promise<void> {
    this.room = null
    this.session.closeAll(this.ctx.getWebSockets())
    await this.ctx.storage.deleteAll()
  }

  /** 저장이 끝나기 전에는 런타임이 응답을 내보내지 않으므로 기다리지 않아도 된다 */
  private save(): void {
    void this.ctx.storage.put('room', this.room)
  }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
const empty = (status: number) => new Response(null, { status, headers: CORS })

async function openRoom(env: Env): Promise<Response> {
  const hostKey = makeToken()
  const hostHash = await sha256(hostKey)
  for (let i = 0; i < 5; i++) {
    const code = makeCode()
    const expiresAt = await env.ROOMS.get(env.ROOMS.idFromName(code)).open(hostHash, Number(env.ROOM_TTL_MS))
    if (expiresAt) return Response.json({ code, hostKey, expiresAt } satisfies OpenedRoom, { headers: CORS })
  }
  return empty(503)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    // 횟수를 세는 열쇠로만 쓰고 저장하지 않는다.
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local'

    if (pathname === '/api/rooms') {
      if (request.method !== 'POST') return empty(405)
      if (!(await env.OPEN_LIMIT.limit({ key: ip })).success) return empty(429)
      return openRoom(env)
    }
    const match = /^\/api\/rooms\/([^/]+)\/(join|host)$/.exec(pathname)
    if (!match) return empty(404)
    if (request.headers.get('Upgrade') !== 'websocket') return empty(426)
    // 강사와 수강생을 따로 센다. 같은 와이파이의 수강생이 횟수를 다 써도 강사는 다시 들어올 수 있어야 한다.
    if (!(await env.JOIN_LIMIT.limit({ key: `${match[2]}:${ip}` })).success) return refuse(CLOSE.BUSY)
    const code = parseCode(match[1])
    if (!code) return refuse(CLOSE.NO_ROOM)
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request)
  },
} satisfies ExportedHandler<Env>
