// 폰 화면. 구간을 고치면 바로 저장한다.
import { type ApplyResult, createPaste } from './paste.ts'
import { type AppState, MAX_MINUTES, type Section, isMinutes, reset } from './timer.ts'
import { type GlassesView, minutesText } from './view.ts'

type Host = {
  getState(): AppState
  commit(next: AppState): void
  replaceSections(sections: Section[]): Promise<ApplyResult>
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** 한 줄씩 그린다. 줄마다 [글, 모양]이다. 내용이 같으면 다시 그리지 않는다 */
function setLines(id: string, lines: [string, string][]) {
  const el = $(id)
  const key = JSON.stringify(lines)
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...lines.map(([text, className]) => {
    const line = Object.assign(document.createElement('div'), { textContent: text, className })
    // 큰 값은 숫자만 크게 두고 '시간', '분'은 작게
    if (className === 'hero-num') line.replaceChildren(...text.split(/(\d+)/).filter(Boolean).map((part) => (/\d/.test(part) ? part : Object.assign(document.createElement('small'), { textContent: part }))))
    return line
  }))
}

export function createPhone(host: Host) {
  const list = $<HTMLOListElement>('sections')
  const total = $('total')
  const lockNote = $('lock-note')
  const saveStatus = $('save-status')
  const addButton = $<HTMLButtonElement>('add')
  const pasteButton = $<HTMLButtonElement>('paste-open')
  const editor = $('editor')
  const resetButton = $<HTMLButtonElement>('reset')
  let resetArmed = false
  let locked = false

  const setSections = (sections: Section[]) => host.commit({ ...host.getState(), sections })

  function patch(index: number, change: Partial<Section>) {
    setSections(host.getState().sections.map((s, i) => (i === index ? { ...s, ...change } : s)))
  }

  function move(index: number, to: number) {
    const sections = [...host.getState().sections]
    sections.splice(to, 0, ...sections.splice(index, 1))
    setSections(sections)
    drawList()
  }

  function button(text: string, label: string, disabled: boolean, onClick: () => void, className = 'btn') {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = className
    b.textContent = text
    b.ariaLabel = label
    b.disabled = disabled
    b.addEventListener('click', onClick)
    return b
  }

  // 입력 중 포커스와 한글 조합이 끊기지 않게, 줄이 바뀔 때만 목록을 다시 그린다.
  function drawList() {
    const { sections } = host.getState()
    list.replaceChildren(...sections.map((section, i) => {
      const label = `${i + 1}번 구간`
      const name = document.createElement('input')
      name.className = 'input'
      name.value = section.name
      name.maxLength = 40
      name.placeholder = `구간 ${i + 1}`
      name.ariaLabel = `${label} 이름`
      name.addEventListener('input', () => patch(i, { name: name.value }))

      const minutes = document.createElement('input')
      minutes.type = 'number'
      minutes.className = 'input minutes'
      minutes.inputMode = 'numeric'
      minutes.min = '1'
      minutes.max = String(MAX_MINUTES)
      minutes.value = String(section.minutes)
      minutes.ariaLabel = `${label} 예정 시간(분)`
      minutes.addEventListener('input', () => {
        const value = Number(minutes.value)
        const valid = isMinutes(value)
        minutes.setAttribute('aria-invalid', String(!valid))
        if (valid) patch(i, { minutes: value })
      })
      // 잘못된 값으로 끝내면 마지막으로 저장한 값으로 되돌린다.
      minutes.addEventListener('blur', () => {
        minutes.value = String(host.getState().sections[i]?.minutes ?? '')
        minutes.removeAttribute('aria-invalid')
      })

      const unit = document.createElement('span')
      unit.textContent = '분'
      const head = document.createElement('div')
      head.className = 'row-head'
      head.append(name, minutes, unit)
      const tools = document.createElement('div')
      tools.className = 'tools'
      // 강의 중에는 쓸 수 없는 버튼을 치운다.
      tools.hidden = locked
      tools.append(
        button('위로', `${label} 위로`, locked || i === 0, () => move(i, i - 1), 'btn btn-text'),
        button('아래로', `${label} 아래로`, locked || i === sections.length - 1, () => move(i, i + 1), 'btn btn-text'),
        button('삭제', `${label} 삭제`, locked, () => {
          setSections(host.getState().sections.filter((_, j) => j !== i))
          drawList()
        }, 'btn btn-text'),
      )
      const row = document.createElement('li')
      row.append(head, tools)
      return row
    }))
  }

  addButton.addEventListener('click', () => {
    setSections([...host.getState().sections, { name: '', minutes: 10 }])
    drawList()
    list.lastElementChild?.querySelector('input')?.focus()
  })

  const paste = createPaste({
    sectionCount: () => host.getState().sections.length,
    apply: host.replaceSections,
    onClose(savedCount) {
      editor.hidden = false
      if (savedCount !== null) {
        drawList()
        saveStatus.textContent = `구간 ${savedCount}개를 저장했습니다`
      }
      pasteButton.focus()
    },
  })
  pasteButton.addEventListener('click', () => {
    editor.hidden = true
    paste.open()
  })

  resetButton.addEventListener('click', () => {
    if (resetArmed) host.commit(reset(host.getState()))
    else {
      resetArmed = true
      resetButton.textContent = '한 번 더 누르면 시간이 지워집니다'
    }
  })
  // iOS는 버튼에 포커스를 주지 않으므로 blur 대신 다른 곳을 누르는지 본다.
  document.addEventListener('pointerdown', (e) => {
    if (e.target !== resetButton) disarm()
  })
  function disarm() {
    resetArmed = false
    resetButton.textContent = '처음부터 다시'
  }

  drawList()
  $('app').hidden = false

  return {
    render(state: AppState, view: GlassesView) {
      // 남은 시간이 있으면 크게, 시작 전 안내는 제목 크기로
      const [, value = view.big?.value ?? '', label = ''] = view.big?.value.match(/^(.*) (남음|초과)$/) ?? []
      const main: [string, string][] = view.big
        ? [[value, /\d/.test(value) ? 'hero-num' : 'title'], [label, 'sub'], ...view.big.notes.map((note): [string, string] => [note, 'title'])]
        : [[view.main, 'title']]
      setLines('now', [[view.title, 'sub'], ...main, [view.sub, view.subBright ? '' : 'sub']])
      const inProgress = state.status !== 'idle'
      if (locked !== inProgress) {
        locked = inProgress
        // 버튼만 바꾼다. 입력 중인 칸은 건드리지 않는다.
        list.querySelectorAll('li').forEach((row, i, rows) => {
          const [up, down, remove] = row.querySelectorAll('button')
          up.disabled = locked || i === 0
          down.disabled = locked || i === rows.length - 1
          remove.disabled = locked
          row.querySelector<HTMLElement>('.tools')!.hidden = locked
        })
        disarm()
      }
      addButton.disabled = locked
      pasteButton.disabled = locked
      lockNote.hidden = !locked
      resetButton.hidden = !locked
      const sum = state.sections.reduce((n, s) => n + s.minutes, 0)
      total.textContent = sum ? `전체 ${minutesText(sum)}` : '구간을 추가하면 전체 시간이 나옵니다'
    },
    saved(ok: boolean) {
      saveStatus.textContent = ok ? '저장됨' : '저장하지 못했습니다. 다시 고치면 한 번 더 저장합니다.'
    },
  }
}
