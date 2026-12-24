// ?engine=sherpa|vosk&tag=이름&only=clean,fast  실제 속도로 소리를 넣고 부분 결과의 시각을 기록한다.
const q = new URLSearchParams(location.search)
const engine = q.get('engine') ?? 'sherpa'
const tag = q.get('tag') ?? 'x'
const only = q.get('only')?.split(',')
const el = document.getElementById('log')!
const log = (s: string) => { el.textContent += s + '\n' }
const post = (name: string, o: unknown) => fetch(`/__lab?name=${name}`, { method: 'POST', body: JSON.stringify(o, null, 1) })
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

type Engine = { feed(s: Float32Array): void; reset(): Promise<void>; onText: (t: string) => void }

async function sherpa(): Promise<Engine> {
  const w = new Worker(new URL('../src/asr/worker.ts', import.meta.url), { type: 'module' })
  const e: Engine = { feed: s => w.postMessage({ type: 'audio', samples: s }), reset: async () => w.postMessage({ type: 'reset' }), onText: () => {} }
  await new Promise<void>((ok, no) => {
    w.onmessage = m => {
      if (m.data.type === 'ready') ok()
      else if (m.data.type === 'error') { log('ERR ' + m.data.message); no(new Error(m.data.message)) }
      else if (m.data.type === 'text') e.onText(m.data.text)
      else if (m.data.type === 'progress') downloaded = true
    }
    w.onerror = m => no(new Error(m.message))
    w.postMessage({ type: 'init' })
  })
  return e
}
let downloaded = false

async function vosk(): Promise<Engine> {
  const s = document.createElement('script'); s.src = '/node_modules/vosk-browser/dist/vosk.js'
  await new Promise(r => { s.onload = r; document.head.append(s) })
  const model = await (window as any).Vosk.createModel('/.models/vosk/model.tar.gz')
  let rec: any, final = ''
  const e: Engine = {
    onText: () => {},
    feed: x => rec.acceptWaveformFloat(x, 16000),
    reset: async () => {
      rec?.remove(); final = ''
      rec = new model.KaldiRecognizer(16000)
      rec.on('result', (m: any) => { final += ' ' + m.result.text; e.onText(final) })
      rec.on('partialresult', (m: any) => e.onText(final + ' ' + m.result.partial))
    },
  }
  return e
}

try {
  const t0 = performance.now()
  const e = engine === 'vosk' ? await vosk() : await sherpa()
  const loadMs = Math.round(performance.now() - t0)
  log(`${engine} load ${loadMs}ms downloaded=${downloaded} isolated=${crossOriginIsolated} SAB=${typeof SharedArrayBuffer}`)
  const meta = await (await fetch('/.models/audio/meta.json')).json()
  const out: any = { engine, tag, ua: navigator.userAgent, loadMs, downloaded, isolated: crossOriginIsolated, scenarios: {} }
  for (const name of Object.keys(meta.scenarios)) {
    if (only && !only.includes(name)) continue
    const pcm = new Int16Array(await (await fetch(`/.models/audio/${name}.pcm`)).arrayBuffer())
    const x = Float32Array.from(pcm, v => v / 32768)
    const events: { t: number; text: string }[] = []
    await e.reset()
    const s0 = performance.now()
    let last = ''
    e.onText = text => { if (text !== last) events.push({ t: +((performance.now() - s0) / 1000).toFixed(2), text: (last = text) }) }
    for (let at = 0; at < x.length; ) {
      const upto = Math.min(x.length, Math.floor((performance.now() - s0) * 16))
      if (upto > at) { e.feed(x.slice(at, upto)); at = upto }
      await sleep(100)
    }
    await sleep(1500)
    out.scenarios[name] = events
    log(`${name}: ${last}`)
    await post(`${engine}-${tag}`, out)
  }
  log('DONE')
  await post(`${engine}-${tag}-done`, { ok: true })
} catch (err) { log('FAIL ' + err); await post(`${engine}-${tag}-done`, { fail: String(err) }) }
