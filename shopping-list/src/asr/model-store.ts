// 음성 모델을 고정된 주소에서 받아 IndexedDB에 저장한다.
import type { ModelFiles } from './recognizer.ts'

export const FILES = [
  {
    key: 'encoder',
    url: 'https://huggingface.co/k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24/resolve/4eecf29bd7799383116985ee57ec79239dbab8b4/encoder-epoch-99-avg-1.int8.onnx',
    size: 70784728,
    sha256: '8b196d723421a0513c98ec25da2c43420c029e817f5e4a90b29ff80291c0af2b',
  },
  {
    key: 'decoder',
    url: 'https://huggingface.co/k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24/resolve/4eecf29bd7799383116985ee57ec79239dbab8b4/decoder-epoch-99-avg-1.int8.onnx',
    size: 2844692,
    sha256: '2cc8c04ea080a657c18ebc59702e6b049cef08163eba5d68ac5bf707925cb0fb',
  },
  {
    key: 'joiner',
    url: 'https://huggingface.co/k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24/resolve/4eecf29bd7799383116985ee57ec79239dbab8b4/joiner-epoch-99-avg-1.int8.onnx',
    size: 2581421,
    sha256: 'eb654db1ea2cc9d63474855f65958b6059084692a9f2eb4f3812aceb1e416a20',
  },
  {
    key: 'tokens',
    url: 'https://huggingface.co/k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24/resolve/4eecf29bd7799383116985ee57ec79239dbab8b4/tokens.txt',
    size: 60246,
    sha256: '016bdf0965029263b7ad01b742366ee542ef0bef38261510e8176ff6f2e9e668',
  },
] as const

const MODEL_BYTES = FILES.reduce((sum, f) => sum + f.size, 0)

const STALL_SECONDS = 15 // 이만큼 아무것도 안 오면 끊고 다시 시도한다
const TRIES = 3

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

async function openStore() {
  const req = indexedDB.open('shopping-asr', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('files')
  return done(req)
}

/** 모델이 모두 저장돼 있는가 */
export async function isModelStored(): Promise<boolean> {
  const db = await openStore()
  const keys = await done(db.transaction('files').objectStore('files').getAllKeys())
  db.close()
  return FILES.every(f => keys.includes(f.key))
}

export async function download(file: (typeof FILES)[number], onBytes: (n: number) => void) {
  const abort = new AbortController()
  // 시계가 아니라 불린 횟수로 센다. 폰이 잠겨 있던 시간은 멈춘 것으로 치지 않는다.
  let idle = 0
  const watch = setInterval(() => {
    if (++idle > STALL_SECONDS) abort.abort(new Error('모델 받기가 멈췄습니다. 네트워크를 확인해 주세요'))
  }, 1000)
  try {
    return await receive(file, abort.signal, n => {
      idle = 0
      onBytes(n)
    })
  } finally {
    clearInterval(watch)
  }
}

async function receive(file: (typeof FILES)[number], signal: AbortSignal, onBytes: (n: number) => void) {
  const res = await fetch(file.url, { signal })
  if (!res.ok || !res.body) throw new Error(`모델 받기 실패 (${res.status})`)
  const data = new Uint8Array(file.size)
  let at = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done: end, value } = await reader.read()
    if (end) break
    if (at + value.length > file.size) throw new Error('모델 크기가 다릅니다')
    data.set(value, at)
    at += value.length
    onBytes(at)
  }
  if (at !== file.size) throw new Error('모델을 끝까지 받지 못했습니다')
  // http 주소처럼 보안 컨텍스트가 아니면 crypto.subtle이 없다. 그때는 크기만 확인한다.
  if (globalThis.crypto?.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    const hex = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
    if (hex !== file.sha256) throw new Error('모델 파일이 손상됐습니다')
  }
  return data
}

/** 저장된 모델을 읽고, 없는 파일만 받는다. onProgress는 0~1이며 받을 때만 불린다. */
export async function loadModel(onProgress: (ratio: number) => void): Promise<ModelFiles> {
  const db = await openStore()
  const out: Record<string, Uint8Array> = {}
  let before = 0
  for (const f of FILES) {
    let data: Uint8Array | undefined = await done(db.transaction('files').objectStore('files').get(f.key))
    if (data?.length !== f.size) {
      data = undefined
      for (let left = TRIES - 1; !data; left--) {
        try {
          data = await download(f, n => onProgress((before + n) / MODEL_BYTES))
        } catch (err) {
          console.warn('모델 받기 실패', f.key, err)
          if (left <= 0) throw err
        }
      }
      await done(db.transaction('files', 'readwrite').objectStore('files').put(data, f.key))
    }
    out[f.key] = data
    before += f.size
  }
  db.close()
  return {
    encoder: out.encoder,
    decoder: out.decoder,
    joiner: out.joiner,
    tokens: new TextDecoder().decode(out.tokens),
  }
}
