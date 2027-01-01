// 폰 화면. 남긴 시각을 새것부터 보여 주고 복사하거나 지운다.
import { copyText, counts, dayText, KINDS, type State, timeText } from './mark.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export function createPhone(on: { mark: (kind: number) => void; undo: () => void; clear: () => void }) {
  let state: State
  /** 모두 지우기는 두 번 눌러야 한다 */
  let sure = false

  const resetClear = () => {
    sure = false
    $('clear').textContent = '모두 지우기'
  }
  const say = (text: string) => { $('message').textContent = text }

  KINDS.forEach((_, kind) => $(`mark-${kind}`).addEventListener('click', () => on.mark(kind)))
  $('undo').addEventListener('click', () => on.undo())
  $('clear').addEventListener('click', () => {
    if (!sure) {
      sure = true
      $('clear').textContent = '정말 지우기'
      say('한 번 더 누르면 모두 지웁니다')
      return
    }
    on.clear()
  })
  $('copy').addEventListener('click', async () => {
    const text = copyText(state)
    try {
      await navigator.clipboard.writeText(text)
      say('복사했습니다')
    } catch {
      // 복사를 막는 WebView에서는 글을 골라 둔다.
      const box = $<HTMLTextAreaElement>('plain')
      box.value = text
      box.hidden = false
      box.select()
      say('아래 글을 길게 눌러 복사하세요')
    }
  })
  $('app').hidden = false

  return {
    saved(ok: boolean) {
      if (!ok) say('저장하지 못했습니다. 앱을 끄면 사라질 수 있습니다')
    },
    render(next: State) {
      state = next
      resetClear()
      say('')
      $('plain').hidden = true
      counts(state).forEach((n, kind) => { $(`count-${kind}`).textContent = String(n) })
      $('empty').hidden = !!state.marks.length
      $('after').hidden = !state.marks.length
      let day = ''
      $('list').replaceChildren(...[...state.marks].reverse().map((m) => {
        const li = document.createElement('li')
        li.className = 'item num'
        const date = dayText(m.at)
        li.append(
          Object.assign(document.createElement('span'), { className: 'item-main', textContent: KINDS[m.kind] }),
          `${date === day ? '' : `${date} `}${timeText(m.at)}`,
        )
        day = date
        return li
      }))
    },
  }
}
