// 스트리밍 80차 log-mel 특징. kaldi-native-fbank 설정(16kHz, 25ms/10ms, snip_edges=false, 20~7600Hz)과 같다.
const RATE = 16000
const SHIFT = 160
const WINDOW = 400
const FFT = 512
export const MEL_BINS = 80

const window_ = Float32Array.from({ length: WINDOW }, (_, i) =>
  Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)), 0.85),
)
const cos_ = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT))
const sin_ = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT))

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700)

const filters = (() => {
  const low = mel(20)
  const step = (mel(RATE / 2 - 400) - low) / (MEL_BINS + 1)
  return Array.from({ length: MEL_BINS }, (_, b) => {
    const left = low + b * step
    const center = left + step
    const right = center + step
    const weights: number[] = []
    let start = -1
    for (let k = 0; k < FFT / 2; k++) {
      const m = mel((k * RATE) / FFT)
      if (m <= left || m >= right) continue
      if (start < 0) start = k
      weights.push(m <= center ? (m - left) / step : (right - m) / step)
    }
    return { start, weights }
  })
})()

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j]] = [re[j], re[i]]
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const half = len >> 1
    const stride = FFT / len
    for (let i = 0; i < FFT; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos_[k * stride]
        const wi = -sin_[k * stride]
        const a = i + k
        const b = a + half
        const tr = re[b] * wr - im[b] * wi
        const ti = re[b] * wi + im[b] * wr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
      }
    }
  }
}

export class Fbank {
  private samples: number[] = []
  private base = 0 // samples[0]의 절대 위치
  private frame = 0

  /** 새 소리를 넣고, 완성된 프레임들을 돌려준다. */
  push(chunk: Float32Array): Float32Array[] {
    for (const s of chunk) this.samples.push(s)
    const out: Float32Array[] = []
    const total = this.base + this.samples.length
    for (;;) {
      const start = this.frame * SHIFT + SHIFT / 2 - WINDOW / 2
      if (start + WINDOW > total) break
      out.push(this.compute(start))
      this.frame++
    }
    const keepFrom = Math.max(0, this.frame * SHIFT + SHIFT / 2 - WINDOW / 2)
    if (keepFrom > this.base) {
      this.samples.splice(0, keepFrom - this.base)
      this.base = keepFrom
    }
    return out
  }

  private compute(start: number) {
    const re = new Float64Array(FFT)
    const im = new Float64Array(FFT)
    let mean = 0
    for (let i = 0; i < WINDOW; i++) {
      const p = start + i
      re[i] = this.samples[(p < 0 ? -p - 1 : p) - this.base]
      mean += re[i]
    }
    mean /= WINDOW
    for (let i = 0; i < WINDOW; i++) re[i] -= mean
    for (let i = WINDOW - 1; i > 0; i--) re[i] -= 0.97 * re[i - 1]
    re[0] -= 0.97 * re[0]
    for (let i = 0; i < WINDOW; i++) re[i] *= window_[i]
    fft(re, im)
    return Float32Array.from(filters, ({ start: s, weights }) => {
      let e = 0
      for (let k = 0; k < weights.length; k++) e += weights[k] * (re[s + k] ** 2 + im[s + k] ** 2)
      return Math.log(Math.max(e, 1.1920928955078125e-7))
    })
  }
}
