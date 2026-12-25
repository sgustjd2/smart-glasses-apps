// 안경 마이크의 소리를 모아 서버로 보낸다. 보내지 못한 것은 지니고 있다가 다시 보낸다.

/** 16kHz, 16비트 */
export const BYTES_PER_SEC = 32_000
const SEND_MAX = 1_000_000
/** 이만큼(약 20분) 넘게 보내지 못하면 폰의 메모리를 지키려고 새 소리를 버린다 */
export const HOLD_MAX = 20 * 60 * BYTES_PER_SEC
const GAP_MS = 3000
const FRESH_MS = 8000

/** 서버에 있는 크기를 돌려준다. 받지 못했으면 null */
export type Send = (offset: number, bytes: Uint8Array) => Promise<number | null>

export function createRecorder(send: Send, onGap: (sec: number, lostSec: number) => void, base = 0, openedAt = Date.now()) {
  let waiting: Uint8Array[] = []
  let held = 0
  let sending = false
  let heardAt: number | null = null
  let sentAt = -Infinity
  let dropped = 0

  const seconds = () => (base + held) / BYTES_PER_SEC
  function took(n: number) {
    held -= n
    while (n > 0) {
      if (waiting[0].length > n) { waiting[0] = waiting[0].subarray(n); return }
      n -= waiting.shift()!.length
    }
  }
  return {
    /** 지금까지 녹음한 길이(초) */
    seconds,
    push(bytes: Uint8Array, now: number) {
      if (heardAt !== null && now - heardAt > GAP_MS) onGap(seconds(), Math.round((now - heardAt) / 1000))
      heardAt = now
      if (held + bytes.length > HOLD_MAX) { dropped += bytes.length; return }
      if (dropped) { onGap(seconds(), Math.round(dropped / BYTES_PER_SEC)); dropped = 0 }
      waiting.push(bytes.slice())
      held += bytes.length
    },
    async flush(now: () => number) {
      if (sending || !held) return
      sending = true
      try {
        while (held) {
          const parts: Uint8Array[] = []
          let size = 0
          for (const part of waiting) { if (size && size + part.length > SEND_MAX) break; parts.push(part); size += part.length }
          const body = new Uint8Array(size)
          let at = 0
          for (const part of parts) { body.set(part, at); at += part.length }
          const got = await send(base, body)
          if (got === null) return
          // 보냈지만 답을 받지 못했던 것은 서버에 이미 있다. 두 번 넣지 않는다.
          took(Math.min(held, Math.max(0, got - base)))
          base = got
          sentAt = now()
        }
      } finally {
        sending = false
      }
    },
    /** 소리가 들어오고 서버에도 쌓이고 있는지 */
    working: (now: number) => heardAt !== null && now - heardAt < GAP_MS && now - sentAt < FRESH_MS,
    /** 이만큼(ms) 소리가 들어오지 않았다 */
    quietFor: (now: number) => now - (heardAt ?? openedAt),
    isEmpty: () => held === 0,
  }
}
export type Recorder = ReturnType<typeof createRecorder>
