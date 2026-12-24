import * as ort from 'onnxruntime-web/wasm'
import { loadModel } from './model-store'
import { ZipformerRecognizer } from './zipformer'

export type ToWorker = { type: 'init' } | { type: 'audio'; samples: Float32Array } | { type: 'reset' }
export type FromWorker =
  | { type: 'progress'; ratio: number }
  | { type: 'ready' }
  | { type: 'text'; text: string }
  | { type: 'error'; message: string }

const send = (m: FromWorker) => self.postMessage(m)
let recognizer: ZipformerRecognizer | null = null
let last = ''

async function handle(m: ToWorker) {
  if (m.type === 'init') {
    ort.env.wasm.numThreads = 1 // WebView에서는 SharedArrayBuffer를 기대할 수 없다
    recognizer = await ZipformerRecognizer.create(ort, await loadModel(ratio => send({ type: 'progress', ratio })))
    send({ type: 'ready' })
  } else if (m.type === 'reset') {
    await recognizer?.reset()
    last = ''
  } else if (recognizer) {
    const text = await recognizer.accept(m.samples)
    if (text !== last) send({ type: 'text', text: (last = text) })
  }
}

let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  queue = queue.then(() => handle(e.data)).catch(err => send({ type: 'error', message: String(err?.message ?? err) }))
}
