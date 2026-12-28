// 상대 말을 한 마디씩 끊는다. 소리가 난 뒤 잠깐 조용하면 한 마디로 본다. SDK를 모른다.

/** 16kHz, 16비트 */
export const BYTES_PER_SEC = 32_000
/** 이보다 크면 말소리로 본다. 실제 안경 마이크로 맞춘 값이 아니다 */
const LOUD = 0.01
const PAUSE = 1.2 * BYTES_PER_SEC
const SHORTEST = 0.3 * BYTES_PER_SEC
const LONGEST = 15 * BYTES_PER_SEC
/** 말의 첫머리가 잘리지 않게 앞의 조용한 소리를 조금 남긴다 */
const LEAD = 0.3 * BYTES_PER_SEC

function level(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let sum = 0
  const n = Math.floor(bytes.byteLength / 2)
  for (let i = 0; i < n; i++) sum += (view.getInt16(i * 2, true) / 32768) ** 2
  return n ? Math.sqrt(sum / n) : 0
}

export function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

export function createSegmenter() {
  let parts: Uint8Array[] = []
  let size = 0
  let loud = 0
  let quiet = 0
  const reset = () => { parts = []; size = 0; loud = 0; quiet = 0 }
  /** 말이 충분히 모였으면 돌려주고 비운다 */
  function flush(): Uint8Array<ArrayBuffer> | null {
    const said = loud >= SHORTEST ? join(parts) : null
    reset()
    return said
  }
  return {
    reset,
    flush,
    /** 한 마디가 끝났으면 그 소리를 돌려준다 */
    push(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
      const speaking = level(bytes) >= LOUD
      parts.push(bytes.slice())
      size += bytes.length
      if (speaking) { loud += bytes.length; quiet = 0 }
      else if (loud) quiet += bytes.length
      else {
        while (size > LEAD && parts.length > 1) size -= parts.shift()!.length
        return null
      }
      return quiet < PAUSE && size < LONGEST ? null : flush()
    },
  }
}
