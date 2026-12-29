// 폰 화면. 목록을 만들고, 담고, 고치고, 폰에서도 챙긴 것을 표시한다.
import { parseItems } from './items.ts'
import { addItems, type AppState, chooseList, currentList, deleteList, type Entry, restart, saveList, setDone, setPrice } from './lists.ts'
import { amountOf, countIn, nameOf, priceOf, readWon, totalOf, won } from './price.ts'
import { TEMPLATES } from './templates.ts'

type Host = {
  getState(): AppState
  /** keep이면 안경에서 보던 자리를 지킨다 */
  commit(next: AppState, keep?: boolean): Promise<boolean>
}

const TEXT_MAX = 10_000

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, onClick: () => void, className = 'btn') {
  const b = el('button', text, className)
  b.type = 'button'
  b.ariaLabel = label
  b.addEventListener('click', onClick)
  return b
}

export function createPhone(host: Host) {
  const nameInput = $<HTMLInputElement>('name')
  const textInput = $<HTMLTextAreaElement>('text')
  const moreInput = $<HTMLInputElement>('more')
  const budgetInput = $<HTMLInputElement>('budget')
  const saveButton = $<HTMLButtonElement>('save')
  let shown = ''
  let shownPlace = ''
  /** 한 번 더 누르면 할 일. 'restart' 또는 지울 목록의 번호 */
  let armed: number | 'restart' | null = null
  /** 고치는 중인 목록. 새로 만들면 null */
  let editing: number | null = null
  let nameTouched = false
  let template = ''
  /** 가격을 고치는 중인 것 */
  let pricing: number | null = null

  function openEditor(id: number | null) {
    const list = host.getState().lists.find((l) => l.id === id)
    editing = id
    nameTouched = !!list
    template = ''
    nameInput.value = list?.name ?? ''
    textInput.value = list?.text ?? ''
    budgetInput.value = list?.budget ? won(list.budget) : ''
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
    const total = totalOf(items.map((i) => ({ ...i, done: false })))
    const badBudget = budgetInput.value.trim() !== '' && readWon(budgetInput.value) === null
    setText('editor-status', badBudget ? '예산은 50000처럼 숫자로 적어 주세요.' : tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.` : items.length ? `챙길 것 ${items.length}개${groups.length ? ` · 묶음 이름: ${groups.join(', ')}` : ''}${total ? ` · 다 사면 ${won(total.all)}` : ''}` : '')
    saveButton.disabled = badBudget || tooLong || !items.length
  }

  function priceButton(e: Entry, i: number) {
    const amount = amountOf(e.text)
    const b = button(amount === null ? '가격' : won(amount), `${e.text} 가격 고치기`, () => {
      armed = null
      pricing = pricing === i ? null : i
      draw(host.getState())
      document.getElementById('price')?.focus()
    }, 'btn btn-text num')
    b.setAttribute('aria-expanded', String(pricing === i))
    return b
  }
  function priceForm(id: number, e: Entry, i: number) {
    const now = priceOf(e.text)
    const form = el('form', '', 'price-form')
    const count = countIn(e.text)
    const label = el('label', now && now.count > 1 ? `한 개 가격 (${now.count}개)` : count ? `합친 가격 (${count})` : '가격')
    label.htmlFor = 'price'
    label.className = 'field-label'
    const input = el('input', '')
    input.id = 'price'
    input.className = 'input'
    input.inputMode = 'numeric'
    input.autocomplete = 'off'
    input.placeholder = '비우면 가격을 뺍니다'
    input.value = now ? String(now.unit) : ''
    const row = el('div', '', 'input-row')
    const save = el('button', '바꾸기', 'btn')
    save.type = 'submit'
    row.append(input, save)
    const status = el('p', '', 'error')
    status.role = 'status'
    form.append(label, row, status)
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const unit = readWon(input.value)
      if (input.value.trim() && unit === null) { status.textContent = '3200처럼 숫자로 적어 주세요.'; return }
      const next = setPrice(host.getState(), id, i, unit)
      if (!next) { status.textContent = '여기서는 고치지 못했습니다. 아래의 고치기에서 글을 고쳐 주세요.'; return }
      pricing = null
      void host.commit(next, true)
    })
    return form
  }

  function drawItems(s: AppState) {
    const list = currentList(s)
    $('current').hidden = !list
    if (!list) return
    const done = list.items.filter((e) => e.done).length
    setText('current-name', list.name)
    const left = $('left')
    left.replaceChildren(`${list.items.length - done}`, el('small', '개 남음'))
    setText('count', done === list.items.length ? `${done}개 모두 챙겼습니다.` : `${list.items.length}개 가운데 ${done}개 챙김`)
    const total = totalOf(list.items)
    $('money').hidden = !total
    if (total) {
      setText('total', `담은 것 ${won(total.picked)} · 다 사면 ${won(total.all)}`)
      const rest = list.budget ? list.budget - total.picked : 0
      setText('budget-left', !list.budget ? '' : rest < 0 ? `예산 ${won(list.budget)}을 ${won(-rest)} 넘었습니다.`
        : total.all > list.budget ? `예산 ${won(list.budget)}. 다 사면 ${won(total.all - list.budget)} 넘습니다.` : `예산 ${won(list.budget)}. ${won(rest)} 남았습니다.`)
      $('budget-left').classList.toggle('error', !!list.budget && total.all > list.budget)
      setText('missing', total.missing ? `가격이 없는 ${total.missing}개는 빼고 더했습니다.` : '')
    }
    setText('restart', armed === 'restart' ? '한 번 더 누르면 모두 안 챙김' : '처음부터 다시')
    $<HTMLButtonElement>('restart').disabled = !done
    const groups: { name: string; rows: [Entry, number][] }[] = []
    list.items.forEach((e, i) => {
      if (groups.at(-1)?.name !== e.group) groups.push({ name: e.group, rows: [] })
      groups.at(-1)!.rows.push([e, i])
    })
    $('items').replaceChildren(...groups.flatMap(({ name, rows }) => {
      const ul = el('ul', '', 'panel list')
      ul.append(...rows.map(([e, i]) => {
        const box = el('input', '')
        box.type = 'checkbox'
        box.checked = e.done
        box.dataset.i = String(i)
        box.addEventListener('change', () => { armed = null; void host.commit(setDone(host.getState(), list.id, i, box.checked)) })
        const label = el('label', '', 'check')
        label.append(box, el('span', nameOf(e.text)))
        const li = el('li', '')
        li.append(label)
        // 짐 목록처럼 가격을 쓰지 않는 목록에는 가격 버튼을 보이지 않는다.
        if (total || list.budget) li.append(priceButton(e, i))
        if (pricing === i) li.append(priceForm(list.id, e, i))
        return li
      }))
      return [el('h3', name || '챙길 것', 'section-title'), ul]
    }))
  }

  function drawLists(s: AppState) {
    $('no-list').hidden = s.lists.length > 0
    $('lists').replaceChildren(...s.lists.map((l) => {
      const shown = l.id === s.current
      const choose = button('', shown ? `${l.name}, 안경에 표시 중, 고르기` : `${l.name} 고르기`, () => void host.commit(chooseList(host.getState(), l.id)), 'pick')
      choose.append(el('div', l.name), ...(shown ? [el('div', '안경에 표시 중', 'sub')] : []))
      choose.setAttribute('aria-pressed', String(l.id === s.current))
      const remove = button(armed === l.id ? '한 번 더 누르면 삭제' : '삭제', `${l.name} 삭제`, () => {
        if (armed !== l.id) return arm(l.id)
        armed = null
        void host.commit(deleteList(host.getState(), l.id))
      }, 'btn btn-text')
      remove.dataset.armed = ''
      if (armed === l.id) remove.className = 'btn btn-danger'
      const tools = el('div', '', 'tools')
      tools.append(button('고치기', `${l.name} 고치기`, () => openEditor(l.id), 'btn btn-text'), remove)
      const item = el('li', '', 'item stack')
      if (shown) item.setAttribute('aria-current', 'true')
      item.append(choose, tools)
      return item
    }))
  }

  function draw(s: AppState) {
    // 목록이 바뀌면 고치던 자리가 다른 것을 가리킬 수 있다.
    const list = currentList(s)
    const place = JSON.stringify([list?.id, list?.text])
    if (place !== shownPlace) pricing = null
    shownPlace = place
    const key = JSON.stringify([s, armed, pricing])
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
  budgetInput.addEventListener('input', check)
  nameInput.addEventListener('input', () => { nameTouched = nameInput.value.trim() !== '' })
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true
    const ok = await host.commit(saveList(host.getState(), editing, nameInput.value.trim() || '이름 없는 목록', textInput.value, readWon(budgetInput.value)))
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
