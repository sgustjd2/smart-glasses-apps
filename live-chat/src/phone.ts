// 폰 화면. 볼 채널을 한 번 적어 둔다.
import { readWho } from './chat.ts'
import type { GlassesView } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

/** save 폰에 저장했으면 true */
export function createPhone(save: (who: string) => Promise<boolean>) {
  const input = $<HTMLInputElement>('who')
  let filled = false
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const who = readWho(input.value)
    if (!who) return setText('who-status', '@로 시작하는 채널 이름이나 유튜브 방송 주소를 적어 주세요.')
    input.blur()
    setText('who-status', (await save(who)) ? '저장했습니다.' : '폰에 저장하지 못했습니다. 다음에 열 때 다시 적어야 합니다.')
  })
  $('app').hidden = false

  let nowShown = ''
  function drawNow(view: GlassesView) {
    const key = JSON.stringify(view)
    if (key === nowShown) return
    nowShown = key
    const row = (text: string, sub: boolean) => Object.assign(document.createElement('div'), { textContent: text, className: sub ? 'sub' : '' })
    // 안경의 후원 표시(★)는 폰에서 '후원' 배지로 바꾼다.
    const chat = (text: string) => {
      const el = row(text.replace(/^★ /, ''), false)
      if (text.startsWith('★ ')) el.append(Object.assign(document.createElement('span'), { textContent: '후원', className: 'badge' }))
      return el
    }
    $('now-body').replaceChildren(row(view.hint.trim() || view.status, !view.hintBright),
      ...view.boxes.filter((box) => box.trim()).map((box) => chat(box.replaceAll('\n', ' '))))
  }

  return {
    render(who: string, view: GlassesView) {
      if (!filled) { filled = true; input.value = who.startsWith('v:') ? `https://youtu.be/${who.slice(2)}` : who }
      drawNow(view)
    },
  }
}
