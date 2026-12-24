// 끊기면 다시 잇는 WebSocket. 타이머를 직접 만들지 않고, 밖에서 1초마다 부르는 tick()으로만 움직인다.
// (Even SDK 0.0.16은 전역 타이머를 바꿔 취소가 엉킬 수 있다)
import { PING } from './protocol.ts'

const PING_EVERY_MS = 10_000
/** 이만큼 아무 소식이 없으면 끊긴 것으로 본다 */
const SILENCE_MS = 18_000
const CONNECT_TIMEOUT_MS = 8000
/** 화면으로 돌아왔을 때 이만큼 안에 답이 없으면 새로 잇는다 */
const PROBE_MS = 3000
const RETRY_MS = [1000, 2000, 4000]

/** connecting: 첫 연결 전. lost: 이어졌다가 끊김 */
export type LinkState = 'connecting' | 'online' | 'lost'

type Options = {
  open(): WebSocket
  onMessage(message: any): void
  onState(state: LinkState): void
  now?(): number
}

export function createLink({ open, onMessage, onState, now = Date.now }: Options) {
  let socket: WebSocket | null = null
  let state: LinkState = 'connecting'
  let retries = 0
  let retryAt = 0
  let deadline = 0
  let pingAt = 0

  function setState(next: LinkState) {
    if (state === next) return
    state = next
    onState(next)
  }

  function drop() {
    const old = socket
    socket = null
    old?.close()
    retryAt = now() + RETRY_MS[Math.min(retries++, RETRY_MS.length - 1)]
    if (state === 'online') setState('lost')
  }

  function connect() {
    let ws: WebSocket
    try {
      ws = open()
    } catch {
      return drop()
    }
    socket = ws
    deadline = now() + CONNECT_TIMEOUT_MS
    ws.addEventListener('message', (event) => {
      if (ws !== socket) return
      retries = 0
      deadline = now() + SILENCE_MS
      if (state !== 'online') {
        pingAt = now() + PING_EVERY_MS
        setState('online')
      }
      onMessage(JSON.parse(event.data))
    })
    ws.addEventListener('close', () => { if (ws === socket) drop() })
  }

  function tick() {
    const t = now()
    if (socket && t >= deadline) {
      drop()
      // 오래 멈췄다 깨어난 것이면 기다리지 않고 바로 잇는다.
      if (retries === 1) retryAt = t
    }
    if (!socket && t >= retryAt) connect()
    else if (state === 'online' && t >= pingAt) {
      pingAt = t + PING_EVERY_MS
      socket?.send(PING)
    }
  }

  return {
    tick,
    /** 화면으로 돌아왔을 때 부른다 */
    wake() {
      retryAt = 0
      if (state === 'online' && socket?.readyState === 1) {
        socket.send(PING)
        deadline = Math.min(deadline, now() + PROBE_MS)
      }
      tick()
    },
    /** 보냈으면 true. 끊겨 있으면 버리고 false. 다시 이어진 뒤에 몰아서 보내지 않는다 */
    send(message: unknown): boolean {
      if (state !== 'online' || socket?.readyState !== 1) return false
      socket.send(JSON.stringify(message))
      return true
    },
  }
}
export type Link = ReturnType<typeof createLink>
