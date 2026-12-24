// 실제 앱을 그대로 띄우고, 마이크가 켜질 때마다 시험 음성을 차례로 실제 속도로 흘려 넣는다. 맥의 마이크는 켜지 않는다.
// 안경 조작은 시뮬레이터 API로 한다. 실행: npx vite build --config lab/vite.config.ts 뒤 .models/lab을 연다.
import { EvenAppBridge } from '@evenrealities/even_hub_sdk'
const t0 = performance.now()
const log = (...a: unknown[]) => console.log('LAB', ((performance.now() - t0) / 1000).toFixed(1), ...a)
const proto = EvenAppBridge.prototype as any
let emit: (e: any) => void = () => {}
const on = proto.onEvenHubEvent
proto.onEvenHubEvent = function (cb: any) { emit = cb; return on.call(this, (e: any) => { if (!e.audioEvent) cb(e) }) }
const files = ['a', 'b', 'c', 'mute']
let turn = -1, pcm = new Uint8Array(), at = 0, playing = false, last = 0
proto.audioControl = async (open: boolean, source: string) => {
  log('mic', open, source)
  if (open) { turn++; at = 0; pcm = files[turn] === 'mute' ? new Uint8Array() : new Uint8Array(await (await fetch(`./audio/${files[turn]}.pcm`)).arrayBuffer()) }
  playing = open; last = performance.now()
  return true
}
setInterval(() => {
  if (!playing || files[turn] === 'mute') return
  const now = performance.now(), n = Math.floor((now - last) * 16) * 2
  last = now
  const chunk = new Uint8Array(n); chunk.set(pcm.slice(at, at + n)); at += n
  emit({ audioEvent: { audioPcm: chunk } })
}, 50)
await import('../src/main.ts')
const status = document.getElementById('voice-status')!
new MutationObserver(() => {
  log(status.textContent)
  if (status.textContent!.startsWith('처음')) setTimeout(() => document.getElementById('start-voice')!.click(), 0)
}).observe(status, { childList: true })
const now = document.getElementById('now')!
new MutationObserver(() => log(now.textContent!.replace(/\n/g, ' / '))).observe(now, { childList: true })

// ?check=mic: 듣는 중에 마이크 설정을 바꾸고, 다음에는 듣는 중에 앱을 닫는다.
if (location.search.includes('check=mic')) {
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
  while (!status.textContent!.startsWith('준비됐')) await wait(200)
  emit({ sysEvent: {} }); await wait(600)
  document.getElementById('phone-mic')!.click(); await wait(8000)
  emit({ sysEvent: { eventType: 3 } }); await wait(500)
  emit({ sysEvent: {} }); await wait(600)
  emit({ sysEvent: { eventType: 6 } }); await wait(600)
  log('마이크 확인 끝')
}
