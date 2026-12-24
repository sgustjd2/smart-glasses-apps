import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { isModelStored } from './asr/model-store'
import { Voice } from './asr/voice'
import { createGlasses } from './glasses'
import { readScriptFile } from './import-script'
import { actionOf } from './input'
import { setupPaste } from './paste'
import { Prompter, type Settings } from './prompter'

const TICK_MS = 500
const MIC_RETRY_MS = 3000
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const statusEl = $('status')
const messageEl = $('message')
const scriptEl = $<HTMLTextAreaElement>('script')
const speedEl = $<HTMLInputElement>('speed')
const downloadEl = $<HTMLButtonElement>('download')
const modeEls = document.querySelectorAll<HTMLInputElement>('input[name=mode]')

function message(text: string, error = false) {
  messageEl.textContent = text
  messageEl.classList.toggle('error', error)
}

const bridge = await waitForEvenAppBridge()

// 저장된 값 복원
const settings: Settings = { follow: true, charsPerMinute: 300 }
try {
  Object.assign(settings, JSON.parse((await bridge.getLocalStorage('settings')) || '{}'))
} catch {
  // 저장된 설정이 깨졌으면 기본값을 쓴다
}
const savedScript = (await bridge.getLocalStorage('script')) || ''
let prompter = new Prompter(savedScript, Number(await bridge.getLocalStorage('position')) || 0, settings)
scriptEl.value = savedScript
const forgetPaste = setupPaste(scriptEl, $('paste-note'), $('paste-text'), $('paste-undo'))
speedEl.value = String(settings.charsPerMinute)
modeEls.forEach(el => (el.checked = (el.value === 'follow') === settings.follow))

const show = await createGlasses(bridge, prompter.view(Date.now()))

let savedPosition = prompter.position
function render() {
  const view = prompter.view(Date.now())
  show(view).catch(err => console.error('화면 갱신 실패', err))
  if (statusEl.textContent !== view.status) statusEl.textContent = view.status
  // 폰이 잠겨 앱이 꺼져도 이어 갈 수 있게 움직일 때마다 저장한다.
  if (Math.abs(prompter.position - savedPosition) >= 5) savePosition()
}
function savePosition() {
  savedPosition = prompter.position
  void bridge.setLocalStorage('position', String(Math.floor(savedPosition)))
}

// 마이크와 음성 인식
let voice: Voice | null = null
let micOn = false
let lastSound = 0
let lastMicTry = 0

async function setMic(on: boolean) {
  micOn = on
  lastMicTry = Date.now()
  try {
    if (!(await bridge.audioControl(on, AudioInputSource.Glasses)) && on) message('안경 마이크를 켜지 못해 고정 속도로 넘깁니다. 마이크 권한을 확인해 주세요.', true)
  } catch (err) {
    console.error('마이크 제어 실패', err)
  }
}

/** 재생 상태와 설정에 맞춰 마이크를 켜거나 끈다. */
function syncMic() {
  const want = prompter.running && settings.follow && prompter.voiceReady
  if (want === micOn) return
  if (want) voice?.reset()
  void setMic(want)
}

function modelText(text: string, canDownload: boolean) {
  $('model-text').textContent = text
  downloadEl.hidden = !canDownload
}

async function startVoice() {
  if (voice || downloadEl.disabled) return
  downloadEl.disabled = true
  modelText('음성 인식을 준비하는 중입니다.', false)
  await bridge.setLocalStorage('voiceLoading', '1')
  voice = new Voice(m => {
    if (m.type === 'text') {
      prompter.heard(m.text, Date.now())
      render()
    } else if (m.type === 'progress') {
      modelText(`음성 모델을 받는 중입니다. ${Math.floor(m.ratio * 100)}%`, false)
    } else if (m.type === 'ready') {
      void bridge.setLocalStorage('voiceLoading', '')
      prompter.voiceReady = true
      modelText('음성 인식 준비가 끝났습니다. 소리는 폰 안에서만 처리합니다.', false)
      syncMic()
      render()
    } else {
      console.error('음성 인식 오류', m.message)
      void bridge.setLocalStorage('voiceLoading', '')
      voice?.close()
      voice = null
      prompter.voiceReady = false
      syncMic()
      downloadEl.disabled = false
      modelText(`음성 인식을 켜지 못했습니다. 고정 속도로 넘깁니다. (${m.message})`, true)
      render()
    }
  })
}

const NEED_MODEL = '말 따라가기를 쓰려면 음성 모델을 한 번 받아야 합니다. 받기 전에는 고정 속도로 넘깁니다. Wi-Fi에서 받고, 끝날 때까지 화면을 켜 두세요.'
// 지난번에 준비하다 앱이 꺼졌으면(메모리 부족 등) 자동으로 다시 켜지 않는다. 켤 때마다 꺼지는 것을 막는다.
const crashed = (await bridge.getLocalStorage('voiceLoading')) === '1'
isModelStored().then(
  stored => {
    if (stored && settings.follow && !crashed) void startVoice()
    else if (crashed) modelText('지난번에 음성 인식을 준비하다 앱이 꺼졌습니다. 고정 속도로 넘깁니다. 다시 시도하려면 아래를 누르세요.', true)
    else modelText(stored ? '음성 모델이 저장돼 있습니다.' : NEED_MODEL, !stored)
  },
  () => modelText('이 폰에서는 음성 모델을 저장할 수 없어 고정 속도로 넘깁니다.', false),
)
downloadEl.onclick = () => void startVoice()

// 안경 터치와 반지 입력
const unsubscribe = bridge.onEvenHubEvent(event => {
  const now = Date.now()
  if (event.audioEvent) {
    lastSound = now
    prompter.sound(now, (micOn && voice?.pcm(event.audioEvent.audioPcm)) || 0)
    return
  }
  switch (actionOf(event)) {
    case 'exit':
      void bridge.shutDownPageContainer(1)
      return
    case 'toggle':
      prompter.toggle(now)
      savePosition()
      syncMic()
      break
    case 'next':
      prompter.swipe(1, now)
      break
    case 'previous':
      prompter.swipe(-1, now)
      break
    case 'resume':
      // 잠금에서 돌아오면 마이크가 끊겨 있을 수 있다.
      if (micOn) void setMic(true)
      break
    case 'closed':
      savePosition()
      void setMic(false)
      voice?.close()
      unsubscribe()
      return
    default:
      return
  }
  render()
})

// SDK 0.0.16은 전역 타이머를 바꾸며 clearTimeout이 남의 타이머를 지울 수 있다(everything-evenhub 이슈 47).
// 타이머는 이것 하나만 쓰고 지우지 않는다. 시간은 Date.now()로 재므로 늦게 불려도 어긋나지 않는다.
setInterval(() => {
  const now = Date.now()
  prompter.tick(now)
  if (micOn && now - Math.max(lastSound, lastMicTry) > MIC_RETRY_MS) void setMic(true)
  render()
}, TICK_MS)

// 폰 화면
$('apply').onclick = async () => {
  const script = scriptEl.value.trim()
  const wasSame = script === (await bridge.getLocalStorage('script'))
  if (!wasSame && !(await bridge.setLocalStorage('script', script))) {
    message('대본을 저장하지 못했습니다. 앱을 다시 열면 사라질 수 있습니다.', true)
  } else {
    message(script ? '안경에 보냈습니다. 안경을 눌러 시작하세요.' : '대본을 비웠습니다.')
  }
  const { voiceReady } = prompter
  prompter = new Prompter(script, 0, settings)
  prompter.voiceReady = voiceReady
  savePosition()
  syncMic()
  render()
}

$<HTMLInputElement>('file').onchange = async e => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  message('파일을 읽는 중입니다.')
  try {
    scriptEl.value = await readScriptFile(file)
    forgetPaste()
    message('파일을 읽었습니다. 내용을 확인하고 안경에 보내세요.')
  } catch (err) {
    message(err instanceof Error ? err.message : '파일을 읽지 못했습니다', true)
  }
  input.value = '' // 같은 파일을 다시 고를 수 있게 한다
}

const saveSettings = () => void bridge.setLocalStorage('settings', JSON.stringify(settings))
modeEls.forEach(el => {
  el.onchange = async () => {
    settings.follow = el.value === 'follow'
    saveSettings()
    if (settings.follow && !voice && (await isModelStored().catch(() => false))) void startVoice()
    syncMic()
    render()
  }
})
speedEl.onchange = () => {
  settings.charsPerMinute = Math.min(600, Math.max(100, Number(speedEl.value) || 300))
  speedEl.value = String(settings.charsPerMinute)
  saveSettings()
}
