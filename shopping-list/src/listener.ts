// 마이크 소리를 모으고, 말이 끝났는지 본다.
import { LISTEN_MAX_MS, MIC_RATE, QUIET_END_MS, SPEECH_RMS } from './device.ts'

const BLOCK = MIC_RATE / 10
const LEAD = MIC_RATE * 0.4 // 모델이 첫소리와 끝소리를 놓치지 않게 앞뒤에 조용한 틈을 둔다

export function createListener() {
  const heard: number[] = []
  let speechMs = 0
  let quietMs = 0
  let floor = Infinity
  let checked = 0

  return {
    /** 16kHz s16le를 넣는다. 다 말했거나 너무 길면 true */
    push(bytes: Uint8Array): boolean {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      for (let i = 0; i + 1 < bytes.byteLength; i += 2) heard.push(view.getInt16(i, true) / 32768)
      for (; checked + BLOCK <= heard.length; checked += BLOCK) {
        let sum = 0
        for (let i = checked; i < checked + BLOCK; i++) sum += heard[i] ** 2
        const rms = Math.sqrt(sum / BLOCK)
        floor = Math.min(floor, rms)
        // 매장 소음이 있으면 가장 조용했던 때보다 뚜렷하게 커야 말소리로 본다.
        if (rms > Math.max(SPEECH_RMS, floor * 2.5)) { speechMs += 100; quietMs = 0 } else quietMs += 100
      }
      return (speechMs >= 300 && quietMs >= QUIET_END_MS) || heard.length >= (LISTEN_MAX_MS / 1000) * MIC_RATE
    },
    /** 소리가 하나도 안 들어왔으면 null */
    samples(): Float32Array | null {
      if (!heard.length) return null
      const out = new Float32Array(LEAD * 2 + heard.length)
      out.set(heard, LEAD)
      return out
    },
  }
}
