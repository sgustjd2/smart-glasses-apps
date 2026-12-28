// 안경에 띄울 글과, 조작에 따른 상태 바뀜.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES } from './device.ts'
import { dueText, type Task } from './tasks.ts'
import { oneLine } from './text.ts'

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean }

/** 고른 것은 번호가 아니라 id로 기억한다. 새로 받은 목록에서 순서가 바뀌어도 다른 것을 완료하지 않는다 */
export type State = { tasks: Task[] | null; id: string | null; confirming: boolean; error: string }
export const initial: State = { tasks: null, id: null, confirming: false, error: '' }

export const indexOf = (s: State) => Math.max(0, s.tasks?.findIndex((t) => t.id === s.id) ?? 0)

export function loaded(s: State, tasks: Task[]): State {
  const kept = tasks.some((t) => t.id === s.id)
  // 고른 것이 없어졌으면 그 자리의 것을 고른다.
  const id = kept ? s.id : (tasks[Math.min(indexOf(s), tasks.length - 1)]?.id ?? null)
  return { tasks, id, confirming: s.confirming && kept, error: '' }
}

export function move(s: State, step: number): State {
  if (s.confirming) return { ...s, confirming: false }
  if (!s.tasks?.length) return s
  return { ...s, id: s.tasks[(indexOf(s) + step + s.tasks.length) % s.tasks.length].id }
}

/** 누르면 한 번은 묻고, 다시 누르면 완료할 id를 돌려준다 */
export function press(s: State): { state: State; complete?: string } {
  if (!s.tasks?.length || !s.id) return { state: s }
  return s.confirming ? { state: { ...s, confirming: false }, complete: s.id } : { state: { ...s, confirming: true, error: '' } }
}

export function glassesView(s: State, now: number): GlassesView {
  const view = (status: string, body: string[], hint: string, hintBright = false) =>
    ({ status: oneLine(status), body: body.join('\n'), hint: oneLine(hint) || ' ', hintBright })
  if (!s.tasks) return view('미리 알림', [oneLine(s.error || '목록을 받는 중입니다')], s.error ? '누르면 다시 받기' : ' ')
  if (!s.tasks.length) return view('미리 알림', ['남은 할 일이 없습니다'], s.error || ' ', !!s.error)
  const i = indexOf(s)
  const task = s.tasks[i]
  if (s.confirming) return view('완료할까요?', [oneLine(task.title), oneLine([task.list, dueText(task.due, now)].filter(Boolean).join(' · '))], '누르면 완료 · 밀면 취소', true)
  const first = Math.min(Math.max(0, i - 1), Math.max(0, s.tasks.length - BODY_LINES))
  const lines = s.tasks.slice(first, first + BODY_LINES).map((t) => {
    // 다듬으면 앞 빈칸이 없어지므로 표시를 붙여 자른 뒤 빈칸으로 바꾼다.
    const line = oneLine(`> ${[dueText(t.due, now), t.title].filter(Boolean).join(' ')}`)
    return t.id === task.id ? line : INDENT + line.slice(2)
  })
  return view(`할 일 ${i + 1}/${s.tasks.length}`, lines, s.error || '밀면 이동 · 누르면 완료', !!s.error)
}
