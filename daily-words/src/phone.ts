// 폰 화면. 배울 언어를 고르고, 배운 단어를 보고, 잘못된 단어를 뺀다.
import { current, drop, type State } from './study.ts'
import { type GlassesView, soundOf } from './view.ts'
import { type Lang, LANGS } from './words.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}
const CHOICES: [string, Lang[]][] = [['둘 다', ['ja', 'en']], [LANGS.ja, ['ja']], [LANGS.en, ['en']]]

export function createPhone(getState: () => State, commit: (next: State) => void) {
  let drawn: unknown = null
  let armed: HTMLButtonElement | null = null

  const buttons = CHOICES.map(([name, langs]) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = name
    b.className = 'btn chip'
    b.addEventListener('click', () => commit({ ...getState(), langs }))
    return b
  })
  $('langs').append(...buttons)
  function disarm() { if (armed) Object.assign(armed, { textContent: '이 단어 빼기', className: 'btn btn-text' }); armed = null }
  document.addEventListener('click', (e) => { if (e.target !== armed) disarm() })
  $('app').hidden = false

  function row(s: State, id: string) {
    const { word: w } = s.cards.find((c) => c.word.id === id)!
    const li = document.createElement('li')
    const line = (text: string, name = '') => { const p = document.createElement('p'); p.textContent = text; p.className = name; return p }
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.textContent = '이 단어 빼기'
    remove.className = 'btn btn-text'
    remove.addEventListener('click', () => {
      if (armed !== remove) { disarm(); armed = remove; remove.textContent = '한 번 더 누르면 뺍니다'; remove.className = 'btn btn-danger'; return }
      armed = null
      commit(drop(getState(), id))
    })
    li.append(line(`${w.word} · ${w.meaning}`, 'title'), line([soundOf(w), w.example, w.translation].filter(Boolean).join('\n'), 'sub lines'), Object.assign(document.createElement('div'), { className: 'tools' }))
    li.lastElementChild!.append(remove)
    return li
  }
  return {
    render(s: State, view: GlassesView, trouble: string) {
      setText('trouble', trouble ? `${trouble}. 폰에 받아 둔 단어는 계속 볼 수 있습니다.` : '')
      // 뜻을 볼 때는 단어가 제목 자리에 있으므로 함께 그린다.
      const head = view.hint.trim()
      setLines('now', head ? `${head}\n${view.body}` : view.body, head ? 0 : view.focus)
      setText('left', `${s.queue.length}`)
      setText('count', `오늘 외움 ${s.done}개`)
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(CHOICES[i][1].join() === s.langs.join())))
      if (drawn === s) return
      drawn = s
      armed = null
      const now = s.open ? current(s)?.word.id : undefined
      // 뜻을 아직 안 본 단어는 여기서 미리 보이지 않게 한다.
      const seen = s.cards.filter((c) => c.born !== null && c.word.id !== s.queue[0]).sort((a, b) => b.born! - a.born!).slice(0, 50).map((c) => c.word.id)
      const ids = now ? [now, ...seen] : seen
      $('none').hidden = ids.length > 0
      $('words').replaceChildren(...ids.map((id) => row(s, id)))
    },
    saved(ok: boolean) { setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫지 마세요.') },
  }
}
