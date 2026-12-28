// 폰 화면. 글로 담고, 고치고, 지우며, 음성 인식을 켠다.
import { addItem, type Cart, clearItems, editItem, type Item, learnName, PRICE_MAX, removeItem, total, validEntry } from './cart.ts'
import type { Flow } from './flow.ts'
import { type Entry, parseEntry, won } from './price.ts'
import { entryText, type GlassesView } from './view.ts'

type Host = { getCart(): Cart; commit(cart: Cart): Promise<boolean>; startVoice(): void }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function button(text: string, label: string, onClick: () => void) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.ariaLabel = label
  b.addEventListener('click', onClick)
  return b
}
function field(label: string, value: string, numeric: boolean) {
  const box = document.createElement('label')
  const input = document.createElement('input')
  input.value = value
  input.autocomplete = 'off'
  if (numeric) input.inputMode = 'numeric'
  box.append(label, input)
  return { box, input }
}

export function createPhone(host: Host) {
  const entryInput = $<HTMLInputElement>('entry')
  const micInput = $<HTMLInputElement>('phone-mic')
  let shown: readonly Item[] | null = null
  let editing: number | null = null
  let clearArmed = false

  const read = () => {
    const entry = parseEntry(entryInput.value)
    return entry && validEntry(entry) ? entry : null
  }
  function preview() {
    const entry = read()
    $<HTMLButtonElement>('add').disabled = !entry
    setText('preview', entry ? `이렇게 담습니다: ${entryText(entry)}` : entryInput.value.trim() ? '가격을 찾지 못했습니다. 예: 우유 3200원' : '')
  }

  function editor(item: Item) {
    const li = document.createElement('li')
    const name = field('상품', item.name, false)
    const price = field('하나 가격', String(item.price), true)
    const count = field('개수', String(item.count), true)
    name.input.maxLength = 20
    const error = document.createElement('p')
    error.className = 'error'
    error.role = 'status'
    const number = (text: string) => Number(text.replace(/[,\s원개]/g, '') || NaN)
    const save = button('저장', `${item.name} 저장`, () => {
      const entry: Entry = { name: name.input.value, price: number(price.input.value), count: number(count.input.value) }
      if (!validEntry(entry)) return void (error.textContent = `가격은 ${won(PRICE_MAX)}까지, 개수는 1~99로 적어 주세요.`)
      editing = null
      const cart = editItem(host.getCart(), item.id, entry)
      void host.commit(entry.name.trim() === item.name ? cart : learnName(cart, entry.name))
    })
    const cancel = button('취소', '고치기 취소', () => { editing = null; list(host.getCart()) })
    const tools = document.createElement('div')
    tools.className = 'tools'
    tools.append(save, cancel)
    li.append(name.box, price.box, count.box, error, tools)
    return li
  }

  function list(cart: Cart) {
    shown = cart.items
    $('empty').hidden = cart.items.length > 0
    $('clear').hidden = !cart.items.length
    setText('clear', clearArmed ? '한 번 더 누르면 모두 지웁니다' : '모두 비우기')
    $('items').replaceChildren(...[...cart.items].reverse().map((item) => {
      if (item.id === editing) return editor(item)
      const li = document.createElement('li')
      const text = document.createElement('p')
      text.textContent = entryText(item)
      const tools = document.createElement('div')
      tools.className = 'tools'
      tools.append(
        button('고치기', `${item.name} 고치기`, () => { editing = item.id; list(host.getCart()) }),
        button('빼기', `${item.name} 빼기`, () => void host.commit(removeItem(host.getCart(), item.id))),
      )
      li.append(text, tools)
      return li
    }))
  }

  entryInput.addEventListener('input', preview)
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const entry = read()
    if (!entry) return
    entryInput.value = ''
    preview()
    await host.commit(learnName(addItem(host.getCart(), entry), entry.name))
  })
  $('clear').addEventListener('click', () => {
    if (clearArmed) {
      clearArmed = false
      editing = null
      void host.commit(clearItems(host.getCart()))
    } else {
      clearArmed = true
      list(host.getCart())
    }
  })
  // iOS는 버튼에 포커스를 주지 않으므로 blur 대신 다른 곳을 누르는지 본다.
  document.addEventListener('pointerdown', (e) => {
    if (!clearArmed || (e.target as HTMLElement).id === 'clear') return
    clearArmed = false
    setText('clear', '모두 비우기')
  })
  micInput.addEventListener('change', () => void host.commit({ ...host.getCart(), phoneMic: micInput.checked }))
  $('start-voice').addEventListener('click', host.startVoice)
  micInput.checked = host.getCart().phoneMic
  $('app').hidden = false

  /** 안경에 나온 줄을 그대로 보여 준다. 핵심이 아닌 줄은 흐리게 */
  let nowShown = ''
  function drawNow(view: GlassesView) {
    const key = JSON.stringify(view)
    if (key === nowShown) return
    nowShown = key
    const row = (text: string, sub: boolean) => Object.assign(document.createElement('div'), { textContent: text, className: sub ? 'sub' : '' })
    $('now-body').replaceChildren(row(view.hint.trim() || view.status, !view.hintBright),
      ...view.body.split('\n').map((line, i) => row(line, view.focus !== undefined && view.focus !== i)))
  }

  return {
    render({ cart }: Flow, view: GlassesView) {
      setText('total', won(total(cart)))
      drawNow(view)
      if (cart.items !== shown) list(cart)
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
    voice(text: string, canStart: boolean) {
      setText('voice-status', text)
      $('start-voice').hidden = !canStart
    },
  }
}
