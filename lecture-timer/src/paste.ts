// 폰의 "강의안 붙여넣기" 화면. 붙여넣은 글은 화면에만 두고 저장하거나 기록하지 않는다.
import { type PlanSection, parsePlan } from './plan.ts'
import { MAX_MINUTES, type Section, isMinutes } from './timer.ts'
import { minutesText } from './view.ts'

export type ApplyResult = 'saved' | 'failed' | 'locked'

type Host = {
  sectionCount(): number
  /** 저장에 성공했을 때만 구간을 바꾼다 */
  apply(sections: Section[]): Promise<ApplyResult>
  onClose(savedCount: number | null): void
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export function createPaste(host: Host) {
  const panel = $('paste')
  const text = $<HTMLTextAreaElement>('paste-text')
  const help = $('paste-help')
  const preview = $('paste-preview')
  const total = $('paste-total')
  const notices = $('paste-notices')
  const list = $<HTMLOListElement>('paste-sections')
  const replaces = $('paste-replaces')
  const status = $('paste-status')
  const applyButton = $<HTMLButtonElement>('paste-apply')
  const cancelButton = $<HTMLButtonElement>('paste-cancel')
  let sections: PlanSection[] = []
  let saving = false

  function drawSummary() {
    const missing = sections.filter((s) => s.minutes === null).length
    const sum = sections.reduce((n, s) => n + (s.minutes ?? 0), 0)
    total.textContent = `구간 ${sections.length}개 · 전체 ${minutesText(sum)}`
    status.textContent = missing ? `시간이 없는 구간이 ${missing}개 있습니다. 모두 적으면 적용할 수 있습니다.` : ''
    applyButton.disabled = saving || !sections.length || missing > 0
  }

  function row(section: PlanSection, i: number) {
    const name = document.createElement('p')
    name.textContent = `${i + 1}. ${section.name}`

    const minutes = document.createElement('input')
    minutes.type = 'number'
    minutes.className = 'input minutes'
    minutes.inputMode = 'numeric'
    minutes.min = '1'
    minutes.max = String(MAX_MINUTES)
    minutes.value = String(section.minutes ?? '')
    minutes.ariaLabel = `${i + 1}번 구간 ${section.name} 예정 시간(분)`
    const note = document.createElement('p')
    note.className = 'note danger'
    note.id = `paste-note-${i}`
    note.textContent = section.unclear
      ? `시간을 정확히 읽지 못했습니다. 1~${MAX_MINUTES} 사이로 적어 주세요.`
      : `시간이 없습니다. 1~${MAX_MINUTES} 사이로 적어 주세요.`
    minutes.setAttribute('aria-describedby', note.id)
    const mark = () => {
      note.hidden = section.minutes !== null
      minutes.setAttribute('aria-invalid', String(section.minutes === null))
    }
    mark()
    minutes.addEventListener('input', () => {
      const value = Number(minutes.value)
      section.minutes = isMinutes(value) ? value : null
      mark()
      drawSummary()
    })

    const unit = document.createElement('span')
    unit.textContent = '분'
    const tools = document.createElement('div')
    tools.className = 'tools'
    tools.append(minutes, unit)
    const item = document.createElement('li')
    item.append(name, tools, note)
    return item
  }

  function drawPreview() {
    const plan = parsePlan(text.value)
    sections = plan.sections
    preview.hidden = !sections.length
    help.hidden = !text.value.trim() || sections.length > 0
    notices.replaceChildren(...plan.notices.map((notice) => {
      const item = document.createElement('li')
      item.textContent = notice
      return item
    }))
    const count = host.sectionCount()
    replaces.textContent = count ? `지금 구간 ${count}개가 바뀝니다.` : ''
    list.replaceChildren(...sections.map(row))
    drawSummary()
  }

  function close(savedCount: number | null) {
    text.value = ''
    drawPreview()
    panel.hidden = true
    host.onClose(savedCount)
  }

  function setSaving(on: boolean) {
    saving = on
    text.disabled = on
    cancelButton.disabled = on
    list.querySelectorAll('input').forEach((input) => { input.disabled = on })
    applyButton.textContent = on ? '저장하는 중' : '이 구간으로 바꾸기'
    drawSummary()
  }

  text.addEventListener('input', drawPreview)
  cancelButton.addEventListener('click', () => close(null))
  applyButton.addEventListener('click', async () => {
    const ready = sections.flatMap(({ name, minutes }) => (isMinutes(minutes) ? [{ name, minutes }] : []))
    if (saving || !ready.length || ready.length !== sections.length) return
    setSaving(true)
    const result = await host.apply(ready)
    setSaving(false)
    if (result === 'saved') close(ready.length)
    else {
      status.textContent = result === 'locked'
        ? '강의 중에는 바꿀 수 없습니다. 위의 "처음부터 다시"를 두 번 누른 뒤 적용해 주세요.'
        : '저장하지 못해 구간을 바꾸지 않았습니다. 다시 눌러 주세요.'
    }
  })

  return {
    open() {
      panel.hidden = false
      drawPreview()
      text.focus()
    },
  }
}
