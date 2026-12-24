// 노트북의 강의방. 메모리에만 있고 파일로 저장하지 않는다. 한 번에 하나만 연다.
import { createHash } from 'node:crypto'
import type { WebSocket } from 'ws'
import { CLOSE, makeCode, makeToken, type OpenedRoom, PING, PONG } from '../shared/protocol.ts'
import { createRoom, isExpired, isHost, type Room } from '../shared/room.ts'
import { createSession, MAX_SOCKETS, type Who } from '../shared/session.ts'

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

export function createClassroom(ttlMs: number) {
  let room: Room | null = null
  let opened: OpenedRoom | null = null
  const people = new Map<WebSocket, { who: Who; alive: boolean }>()

  const pick = (role: Who['role'], token?: string) => [...people]
    .filter(([, { who }]) => who.role === role && (!token || (who.role === 'student' && who.token === token)))
    .map(([ws]) => ws)

  const session = createSession<WebSocket>({
    hosts: () => pick('host'),
    students: (token) => pick('student', token),
    tokenOf: (ws) => {
      const who = people.get(ws)?.who
      return who?.role === 'student' ? who.token : ''
    },
    save: () => {},
    end,
  })

  function end(): void {
    room = opened = null
    session.closeAll([...people.keys()])
    people.clear()
  }
  const endIfExpired = () => { if (room && isExpired(room, Date.now())) end() }

  return {
    /** 열려 있으면 그 방을 돌려준다. 강사 폰이 QR을 다시 찍어 저장한 값을 잃어도 강의가 끊기지 않는다 */
    open(): OpenedRoom {
      endIfExpired()
      if (opened) return opened
      const now = Date.now()
      const hostKey = makeToken()
      room = createRoom(sha256(hostKey), now, now + ttlMs)
      return (opened = { code: makeCode(), hostKey, expiresAt: room.expiresAt })
    },

    join(ws: WebSocket, role: Who['role'], code: string | null, token: string | null): void {
      endIfExpired()
      if (!room || code !== opened?.code || !token || (role === 'host' && !isHost(room, sha256(token)))) {
        return ws.close(CLOSE.NO_ROOM)
      }
      if (role === 'student' && people.size >= MAX_SOCKETS) return ws.close(CLOSE.BUSY)
      const who: Who = role === 'host' ? { role } : { role, token }
      const person = { who, alive: true }
      people.set(ws, person)
      ws.on('close', () => people.delete(ws))
      ws.on('pong', () => { person.alive = true })
      ws.on('message', (data, isBinary) => {
        // 끝난 방의 연결은 목록에서 빠져 있다. 닫히는 사이에 온 메시지를 새 방에 넣지 않는다.
        if (!room || !people.has(ws) || ws.readyState !== ws.OPEN) return
        person.alive = true
        if (isBinary) return
        const text = data.toString()
        if (text === PING) return ws.send(PONG)
        if (isExpired(room, Date.now())) return end()
        void session.receive(room, ws, who, text)
      })
      session.welcome(room, ws, who)
    },

    end,
    /** 1초마다 부른다 */
    tick: endIfExpired,
    /** 30초마다 부른다. 와이파이를 벗어나 말없이 사라진 폰을 정리한다 */
    sweep(): void {
      for (const [ws, person] of people) {
        if (!person.alive) {
          ws.terminate()
          continue
        }
        person.alive = false
        ws.ping()
      }
    },
    info: () => ({
      code: opened?.code ?? null,
      hosts: pick('host').length,
      students: new Set([...people.values()].map(({ who }) => who.role === 'student' && who.token).filter(Boolean)).size,
    }),
  }
}
export type Classroom = ReturnType<typeof createClassroom>
