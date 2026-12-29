// 폰 화면. 일정을 붙여넣고, 고르고, 고치고, 지운다.
import { type Day, dayText, isDay, parsePlan } from './plan.ts'
import { clockText, spanText } from './time.ts'
import { type AppState, chooseTrip, deleteTrip, saveTrip, today } from './trip.ts'
import type { GlassesView } from './view.ts'

type Host = { getState(): AppState; commit(next: AppState): Promise<boolean> }

const TEXT_MAX = 20_000
const EXAMPLE = `오사카 여행

1일차
10:30 간사이공항 도착
3시 호텔 체크인
- 난바역 5번 출구
- 예약번호 A1234
저녁 6시 반 저녁 식사

2일차
9시 교토로 이동
11:00~13:00 시장 구경과 점심`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, onClick: () => void, className = 'btn btn-text') {
  const b = el('button', text, className)
  b.type = 'button'
  b.ariaLabel = label
  b.addEventListener('click', onClick)
  return b
}
const inputDay = (value: string): Day | null => {
  const [y, m, d] = value.split('-').map(Number)
  return y && m && d && isDay({ y, m, d }) ? { y, m, d } : null
}
const dayInput = ({ y, m, d }: Day) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function createPhone(host: Host) {
  const nameInput = $<HTMLInputElement>('name')
  const textInput = $<HTMLTextAreaElement>('text')
  const startInput = $<HTMLInputElement>('start')
  const saveButton = $<HTMLButtonElement>('save')
  let shown = ''
  /** 한 번 더 누르면 지울 여행 */
  let armed: number | null = null
  /** 고치는 중인 여행. 새로 쓰면 null */
  let editing: number | null = null
  let savedOn = today(Date.now())
  let nameTouched = false

  function openEditor(id: number | null) {
    const trip = host.getState().trips.find((t) => t.id === id)
    editing = id
    nameTouched = !!trip
    // 고칠 때도 처음 저장한 날을 기준으로 연도를 읽는다.
    savedOn = trip?.savedOn ?? today(Date.now())
    nameInput.value = trip?.name ?? ''
    textInput.value = trip?.text ?? ''
    startInput.value = trip?.start ? dayInput(trip.start) : ''
    $('home').hidden = true
    $('editor').hidden = false
    setText('editor-title', trip ? '일정 고치기' : '일정 붙여넣기')
    $('example').hidden = !!trip
    preview()
    scrollTo(0, 0)
  }
  function closeEditor() {
    $('editor').hidden = true
    $('home').hidden = false
    scrollTo(0, 0)
  }

  function preview() {
    const start = inputDay(startInput.value)
    const plan = parsePlan(textInput.value, savedOn, start)
    if (!nameTouched) nameInput.value = plan.title.slice(0, 40)
    const tooLong = textInput.value.length > TEXT_MAX
    const needsStart = plan.needsStart && !start
    $('start-box').hidden = !plan.needsStart
    $('preview').hidden = !plan.items.length
    setText('editor-status', tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.`
      : !textInput.value.trim() ? ''
        : !plan.items.length ? "일정을 찾지 못했습니다. '12/27' 아래에 '15:00 호텔 체크인'처럼 적어 주세요."
          : needsStart ? '1일차 날짜를 골라 주세요.' : '')
    saveButton.disabled = tooLong || !plan.items.length || needsStart

    $('preview-days').replaceChildren(...plan.days.flatMap((day, n) => {
      const items = plan.items.filter((i) => i.day === n)
      if (!items.length) return []
      const list = el('ul', '', 'panel list')
      list.append(...items.map((item) => {
        const li = el('li', '', 'item stack')
        const line = el('p', '')
        if (item.span) line.append(el('time', spanText(item.span)), ' ')
        line.append(item.title)
        li.append(line)
        if (item.span && item.span.start >= 1440) li.append(el('p', '자정을 넘긴 다음 날로 읽었습니다.', 'sub warning'))
        else if (item.span?.guessed) li.append(el('p', `오전인지 오후인지 없어서 ${clockText(item.span.start)}로 읽었습니다.`, 'sub warning'))
        li.append(...item.details.map((d) => el('p', d, 'note')))
        return li
      }))
      return [el('h3', [`${day.number}일차`, day.date ? `${day.date.y}년 ${dayText(day.date)}` : '날짜 모름', day.label].filter(Boolean).join(' · '), 'section-title'), list]
    }))
    $('skipped').hidden = !plan.skipped.length
    $('skipped-lines').replaceChildren(...plan.skipped.map((line) => el('li', line)))
  }

  function drawTrips(s: AppState) {
    const key = JSON.stringify([s.trips.map((t) => [t.id, t.name]), s.current, armed])
    if (key === shown) return
    shown = key
    $('no-trip').hidden = s.trips.length > 0
    $('trips').replaceChildren(...s.trips.map((t) => {
      const choose = button('', `${t.name} 고르기`, () => void host.commit(chooseTrip(host.getState(), t.id)), 'pick')
      choose.append(el('div', t.name))
      choose.setAttribute('aria-pressed', String(t.id === s.current))
      const remove = button(armed === t.id ? '한 번 더 누르면 삭제' : '삭제', `${t.name} 삭제`, () => {
        if (armed !== t.id) {
          armed = t.id
          drawTrips(host.getState())
        } else {
          armed = null
          void host.commit(deleteTrip(host.getState(), t.id))
        }
      })
      remove.dataset.remove = ''
      if (armed === t.id) remove.className = 'btn btn-danger'
      const tools = el('div', '', 'tools')
      tools.append(button('고치기', `${t.name} 고치기`, () => openEditor(t.id)), remove)
      const item = el('li', '', 'item stack')
      if (t.id === s.current) item.setAttribute('aria-current', 'true')
      item.append(choose, tools)
      return item
    }))
  }

  $('add').addEventListener('click', () => openEditor(null))
  $('cancel').addEventListener('click', closeEditor)
  $('example').addEventListener('click', () => {
    textInput.value = EXAMPLE
    startInput.value = dayInput(today(Date.now()))
    preview()
  })
  textInput.addEventListener('input', preview)
  startInput.addEventListener('input', preview)
  nameInput.addEventListener('input', () => { nameTouched = nameInput.value.trim() !== '' })
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true
    const ok = await host.commit(saveTrip(host.getState(), editing, {
      name: nameInput.value.trim() || '이름 없는 여행', text: textInput.value, start: inputDay(startInput.value), savedOn,
    }))
    saveButton.disabled = false
    if (ok) return closeEditor()
    // 화면에는 들어갔지만 저장되지 않았다. 다시 누르면 같은 여행을 덮어쓴다.
    editing = host.getState().current
    setText('editor-status', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  })
  // iOS는 버튼에 포커스를 주지 않으므로 blur 대신 다른 곳을 누르는지 본다.
  const disarm = (e: Event) => {
    const target = e.target as HTMLElement
    if (armed === null || target.dataset.remove !== undefined) return
    // 버튼에 닿자마자 다시 그리면 그 버튼이 사라져 click이 오지 않는다. 버튼은 click이 끝난 뒤에 취소한다.
    if (e.type === 'pointerdown' && target.closest('button')) return
    armed = null
    drawTrips(host.getState())
  }
  document.addEventListener('pointerdown', disarm)
  document.addEventListener('click', disarm)
  $('app').hidden = false

  /** 안경에 나온 줄을 그대로 보여 준다. 핵심이 아닌 줄은 흐리게 */
  let nowShown = ''
  function drawNow(view: GlassesView) {
    const key = JSON.stringify(view)
    if (key === nowShown) return
    nowShown = key
    const row = (text: string, sub: boolean) => el('div', text, sub ? 'sub' : '')
    const [first, ...rest] = view.body.split('\n')
    // 첫 줄이 시각으로 시작하면 시각을 크게 둔다.
    const time = first.match(/^(\d\d:\d\d)(~\d\d:\d\d)?\s+(.*)$/)
    const head = row(view.hint.trim() || view.status, !view.hintBright)
    head.classList.add('when')
    const main = time ? [el('div', time[1], 'hero-num'), el('div', time[3], 'title')] : [row(first, view.focus !== undefined && view.focus !== 0)]
    if (time?.[2]) main[0].append(el('small', time[2]))
    $('now-body').replaceChildren(head, ...main, ...rest.map((line, i) => row(line, view.focus !== undefined && view.focus !== i + 1)))
  }

  return {
    render(s: AppState, view: GlassesView) {
      drawNow(view)
      drawTrips(s)
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
