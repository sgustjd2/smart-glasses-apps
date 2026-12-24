// k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16 스트리밍 인식기(greedy search).
import type * as Ort from 'onnxruntime-web/wasm'
import { Fbank, MEL_BINS } from './fbank'

const CHUNK = 39 // 모델 메타데이터 T
const CHUNK_SHIFT = 32 // decode_chunk_len
const BLANK = 0

export interface ModelFiles {
  encoder: Uint8Array
  decoder: Uint8Array
  joiner: Uint8Array
  tokens: string
}

type Tensors = Record<string, Ort.Tensor>

export class ZipformerRecognizer {
  private fbank = new Fbank()
  private frames: Float32Array[] = []
  private states: Tensors = {}
  private context = [-1, BLANK]
  private decoderOut!: Ort.Tensor
  text = ''

  private constructor(
    private ort: typeof Ort,
    private encoder: Ort.InferenceSession,
    private decoder: Ort.InferenceSession,
    private joiner: Ort.InferenceSession,
    private tokens: string[],
  ) {}

  static async create(ort: typeof Ort, files: ModelFiles) {
    const encoder = await ort.InferenceSession.create(files.encoder)
    const decoder = await ort.InferenceSession.create(files.decoder)
    const joiner = await ort.InferenceSession.create(files.joiner)
    const tokens: string[] = []
    for (const line of files.tokens.split('\n')) {
      const cut = line.lastIndexOf(' ')
      if (cut > 0) tokens[Number(line.slice(cut + 1))] = line.slice(0, cut)
    }
    const self = new ZipformerRecognizer(ort, encoder, decoder, joiner, tokens)
    await self.reset()
    return self
  }

  async reset() {
    this.fbank = new Fbank()
    this.frames = []
    this.text = ''
    this.context = [-1, BLANK]
    this.states = {}
    for (const m of this.encoder.inputMetadata) {
      if (m.name === 'x' || !m.isTensor) continue
      const dims = m.shape.map(d => (typeof d === 'number' ? d : 1))
      const size = dims.reduce((a, b) => a * b, 1)
      this.states[m.name] =
        m.type === 'int64'
          ? new this.ort.Tensor('int64', new BigInt64Array(size), dims)
          : new this.ort.Tensor('float32', new Float32Array(size), dims)
    }
    await this.runDecoder()
  }

  /** 소리를 넣고 지금까지의 인식 결과를 돌려준다. 호출은 차례로 해야 한다. */
  async accept(samples: Float32Array): Promise<string> {
    this.frames.push(...this.fbank.push(samples))
    while (this.frames.length >= CHUNK) {
      const x = new Float32Array(CHUNK * MEL_BINS)
      for (let i = 0; i < CHUNK; i++) x.set(this.frames[i], i * MEL_BINS)
      this.frames.splice(0, CHUNK_SHIFT)
      await this.decodeChunk(x)
    }
    return this.text
  }

  private async decodeChunk(x: Float32Array) {
    const out = await this.encoder.run({
      x: new this.ort.Tensor('float32', x, [1, CHUNK, MEL_BINS]),
      ...this.states,
    })
    for (const name of Object.keys(this.states)) this.states[name] = out[`new_${name}`]
    const enc = out.encoder_out
    const [, steps, dim] = enc.dims
    const data = enc.data as Float32Array
    for (let t = 0; t < steps; t++) {
      const { logit } = await this.joiner.run({
        encoder_out: new this.ort.Tensor('float32', data.slice(t * dim, (t + 1) * dim), [1, dim]),
        decoder_out: this.decoderOut,
      })
      const scores = logit.data as Float32Array
      let best = 0
      for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i
      if (best === BLANK) continue
      this.text += (this.tokens[best] ?? '').replace(/▁/g, ' ')
      this.context = [this.context[1], best]
      await this.runDecoder()
    }
  }

  private async runDecoder() {
    const y = new this.ort.Tensor('int64', BigInt64Array.from(this.context, BigInt), [1, 2])
    this.decoderOut = (await this.decoder.run({ y })).decoder_out
  }
}
