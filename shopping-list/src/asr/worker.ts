import * as ort from 'onnxruntime-web/wasm'
import type { Entry } from '../price.ts'
import { loadModel } from './model-store.ts'
import { createRecognizer } from './recognizer.ts'

export type ToWorker = { type: 'init' } | { type: 'hear'; id: number; samples: Float32Array; names: string[] }
export type FromWorker =
  | { type: 'progress'; ratio: number }
  | { type: 'ready' }
  | { type: 'heard'; id: number; entries: Entry[] }
  | { type: 'error'; message: string }

const send = (m: FromWorker) => self.postMessage(m)
let recognize: Awaited<ReturnType<typeof createRecognizer>> | null = null

async function handle(m: ToWorker) {
  if (m.type === 'init') {
    ort.env.wasm.numThreads = 1 // WebView에서는 SharedArrayBuffer를 기대할 수 없다
    recognize = await createRecognizer(ort, await loadModel((ratio) => send({ type: 'progress', ratio })))
    send({ type: 'ready' })
  } else if (recognize) send({ type: 'heard', id: m.id, entries: await recognize(m.samples, m.names) })
}

let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  queue = queue.then(() => handle(e.data)).catch((err) => send({ type: 'error', message: String(err?.message ?? err) }))
}
