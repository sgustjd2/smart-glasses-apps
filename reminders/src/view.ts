// 안경에 띄울 글과, 조작에 따른 상태 바뀜.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES } from './device.ts'
import { dueText, type Task } from './tasks.ts'
import type { Box, Layout } from './scene.ts'
import { fitsBody, oneLine } from './text.ts'
import { ADD_ID, type Voice } from './voice.ts'

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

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

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

/** 왼쪽에 남은 수를 크게, 오른쪽 테두리 상자에 고른 것, 그 아래에 다음 것. 테두리는 움직이지 않고 내용만 바뀐다 */
function sceneOf(count: number, title: string, chosen: string, rest: string[], bright: boolean, confirming: boolean): Layout {
  const row = (i: number): Box => ({ x: 200, y: 140 + i * 50, w: 372, h: 35, text: rest[i] ?? ' ', color: confirming ? 4 : 2 })
  return {
    key: 'list',
    boxes: [
      { x: 8, y: 6, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 192, y: 48, w: 380, h: 72, text: chosen, border: 1 },
      row(0), row(1),
    ],
    pics: [{ x: 8, y: 48, w: 176, h: 140, ops: [['text', `${count}`, 88, 100, count > 99 ? 80 : 112, '#fff', 'center'], ['text', '남음', 88, 134, 26, '#999', 'center']] }],
  }
}

export function glassesView(s: State, now: number, voice: Voice = null): GlassesView {
  const view = (status: string, body: string[], more: { hint?: string; bright?: boolean; focus?: number; paragraph?: boolean } = {}): GlassesView =>
    ({ status: oneLine(status), body: body.join('\n'), hint: oneLine(more.hint ?? '') || ' ', hintBright: !!more.bright, focus: more.focus, paragraph: more.paragraph })
  if (voice?.phase === 'listen') return view('말로 적기', ['듣고 있습니다', '할 일을 말하세요', '누르면 끝 · 밀면 취소'], { bright: true, focus: 0 })
  if (voice?.phase === 'hear') return view('말로 적기', ['받아 적는 중입니다'])
  if (voice?.phase === 'confirm') return view('누르면 저장 · 밀면 취소', [fitsBody(voice.text).text], { bright: true, paragraph: true })
  if (voice?.phase === 'save') return view('말로 적기', ['저장하는 중입니다'])
  if (voice?.phase === 'note') return view('말로 적기', [oneLine(voice.text), '누르면 목록'], { bright: true, focus: 0 })
  if (!s.tasks) return view('미리 알림', s.error ? [s.error, '누르면 다시 받기'] : ['목록을 받는 중입니다'], { focus: 0 })
  if (!s.tasks.length) return view('미리 알림', ['남은 할 일이 없습니다', '> + 말로 적기'], { hint: s.error, bright: !!s.error, focus: 1 })
  const i = indexOf(s)
  const task = s.tasks[i]
  if (s.confirming && task) {
    const meta = [task.list, dueText(task.due, now)].filter(Boolean).join(' · ')
    return { ...view('완료할까요?', [oneLine(task.title), ...(meta ? [oneLine(meta)] : []), '누르면 완료 · 밀면 취소'], { bright: true, focus: 0 }), layout: sceneOf(s.tasks.length, '완료할까요?', `${fitIn(task.title, 356)}\n${fitIn(meta || ' ', 356)}`, ['누르면 완료 · 밀면 취소'], true, true) }
  }
  const rows = [...s.tasks.map((t) => [t.title, dueText(t.due, now)].filter(Boolean).join(' · ')), '+ 말로 적기']
  const first = Math.min(Math.max(0, i - 1), Math.max(0, rows.length - BODY_LINES))
  const lines = rows.slice(first, first + BODY_LINES).map((text, n) => {
    // 다듬으면 앞 빈칸이 없어지므로 표시를 붙여 자른 뒤 빈칸으로 바꾼다.
    const line = oneLine(`> ${text}`)
    return first + n === i ? line : INDENT + line.slice(2)
  })
  const title = task ? `할 일 ${i + 1}/${s.tasks.length}` : `할 일 ${s.tasks.length}개`
  const metaOf = (t: Task) => [t.list, dueText(t.due, now)].filter(Boolean).join(' · ')
  const chosen = task ? `${fitIn(task.title, 356)}\n${fitIn(metaOf(task) || ' ', 356)}` : '+ 말로 적기\n누르면 말하기'
  const rest = rows.slice(i + 1, i + 3).map((text) => fitIn(text, 362))
  return { ...view(title, lines, { hint: s.error, bright: !!s.error, focus: i - first }), layout: sceneOf(s.tasks.length, oneLine(s.error || title), chosen, rest, !!s.error, false) }
}
