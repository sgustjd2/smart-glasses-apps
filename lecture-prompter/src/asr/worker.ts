import * as ort from 'onnxruntime-web/wasm'
import { loadModel } from './model-store'
import { ZipformerRecognizer } from './zipformer'

export type ToWorker = { type: 'init' } | { type: 'audio'; samples: Float32Array } | { type: 'reset' }

// 글이 길어지면 말이 없는 틈에 새로 시작한다. 긴 강의에서 글이 끝없이 쌓이지 않게 한다.
const RESET_CHARS = 300
const RESET_QUIET_SAMPLES = 24000
export type FromWorker =
  | { type: 'progress'; ratio: number }
  | { type: 'ready' }
  | { type: 'text'; text: string }
  | { type: 'error'; message: string }

const send = (m: FromWorker) => self.postMessage(m)
let recognizer: ZipformerRecognizer | null = null
let last = ''
let quiet = 0 // 마지막으로 글이 늘어난 뒤 지나간 소리 길이

async function reset() {
  await recognizer?.reset()
  last = ''
  quiet = 0
  send({ type: 'text', text: '' })
}

async function handle(m: ToWorker) {
  if (m.type === 'init') {
    ort.env.wasm.numThreads = 1 // WebView에서는 SharedArrayBuffer를 기대할 수 없다
    recognizer = await ZipformerRecognizer.create(ort, await loadModel(ratio => send({ type: 'progress', ratio })))
    send({ type: 'ready' })
  } else if (m.type === 'reset') {
    await reset()
  } else if (recognizer) {
    const text = await recognizer.accept(m.samples)
    quiet = text === last ? quiet + m.samples.length : 0
    if (text !== last) send({ type: 'text', text: (last = text) })
    else if (text.length > RESET_CHARS && quiet > RESET_QUIET_SAMPLES) await reset()
  }
}

let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  queue = queue.then(() => handle(e.data)).catch(err => send({ type: 'error', message: String(err?.message ?? err) }))
}
