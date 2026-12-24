// k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24 인식기. 말이 끝난 뒤 한 번에 듣는다.
import type * as Ort from 'onnxruntime-web/wasm'
import { ITEMS } from '../items.ts'
import type { Entry } from '../price.ts'
import { createDecoder } from './decode.ts'
import { Fbank, MEL_BINS } from './fbank.ts'

export type ModelFiles = { encoder: Uint8Array; decoder: Uint8Array; joiner: Uint8Array; tokens: string }

export async function createRecognizer(ort: typeof Ort, files: ModelFiles) {
  const encoder = await ort.InferenceSession.create(files.encoder)
  const decoder = await ort.InferenceSession.create(files.decoder)
  const joiner = await ort.InferenceSession.create(files.joiner)
  const tokens: string[] = []
  for (const line of files.tokens.split('\n')) {
    const cut = line.lastIndexOf(' ')
    if (cut > 0) tokens[Number(line.slice(cut + 1))] = line.slice(0, cut)
  }
  let known = ''
  let decode = createDecoder(tokens, ITEMS)

  /** 16kHz 소리에서 상품과 가격 후보를 찾는다. names는 사용자가 쓰는 상품 이름 */
  return async (samples: Float32Array, names: string[]): Promise<Entry[]> => {
    if (known !== names.join()) {
      known = names.join()
      decode = createDecoder(tokens, [...ITEMS, ...names])
    }
    const frames = new Fbank().push(samples)
    if (!frames.length) return []
    const x = new Float32Array(frames.length * MEL_BINS)
    frames.forEach((v, i) => x.set(v, i * MEL_BINS))
    const out = await encoder.run({
      x: new ort.Tensor('float32', x, [1, frames.length, MEL_BINS]),
      x_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(frames.length)), [1]),
    })
    const encoded = out.encoder_out.data as Float32Array
    const dim = out.encoder_out.dims[2]
    const contexts = new Map<string, Float32Array>()
    async function contextOf(c: [number, number]) {
      let v = contexts.get(c.join())
      if (!v) {
        v = (await decoder.run({ y: new ort.Tensor('int64', BigInt64Array.from(c, BigInt), [1, 2]) })).decoder_out.data as Float32Array
        contexts.set(c.join(), v)
      }
      return v
    }
    return decode(Number((out.encoder_out_lens.data as BigInt64Array)[0]), async (frame, list) => {
      const heard = encoded.subarray(frame * dim, (frame + 1) * dim)
      const said = await Promise.all(list.map(contextOf))
      const size = said[0].length
      const a = new Float32Array(list.length * dim)
      const b = new Float32Array(list.length * size)
      said.forEach((v, i) => { a.set(heard, i * dim); b.set(v, i * size) })
      const { logit } = await joiner.run({
        encoder_out: new ort.Tensor('float32', a, [list.length, dim]),
        decoder_out: new ort.Tensor('float32', b, [list.length, size]),
      })
      return logit.data as Float32Array
    })
  }
}
