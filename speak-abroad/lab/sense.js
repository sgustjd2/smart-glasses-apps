// SenseVoice(sherpa-onnx 변환본) 시험용 인식기. Node와 브라우저에서 같이 쓴다. 앱에는 들어가지 않는다.
// 설정은 sherpa-onnx offline-recognizer-sense-voice-impl.h와 같다: hamming 창, 20~8000Hz, snip_edges=true, 표본은 16비트 크기 그대로.
const N = 512, WIN = 400, HOP = 160, BINS = 80
const hamming = Float64Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1)))
const mel = (hz) => 1127 * Math.log(1 + hz / 700)
const LOW = mel(20), STEP = (mel(8000) - LOW) / (BINS + 1)
const banks = Array.from({ length: BINS }, (_, b) => {
  const left = LOW + b * STEP, center = left + STEP, right = center + STEP, w = []
  for (let k = 0; k < N / 2; k++) {
    const m = mel((k * 16000) / N)
    if (m > left && m < right) w.push([k, m <= center ? (m - left) / STEP : (right - m) / STEP])
  }
  return w
})
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j]] = [re[j], re[i]]
  }
  for (let len = 2; len <= N; len <<= 1) for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
    const a = (-2 * Math.PI * k) / len, wr = Math.cos(a), wi = Math.sin(a), p = i + k, q = p + len / 2
    const tr = re[q] * wr - im[q] * wi, ti = re[q] * wi + im[q] * wr
    re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti
  }
}
/** samples: -1~1 */
function fbank(samples) {
  const frames = []
  for (let s = 0; s + WIN <= samples.length; s += HOP) {
    const re = new Float64Array(N), im = new Float64Array(N)
    let mean = 0
    for (let i = 0; i < WIN; i++) mean += re[i] = samples[s + i] * 32768
    mean /= WIN
    for (let i = 0; i < WIN; i++) re[i] -= mean
    for (let i = WIN - 1; i > 0; i--) re[i] -= 0.97 * re[i - 1]
    re[0] *= 0.03
    for (let i = 0; i < WIN; i++) re[i] *= hamming[i]
    fft(re, im)
    frames.push(banks.map((w) => Math.log(Math.max(w.reduce((e, [k, v]) => e + v * (re[k] ** 2 + im[k] ** 2), 0), 1.1920929e-7))))
  }
  return frames
}
/** 모델 파일 끝의 metadata_props에서 값을 읽는다 */
function metadata(model) {
  const tail = model.subarray(model.length - 65536), text = new TextDecoder('latin1').decode(tail)
  return (key) => {
    let at = text.indexOf(`\n${String.fromCharCode(key.length)}${key}\x12`)
    if (at < 0) throw new Error(`metadata 없음: ${key}`)
    at += key.length + 3
    let size = 0, shift = 0, byte
    do { byte = tail[at++]; size |= (byte & 127) << shift; shift += 7 } while (byte & 128)
    return text.slice(at, at + size)
  }
}
export async function createSense(ort, model, tokensText) {
  const meta = metadata(model)
  const neg = meta('neg_mean').split(',').map(Number), inv = meta('inv_stddev').split(',').map(Number)
  const size = +meta('lfr_window_size'), shift = +meta('lfr_window_shift')
  const ids = { ko: +meta('lang_ko'), itn: +meta('with_itn'), raw: +meta('without_itn') }
  const tokens = []
  for (const line of tokensText.split('\n')) {
    const cut = line.lastIndexOf(' ')
    if (cut > 0) tokens[+line.slice(cut + 1)] = line.slice(0, cut)
  }
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  const one = (v) => new ort.Tensor('int32', Int32Array.of(v), [1])
  return {
    ids,
    /** @returns {Promise<{text: string, tags: string}>} */
    async recognize(samples, itn) {
      const f = fbank(samples)
      const T = Math.floor((f.length - size) / shift) + 1, dim = size * BINS
      const x = new Float32Array(T * dim)
      for (let t = 0; t < T; t++) for (let w = 0; w < size; w++) for (let b = 0; b < BINS; b++) {
        const d = w * BINS + b
        x[t * dim + d] = (f[t * shift + w][b] + neg[d]) * inv[d]
      }
      const input = { x: new ort.Tensor('float32', x, [1, T, dim]), x_length: one(T), language: one(ids.ko), text_norm: one(itn ? ids.itn : ids.raw) }
      const result = await session.run(input)
      const { data, dims: [, frames, vocab] } = result[session.outputNames[0]]
      const path = []
      for (let t = 0; t < frames; t++) {
        let best = 0
        for (let v = 1; v < vocab; v++) if (data[t * vocab + v] > data[t * vocab + best]) best = v
        path.push(best)
      }
      const text = path.slice(4).filter((id, i, a) => id && id !== a[i - 1]).map((id) => tokens[id]).join('').replace(/▁/g, ' ').trim()
      return { text, tags: path.slice(0, 4).map((id) => tokens[id]).join('') }
    },
  }
}
