// 안경에 띄울 글과, 조작에 따른 상태 바뀜.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES } from './device.ts'
import { dueText, type Task } from './tasks.ts'
import { fitsBody, oneLine } from './text.ts'
import { ADD_ID, type Voice } from './voice.ts'

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean }

/** 고른 것은 번호가 아니라 id로 기억한다. 새로 받은 목록에서 순서가 바뀌어도 다른 것을 완료하지 않는다 */
export type State = { tasks: Task[] | null; id: string | null; confirming: boolean; error: string }
export const initial: State = { tasks: null, id: null, confirming: false, error: '' }

/** 할 일 뒤에 '+ 말로 적기' 줄이 하나 더 있다 */
const rowsOf = (s: State) => [...(s.tasks ?? []).map((t) => t.id), ADD_ID]
export const indexOf = (s: State) => Math.max(0, rowsOf(s).indexOf(s.id ?? ''))

export function loaded(s: State, tasks: Task[]): State {
  // '+ 말로 적기'를 고르고 있으면 새 목록이 와도 그대로 둔다. 다음 누르기가 완료로 가면 안 된다.
  const kept = s.id === ADD_ID || tasks.some((t) => t.id === s.id)
  // 고른 것이 없어졌으면 그 자리의 것을 고른다.
  const id = kept ? s.id : (tasks[Math.min(indexOf(s), tasks.length - 1)]?.id ?? null)
  return { tasks, id, confirming: s.confirming && kept, error: '' }
}

/** 방금 적은 것은 새 목록이 오기 전에 넣고 고른다. 고른 것과 화면이 어긋나면 다른 것을 완료할 수 있다 */
export const added = (s: State, id: string, title: string): State =>
  loaded({ ...s, id }, [...(s.tasks ?? []), { id, title, list: '', due: null }])

export function move(s: State, step: number): State {
  if (s.confirming) return { ...s, confirming: false }
  if (!s.tasks) return s
  const rows = rowsOf(s)
  return { ...s, id: rows[(indexOf(s) + step + rows.length) % rows.length] }
}

/** 누르면 한 번은 묻고, 다시 누르면 완료할 id를 돌려준다 */
export function press(s: State): { state: State; complete?: string; listen?: true } {
  if (!s.tasks) return { state: s }
  if (rowsOf(s)[indexOf(s)] === ADD_ID) return { state: { ...s, error: '' }, listen: true }
  if (!s.id) return { state: s }
  return s.confirming ? { state: { ...s, confirming: false }, complete: s.id } : { state: { ...s, confirming: true, error: '' } }
}

export function glassesView(s: State, now: number, voice: Voice = null): GlassesView {
  const view = (status: string, body: string[], hint: string, hintBright = false) =>
    ({ status: oneLine(status), body: body.join('\n'), hint: oneLine(hint) || ' ', hintBright })
  if (voice?.phase === 'listen') return view('말로 적기', ['듣고 있습니다', '할 일을 말하세요'], '누르면 끝 · 밀면 취소', true)
  if (voice?.phase === 'hear') return view('말로 적기', ['받아 적는 중입니다'], '밀면 취소')
  if (voice?.phase === 'confirm') return view('이대로 적을까요?', [fitsBody(voice.text).text], '누르면 저장 · 밀면 취소', true)
  if (voice?.phase === 'save') return view('말로 적기', ['저장하는 중입니다'], ' ')
  if (voice?.phase === 'note') return view('말로 적기', [oneLine(voice.text)], '누르면 목록', true)
  if (!s.tasks) return view('미리 알림', [oneLine(s.error || '목록을 받는 중입니다')], s.error ? '누르면 다시 받기' : ' ')
  if (!s.tasks.length) return view('미리 알림', ['남은 할 일이 없습니다', '> + 말로 적기'], s.error || '누르면 말로 적기', !!s.error)
  const i = indexOf(s)
  const task = s.tasks[i]
  if (s.confirming && task) return view('완료할까요?', [oneLine(task.title), oneLine([task.list, dueText(task.due, now)].filter(Boolean).join(' · '))], '누르면 완료 · 밀면 취소', true)
  const rows = [...s.tasks.map((t) => [dueText(t.due, now), t.title].filter(Boolean).join(' ')), '+ 말로 적기']
  const first = Math.min(Math.max(0, i - 1), Math.max(0, rows.length - BODY_LINES))
  const lines = rows.slice(first, first + BODY_LINES).map((text, n) => {
    // 다듬으면 앞 빈칸이 없어지므로 표시를 붙여 자른 뒤 빈칸으로 바꾼다.
    const line = oneLine(`> ${text}`)
    return first + n === i ? line : INDENT + line.slice(2)
  })
  const title = task ? `할 일 ${i + 1}/${s.tasks.length}` : `할 일 ${s.tasks.length}개`
  return view(title, lines, s.error || (task ? '밀면 이동 · 누르면 완료' : '밀면 이동 · 누르면 말로 적기'), !!s.error)
}
