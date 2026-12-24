// Firefox 번역 엔진(bergamot-translator) 시험용 연결. Node와 브라우저에서 같이 쓴다. 앱에는 들어가지 않는다.
// 설정은 Firefox의 translations-engine.worker.js와 같다.
const CONFIG = '\n' + Object.entries({
  'beam-size': '1', normalize: '1.0', 'word-penalty': '0', 'max-length-break': '128', 'mini-batch-words': '1024',
  workspace: '128', 'max-length-factor': '2.0', 'skip-cost': 'true', 'cpu-threads': '0', quiet: 'true', 'quiet-translation': 'true',
  'gemm-precision': 'int8shiftAlphaAll', alignment: 'soft',
}).map(([k, v]) => `            ${k}: ${v}\n`).join('') + '            '

export const FILES = {
  koen: ['model.koen.intgemm.alphas.bin', 'lex.50.50.koen.s2t.bin', 'vocab.koen.spm'],
  enja: ['model.enja.intgemm.alphas.bin', 'lex.50.50.enja.s2t.bin', 'srcvocab.enja.spm', 'trgvocab.enja.spm'],
}
/** @param glue bergamot-translator.js 글  @param read 파일 이름 → Uint8Array */
export async function createTranslator(glue, wasm, read, pairs = ['koen', 'enja']) {
  const loadBergamot = new Function(`${glue}\nreturn loadBergamot`)()
  const lib = await new Promise((resolve, reject) => {
    const m = loadBergamot({
      INITIAL_MEMORY: 41_943_040, print() {}, wasmBinary: wasm,
      onAbort: () => reject(new Error('wasm을 켜지 못함')),
      onRuntimeInitialized: async () => { await null; resolve(m) },
    })
  })
  const memory = (bytes, align) => {
    const m = new lib.AlignedMemory(bytes.byteLength, align)
    m.getByteArrayView().set(bytes)
    return m
  }
  const models = {}
  for (const pair of pairs) {
    const [model, lex, ...vocabs] = FILES[pair]
    const list = new lib.AlignedMemoryList()
    const m = memory(await read(model), 256), l = memory(await read(lex), 64)
    for (const v of vocabs) list.push_back(memory(await read(v), 64))
    models[pair] = new lib.TranslationModel(pair.slice(0, 2), pair.slice(2), CONFIG, m, l, list, null)
  }
  const service = new lib.BlockingService({ cacheSize: 0 })
  return (text, to) => {
    const messages = new lib.VectorString(), options = new lib.VectorResponseOptions()
    messages.push_back(text)
    options.push_back({ qualityScores: false, alignment: true, html: false })
    const out = to === 'en' ? service.translate(models.koen, messages, options)
      : service.translateViaPivoting(models.koen, models.enja, messages, options)
    const result = out.get(0).getTranslatedText()
    for (const o of [messages, options, out]) o.delete()
    return result
  }
}
