// 폰 화면. 회의를 시작하고 끝내고, 정리된 회의록을 본다.
import { type AppState, type Meeting, parseAgenda } from './meeting.ts'
import { type GlassesView, stageText } from './view.ts'

type Host = {
  getState(): AppState
  setAgenda(agenda: string): void
  begin(): void
  end(): void
  /** 서버의 회의를 바꾼다 */
  change(id: string, path: string, init: RequestInit): Promise<boolean>
  script(id: string): Promise<string>
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  // '> '는 안경에서 고른 줄 표시라 폰에는 옮기지 않는다.
  el.replaceChildren(...body.split('\n').map((text, i) => Object.assign(document.createElement('div'), { textContent: text.replace(/^\s*(> )?/, ''), className: focus === undefined || focus === i ? '' : 'sub' })))
}
const dateOf = (id: string) => `${Number(id.slice(4, 6))}월 ${Number(id.slice(6, 8))}일 ${id.slice(9, 11)}:${id.slice(11, 13)}`

export function createPhone(host: Host) {
  const agenda = $<HTMLTextAreaElement>('agenda')
  const summary = $<HTMLTextAreaElement>('summary')
  let opened: string | null = null
  let meetings: Meeting[] = []
  let drawn = ''
  let armed = false

  agenda.value = host.getState().agenda
  agenda.addEventListener('input', () => {
    host.setAgenda(agenda.value)
    const items = parseAgenda(agenda.value)
    const total = items.reduce((sum, i) => sum + (i.ms ?? 0), 0) / 60_000
    setText('agenda-status', items.length ? `안건 ${items.length}개${total ? ` · 모두 ${total}분` : ''}` : '')
  })
  $('begin').addEventListener('click', host.begin)
  $('end').addEventListener('click', host.end)

  function open(id: string | null) {
    opened = id
    disarm()
    const m = meetings.find((x) => x.id === id)
    $('home').hidden = !!m
    $('detail').hidden = !m
    scrollTo(0, 0)
    if (!m) return
    setText('detail-title', m.title || dateOf(m.id))
    setText('detail-date', dateOf(m.id))
    summary.value = m.summary
    setText('detail-status', m.stage === 'done' ? '' : `${stageText(m)}.${m.error ? ` ${m.error}` : ''}`)
    $('done').hidden = m.stage !== 'done'
    $('retry').hidden = m.stage !== 'failed' && m.stage !== 'recording'
    setText('script', '')
    void host.script(m.id).then((text) => { if (opened === m.id) { setText('script', text); $('script-box').hidden = !text } })
  }
  function disarm() { armed = false; setText('remove', '이 회의 지우기') }
  const say = (text: string) => setText('detail-status', text)

  $('back').addEventListener('click', () => open(null))
  $('save').addEventListener('click', async () => { if (opened) say(await host.change(opened, '/summary', { method: 'PUT', body: summary.value }) ? '저장했습니다.' : '저장하지 못했습니다. 다시 눌러 주세요.') })
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(summary.value); say('복사했습니다.') } catch { summary.select(); say('복사하지 못했습니다. 글을 길게 눌러 복사하세요.') }
  })
  $('retry').addEventListener('click', async () => {
    if (opened && !(await host.change(opened, '/finish', { method: 'POST' }))) return say('서버에 연결하지 못했습니다.')
    open(null)
  })
  $('remove').addEventListener('click', async () => {
    if (!armed) { armed = true; return setText('remove', '한 번 더 누르면 요약과 받아쓴 글을 모두 지웁니다') }
    if (opened && !(await host.change(opened, '', { method: 'DELETE' }))) return say('지우지 못했습니다.')
    open(null)
  })
  document.addEventListener('click', (e) => { if (armed && e.target !== $('remove')) disarm() })
  $('app').hidden = false

  return {
    render({ run }: AppState, list: Meeting[], server: boolean, view: GlassesView) {
      meetings = list
      setText('server', server ? '' : '내 컴퓨터의 서버에 연결되지 않아 녹음과 요약은 쉽니다. 안건과 시간은 계속 볼 수 있습니다.')
      $('now').hidden = !run
      $('ready').hidden = !!run
      if (run) {
        setText('now-status', view.status)
        $('now-status').classList.toggle('error', view.hintBright)
        setLines('now-body', view.body, view.focus)
        $('end').hidden = run.ended
      }
      const shown = list.filter((m) => m.id !== run?.id)
      const key = JSON.stringify(shown.map((m) => [m.id, m.stage, m.title]))
      if (key === drawn) return
      drawn = key
      $('none').hidden = shown.length > 0
      $('meetings').replaceChildren(...shown.map((m) => {
        const name = m.title || dateOf(m.id)
        const title = document.createElement('div')
        title.textContent = name
        const note = document.createElement('div')
        note.className = m.stage === 'failed' ? 'sub danger' : 'sub'
        note.textContent = m.stage === 'done' ? dateOf(m.id) : `${dateOf(m.id)} · ${stageText(m)}`
        const words = document.createElement('div')
        words.className = 'item-main'
        words.append(title, note)
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'btn'
        b.textContent = '보기'
        b.ariaLabel = `${name} 보기`
        b.addEventListener('click', () => open(m.id))
        const li = document.createElement('li')
        li.className = 'item'
        li.append(words, b)
        return li
      }))
    },
    saved(ok: boolean) { setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫지 마세요.') },
  }
}
