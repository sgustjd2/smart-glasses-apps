// 폰 화면. 목록을 만들고, 담고, 고치고, 폰에서도 챙긴 것을 표시한다.
import { parseItems } from './items.ts'
import { addItems, type AppState, chooseList, currentList, deleteList, type Entry, restart, saveList, setDone } from './lists.ts'
import { TEMPLATES } from './templates.ts'

type Host = { getState(): AppState; commit(next: AppState): Promise<boolean> }

const TEXT_MAX = 10_000

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, onClick: () => void) {
  const b = el('button', text)
  b.type = 'button'
  b.ariaLabel = label
  b.addEventListener('click', onClick)
  return b
}

export function createPhone(host: Host) {
  const nameInput = $<HTMLInputElement>('name')
  const textInput = $<HTMLTextAreaElement>('text')
  const moreInput = $<HTMLInputElement>('more')
  const saveButton = $<HTMLButtonElement>('save')
  let shown = ''
  /** 한 번 더 누르면 할 일. 'restart' 또는 지울 목록의 번호 */
  let armed: number | 'restart' | null = null
  /** 고치는 중인 목록. 새로 만들면 null */
  let editing: number | null = null
  let nameTouched = false
  let template = ''

  function openEditor(id: number | null) {
    const list = host.getState().lists.find((l) => l.id === id)
    editing = id
    nameTouched = !!list
    template = ''
    nameInput.value = list?.name ?? ''
    textInput.value = list?.text ?? ''
    $('home').hidden = true
    $('editor').hidden = false
    $('template-box').hidden = !!list
    setText('editor-title', list ? '목록 고치기' : '새 목록 만들기')
    check()
    scrollTo(0, 0)
  }
  function closeEditor() {
    $('editor').hidden = true
    $('home').hidden = false
    scrollTo(0, 0)
  }
  function check() {
    const { title, items } = parseItems(textInput.value)
    const groups = [...new Set(items.map((i) => i.group).filter(Boolean))]
    if (!nameTouched) nameInput.value = (title || template).slice(0, 40)
    const tooLong = textInput.value.length > TEXT_MAX
    setText('editor-status', tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.` : items.length ? `챙길 것 ${items.length}개${groups.length ? ` · 묶음 이름: ${groups.join(', ')}` : ''}` : '')
    saveButton.disabled = tooLong || !items.length
  }

  function drawItems(s: AppState) {
    const list = currentList(s)
    $('current').hidden = !list
    if (!list) return
    const done = list.items.filter((e) => e.done).length
    setText('current-name', list.name)
    setText('count', done === list.items.length ? `${done}개 모두 챙겼습니다.` : `${list.items.length}개 가운데 ${done}개 챙김`)
    setText('restart', armed === 'restart' ? '한 번 더 누르면 모두 안 챙김으로 바꿉니다' : '처음부터 다시')
    $<HTMLButtonElement>('restart').disabled = !done
    const groups: { name: string; rows: [Entry, number][] }[] = []
    list.items.forEach((e, i) => {
      if (groups.at(-1)?.name !== e.group) groups.push({ name: e.group, rows: [] })
      groups.at(-1)!.rows.push([e, i])
    })
    $('items').replaceChildren(...groups.flatMap(({ name, rows }) => {
      const ul = el('ul', '')
      ul.append(...rows.map(([e, i]) => {
        const box = el('input', '')
        box.type = 'checkbox'
        box.checked = e.done
        box.dataset.i = String(i)
        box.addEventListener('change', () => { armed = null; void host.commit(setDone(host.getState(), list.id, i, box.checked)) })
        const label = el('label', '')
        label.append(box, el('span', e.text))
        const li = el('li', '')
        li.append(label)
        return li
      }))
      return name ? [el('h3', name), ul] : [ul]
    }))
  }

  function drawLists(s: AppState) {
    $('no-list').hidden = s.lists.length > 0
    $('lists').replaceChildren(...s.lists.map((l) => {
      const choose = button(l.name, `${l.name} 고르기`, () => void host.commit(chooseList(host.getState(), l.id)))
      choose.className = 'choose'
      choose.setAttribute('aria-pressed', String(l.id === s.current))
      const remove = button(armed === l.id ? '한 번 더 누르면 삭제' : '삭제', `${l.name} 삭제`, () => {
        if (armed !== l.id) return arm(l.id)
        armed = null
        void host.commit(deleteList(host.getState(), l.id))
      })
      remove.dataset.armed = ''
      const tools = el('div', '', 'tools')
      tools.append(button('고치기', `${l.name} 고치기`, () => openEditor(l.id)), remove)
      const item = el('li', '')
      item.append(choose, tools)
      return item
    }))
  }

  function draw(s: AppState) {
    const key = JSON.stringify([s, armed])
    if (key === shown) return
    shown = key
    // 다시 그려도 누르던 자리를 잃지 않게 한다.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.i
    drawItems(s)
    drawLists(s)
    if (focused !== undefined) document.querySelector<HTMLElement>(`#items [data-i="${focused}"]`)?.focus({ preventScroll: true })
  }
  function arm(what: typeof armed) {
    armed = what
    draw(host.getState())
  }

  $('templates').append(...TEMPLATES.map((t) => button(t.name, `${t.name} 기본 목록 넣기`, () => {
    template = t.name
    // 이미 적은 글은 지우지 않고 뒤에 붙인다.
    textInput.value = textInput.value.trim() ? `${textInput.value.trimEnd()}\n\n${t.text}` : t.text
    check()
  })))
  $('add-form').addEventListener('submit', (e) => {
    e.preventDefault()
    const { current } = host.getState()
    if (current === null || !moreInput.value.trim()) return
    void host.commit(addItems(host.getState(), current, moreInput.value))
    moreInput.value = ''
  })
  $('restart').dataset.armed = ''
  $('restart').addEventListener('click', () => {
    if (armed !== 'restart') return arm('restart')
    armed = null
    void host.commit(restart(host.getState(), host.getState().current!))
  })
  $('new').addEventListener('click', () => openEditor(null))
  $('cancel').addEventListener('click', closeEditor)
  textInput.addEventListener('input', check)
  nameInput.addEventListener('input', () => { nameTouched = nameInput.value.trim() !== '' })
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true
    const ok = await host.commit(saveList(host.getState(), editing, nameInput.value.trim() || '이름 없는 목록', textInput.value))
    saveButton.disabled = false
    if (ok) return closeEditor()
    // 화면에는 들어갔지만 저장되지 않았다. 다시 누르면 같은 목록을 덮어쓴다.
    editing = host.getState().current
    setText('editor-status', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  })
  // 다른 곳을 누르면 취소한다. pointerdown에서 다시 그리면 누르던 버튼이 사라져 click이 오지 않는다.
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement
    // 챙길 것을 누른 click에서 다시 그리면 뒤이어 올 change가 사라진다. 거기서는 change가 취소한다.
    if (armed !== null && target.dataset.armed === undefined && !target.closest('#items')) arm(null)
  })
  $('app').hidden = false

  return {
    render: draw,
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
