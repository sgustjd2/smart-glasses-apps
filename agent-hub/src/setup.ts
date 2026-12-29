// 안경 연결 화면. Even 앱에 넣을 주소를 폰에서 바로 복사하게 한다. 토큰은 화면에 내보내지 않는다.
import type { Board } from './types.ts'

const $ = (id: string) => document.getElementById(id)!
const PATH = '/v1/chat/completions'
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname)

function row(name: string, value: string, copy = false): HTMLElement {
  const li = Object.assign(document.createElement('li'), { className: 'item' })
  const text = Object.assign(document.createElement('div'), { className: 'item-main' })
  const label = Object.assign(document.createElement('b'), { textContent: name })
  const body = Object.assign(document.createElement('span'), { className: 'sub', textContent: value })
  text.append(label, body)
  li.append(text)
  if (copy) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: '복사' })
    button.setAttribute('aria-label', `${name} 복사`)
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(value)
        button.textContent = '복사됨'
      } catch {
        // 복사가 막힌 브라우저에서는 글을 골라 준다.
        getSelection()?.selectAllChildren(body)
        button.textContent = '직접 복사'
      }
    })
    li.append(button)
  }
  return li
}

export function createSetup() {
  const dialog = $('setup') as HTMLDialogElement
  let shown = ''
  $('open-setup').addEventListener('click', () => dialog.showModal())
  $('close-setup').addEventListener('click', () => dialog.close())

  return ({ agents, voice, missing }: Board) => {
    const now = JSON.stringify([agents, voice, missing])
    if (now === shown) return
    shown = now
    const url = (id = '') => (isLocal ? '폰에서 이 화면을 Tailscale 주소로 열면 나옵니다' : `${location.origin}${id && `/${id}`}${PATH}`)
    $('setup-problem').hidden = voice
    $('setup-problem').textContent = voice ? '' : '안경 연결이 꺼져 있습니다. 컴퓨터에서 토큰(AGENT_HUB_TOKEN)을 넣고 허브를 다시 켜세요.'
    $('fields').replaceChildren(row('이름', '에이전트 허브', true), row('URL', url(), !isLocal), row('Token', '컴퓨터에 저장한 토큰. 안전을 위해 여기에는 나오지 않습니다'))
    $('first-agent').textContent = agents[0] ? `이름 없이 물으면 ${agents[0].name}에게 갑니다.` : ''
    $('calls').replaceChildren(...agents.map((a) => row(a.name, `"${a.call}한테 짧은 농담 하나 해 줘"`)))
    $('each').replaceChildren(...agents.map((a) => row(a.name, url(a.id), !isLocal)))
    $('missing').replaceChildren(...missing.map((m) => row(m.name, m.how)))
    $('more').hidden = !missing.length
  }
}
