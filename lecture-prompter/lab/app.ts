// 실제 앱을 그대로 띄우고, 마이크가 켜지면 시험 음성을 실제 속도로 흘려 넣는다. 안경 조작은 시뮬레이터 API로 한다.
// ?audio=clean|skip|adlib|band  &fill=1(대본 채우기)  &files=1(파일 읽기 확인)  &seed=1(저장된 대본·위치에서 시작)  &paste=1(노션 글 붙여넣기 흉내)  &mute=1(마이크가 켜져도 소리가 안 옴)
import { EvenAppBridge } from '@evenrealities/even_hub_sdk'
const q = new URLSearchParams(location.search)
const t0 = performance.now()
const log = (...a: unknown[]) => console.log(((performance.now() - t0) / 1000).toFixed(1), ...a)
const proto = EvenAppBridge.prototype as any
let emit: (e: any) => void = () => {}
const on = proto.onEvenHubEvent
proto.onEvenHubEvent = function (cb: any) { emit = cb; return on.call(this, (e: any) => { if (!e.audioEvent) cb(e) }) }
const up = proto.textContainerUpgrade
proto.textContainerUpgrade = function (c: any) { log(c.containerName, c.textColor ?? '', c.content); return up.call(this, c) }
const shut = proto.shutDownPageContainer
proto.shutDownPageContainer = function (m: any) { log('shutDown', m); return shut.call(this, m) }
const set = proto.setLocalStorage
proto.setLocalStorage = function (k: string, v: string) { log('save', k, v.length > 20 ? v.length + '자' : v); return set.call(this, k, v) }
const pcm = new Uint8Array(await (await fetch(`/.models/audio/${q.get('audio') ?? 'clean'}.pcm`)).arrayBuffer())
let at = 0, playing = false, last = 0
proto.audioControl = async (onoff: boolean) => { log('mic', onoff); playing = onoff; last = performance.now(); return true }
setInterval(() => {
  if (!playing || q.get('mute')) return
  const now = performance.now(), n = Math.floor((now - last) * 16) * 2
  last = now
  const chunk = pcm.slice(at, at + n); at += n
  emit({ audioEvent: { audioPcm: chunk.length ? chunk : new Uint8Array(n) } })
}, 50)
document.body.insertAdjacentHTML('afterbegin', new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html').querySelector('main')!.outerHTML)
new MutationObserver(() => log('model:', document.getElementById('model-text')!.textContent)).observe(document.getElementById('model-text')!, { childList: true })
if (q.get('seed')) {
  const { waitForEvenAppBridge } = await import('@evenrealities/even_hub_sdk')
  const b = await waitForEvenAppBridge()
  const meta = await (await fetch('/.models/audio/meta.json')).json()
  log('before seed', JSON.stringify(await b.getLocalStorage('position')))
  await b.setLocalStorage('script', meta.script.join('\n'))
  await b.setLocalStorage('position', '200')
  log('read back', await b.getLocalStorage('position'))
}
await import('../src/main')
log('app up; script', (document.getElementById('script') as HTMLTextAreaElement).value.length, 'status', document.getElementById('status')!.textContent)
if (q.get('fill')) {
  const meta = await (await fetch('/.models/audio/meta.json')).json()
  ;(document.getElementById('script') as HTMLTextAreaElement).value = meta.script.join('\n')
  document.getElementById('apply')!.click()
}
if (q.get('files')) {
  const { readScriptFile } = await import('../src/import-script')
  const b = await (await fetch('/.models/files/sample.pdf')).arrayBuffer()
  try { log('PDF:', JSON.stringify(await readScriptFile(new File([b], 'a.pdf')))) } catch (e) { log('PDF FAIL', String(e)) }
}
if (q.get('paste')) {
  await new Promise(done => setTimeout(done, 6000)) // 그 사이 시뮬레이터 API로 눌러 강의를 시작한다
  log('--- paste', document.getElementById('status')!.textContent)
  // 강의 중에 붙여넣은 상황. 시스템 클립보드 대신 붙여넣기 이벤트를 만들어 보낸다.
  const el = document.getElementById('script') as HTMLTextAreaElement
  const paste = (text: string) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    const t = performance.now()
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    return Math.round(performance.now() - t)
  }
  const raw = '# AI 도구 첫걸음\n\n## 도입 (10분)\n\n안녕하세요. **오늘**은 *세 가지*를 봅니다.\n\n- 첫째, `snake_case` 이름\n- 둘째, 3 * 4 = 12\n\n## 실습 1시간 30분\n\n1. 파일을 엽니다.'
  for (const lines of [100, 4000]) {
    el.value = ''
    log('paste', lines, '줄', paste('- 가나다 라마바\n'.repeat(lines - 1)), 'ms', el.value.length)
  }
  el.value = ''
  log('paste ms', paste(raw), JSON.stringify(el.value))
  document.getElementById('paste-undo')!.click()
  log('undo same', el.value === raw)
  el.value = ''
  paste(raw)
  setTimeout(() => { log('--- apply'); document.getElementById('apply')!.click() }, 5000)
}
