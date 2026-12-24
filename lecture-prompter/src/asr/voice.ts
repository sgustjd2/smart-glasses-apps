// 인식 Worker를 켜고, 안경 마이크의 PCM을 모아 보낸다.
import { MIC_SAMPLE_RATE, SPEECH_RMS } from '../device'
import type { FromWorker, ToWorker } from './worker'

const BATCH = 1600 // 0.1초씩 모아 보낸다

export class Voice {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  private buffer = new Float32Array(BATCH)
  private filled = 0

  constructor(onMessage: (m: FromWorker) => void) {
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => onMessage(e.data)
    this.worker.onerror = e => onMessage({ type: 'error', message: e.message || '음성 인식기를 켜지 못했습니다' })
    this.post({ type: 'init' })
  }

  /** 16kHz s16le를 넣고, 그중 말소리로 보이는 길이(ms)를 돌려준다. */
  pcm(bytes: Uint8Array): number {
    let speechMs = 0
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    for (let i = 0; i + 1 < bytes.byteLength; i += 2) {
      this.buffer[this.filled++] = view.getInt16(i, true) / 32768
      if (this.filled === BATCH) {
        const rms = Math.sqrt(this.buffer.reduce((sum, v) => sum + v * v, 0) / BATCH)
        if (rms > SPEECH_RMS) speechMs += (BATCH / MIC_SAMPLE_RATE) * 1000
        this.post({ type: 'audio', samples: this.buffer.slice() })
        this.filled = 0
      }
    }
    return speechMs
  }

  reset() {
    this.filled = 0
    this.post({ type: 'reset' })
  }

  close() {
    this.worker.terminate()
  }

  private post(m: ToWorker) {
    this.worker.postMessage(m)
  }
}
