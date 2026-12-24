// 접속한 사람의 메시지를 강의방 규칙에 연결한다. Cloudflare 서버와 노트북 서버가 함께 쓴다.
// 연결 관리, 저장, 방 끝내기는 서버마다 다르므로 io로 받는다.
import type { ClosedMessage, HostCommand, HostMessage, StudentCommand, StudentMessage } from './protocol.ts'
import { CLOSE } from './protocol.ts'
import {
  ask, counts, hostQuestions, newRound, react, reactionOf, removeQuestion, type Room, setDone, setHidden,
} from './room.ts'

export const MAX_SOCKETS = 400
const MAX_MESSAGE = 2000
/** 연결 하나가 10초에 보낼 수 있는 메시지 수 */
const BURST = { count: 40, ms: 10_000 }

type Socket = { send(text: string): void; close(code?: number): void }
/** 접속할 때 정한다. 메시지 내용으로는 바뀌지 않는다 */
export type Who = { role: 'host' } | { role: 'student'; token: string }

type Io<S> = {
  hosts(): S[]
  /** token을 주면 그 폰의 연결만 */
  students(token?: string): S[]
  tokenOf(ws: S): string
  save(): void
  end(): void | Promise<void>
}

export function createSession<S extends Socket>(io: Io<S>) {
  const bursts = new WeakMap<S, { since: number; count: number }>()

  function isBurst(ws: S): boolean {
    const now = Date.now()
    let burst = bursts.get(ws)
    if (!burst || now - burst.since > BURST.ms) bursts.set(ws, (burst = { since: now, count: 0 }))
    return ++burst.count > BURST.count
  }

  function send(message: StudentMessage | HostMessage | ClosedMessage, to: S[]): void {
    const json = JSON.stringify(message)
    for (const ws of to) {
      try {
        ws.send(json)
      } catch {
        // 이미 끊긴 연결. 다시 붙으면 전체 상태를 받는다.
      }
    }
  }
  const toStudents = (message: StudentMessage, to: S[]) => send(message, to)
  const toHosts = (message: HostMessage, to = io.hosts()) => send(message, to)
  const sendMe = (room: Room, token: string, to: S[]) =>
    toStudents({ type: 'me', reaction: reactionOf(room, token), round: room.round }, to)

  function onHost(room: Room, c: HostCommand): void | Promise<void> {
    let changed = false
    switch (c.type) {
      case 'done':
        changed = setDone(room, c.id, c.value === true)
        break
      case 'hide':
        changed = setHidden(room, c.id, c.value === true)
        break
      case 'delete':
        changed = removeQuestion(room, c.id)
        break
      case 'newRound':
        if (!newRound(room, c.round)) return
        io.save()
        toHosts({ type: 'counts', ...counts(room) })
        for (const ws of io.students()) sendMe(room, io.tokenOf(ws), [ws])
        return
      case 'close':
        return io.end()
    }
    if (!changed) return
    io.save()
    toHosts({ type: 'questions', questions: hostQuestions(room) })
  }

  function onStudent(room: Room, ws: S, token: string, c: StudentCommand): void {
    const now = Date.now()
    if (c.type === 'react') {
      if (c.value !== 'ok' && c.value !== 'hard' && c.value !== null) return
      const result = react(room, token, c.value, c.round, now)
      if (result === 'full') return toStudents({ type: 'full' }, [ws])
      if (result === 'changed') {
        io.save()
        toHosts({ type: 'counts', ...counts(room) })
      }
      // 거절됐어도 서버가 가진 값을 돌려줘 화면을 맞춘다. 같은 폰의 다른 탭에도 보낸다.
      sendMe(room, token, result === 'changed' ? io.students(token) : [ws])
    } else if (c.type === 'ask') {
      if (typeof c.text !== 'string' || typeof c.key !== 'string' || c.key.length > 40) return
      const result = ask(room, token, c.key, c.text, now)
      if (!result.ok) {
        const { error, waitMs } = result
        return toStudents({ type: 'askFailed', key: c.key, error, waitMs }, [ws])
      }
      if (result.added) {
        io.save()
        toHosts({ type: 'questions', questions: hostQuestions(room) })
      }
      toStudents({ type: 'asked', key: c.key }, [ws])
    }
  }

  return {
    /** 접속 직후 현재 상태 전체를 보낸다 */
    welcome(room: Room, ws: S, who: Who): void {
      if (who.role === 'student') return sendMe(room, who.token, [ws])
      toHosts({ type: 'counts', ...counts(room) }, [ws])
      toHosts({ type: 'questions', questions: hostQuestions(room) }, [ws])
    },
    receive(room: Room, ws: S, who: Who, raw: unknown): void | Promise<void> {
      if (isBurst(ws)) return ws.close(CLOSE.BUSY)
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return
      let command: unknown
      try {
        command = JSON.parse(raw)
      } catch {
        return
      }
      if (typeof command !== 'object' || command === null) return
      if (who.role === 'host') return onHost(room, command as HostCommand)
      onStudent(room, ws, who.token, command as StudentCommand)
    },
    /** 종료 번호가 늦거나 빠질 수 있어 메시지를 먼저 보낸다 */
    closeAll(all: S[]): void {
      send({ type: 'closed' }, all)
      for (const ws of all) ws.close(CLOSE.CLOSED)
    },
  }
}
