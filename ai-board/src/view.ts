// 안경에 띄울 글과, 조작에 따른 상태 바뀜.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES } from './device.ts'
import { ago, type Job, LABEL } from './jobs.ts'
import type { Layout, Pic } from './scene.ts'
import { oneLine } from './text.ts'

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

/** id가 없으면 맨 위를 따라간다 */
export type Board = { jobs: Job[] | null; id: string | null; detail: boolean; error: string; at: number }
export const initial: Board = { jobs: null, id: null, detail: false, error: '', at: 0 }

/** 이보다 오래 새로 받지 못하면 지금 상태로 보이지 않게 한다 */
const STALE_MS = 30_000
export const isStale = (b: Board, now: number) => !!b.jobs && now - b.at > STALE_MS

export const indexOf = (b: Board) => Math.max(0, b.jobs?.findIndex((j) => j.id === b.id) ?? 0)

export function loaded(b: Board, jobs: Job[], now: number): Board {
  const next = { ...b, jobs, error: '', at: now }
  const before = new Map(b.jobs?.map((j) => [j.id, j.state]))
  // 새로 답을 기다리는 것이 생기면 맨 위로 돌아가 보여 준다.
  if (b.jobs && jobs.some((j) => j.state === 'waiting' && before.get(j.id) !== 'waiting')) return { ...next, id: null, detail: false }
  // 방금 멈춘 것은 순서상 아래로 가므로 골라서 보여 준다. 자세히 보는 중에는 옮기지 않는다.
  const stopped = b.detail ? undefined : jobs.find((j) => j.state === 'idle' && before.get(j.id) === 'busy')
  if (stopped) return { ...next, id: stopped.id }
  if (!jobs.some((j) => j.id === b.id)) return { ...next, id: null, detail: false }
  return next
}

export function move(b: Board, step: number): Board {
  if (b.detail) return { ...b, detail: false }
  if (!b.jobs?.length) return b
  return { ...b, id: b.jobs[(indexOf(b) + step + b.jobs.length) % b.jobs.length].id }
}

export const press = (b: Board): Board => (b.jobs?.length ? { ...b, id: b.jobs[indexOf(b)].id, detail: !b.detail } : b)

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

const stateColor = (j: Job) => (j.state === 'idle' ? '#999' : '#fff')
const statePic = (j: Job, now: number, x: number, w: number): Pic => ({
  x, y: 48, w, h: 92,
  ops: [
    ['text', LABEL[j.state], 8, 50, 46, stateColor(j), 'left', w - 16],
    ['text', ago(j.since, now) || ' ', 8, 84, 24, '#999', 'left', w - 16],
  ],
})

/** 한 번에 보여 주는 목록 */
const LIST = 4
/** 왼쪽에 작업 목록, 오른쪽에 고른 작업의 상태와 이름 */
function listScene(title: string, bright: boolean, jobs: Job[], i: number, now: number): Layout {
  const job = jobs[i]
  const first = Math.min(Math.max(0, i - 1), Math.max(0, jobs.length - LIST))
  const rows = jobs.slice(first, first + LIST).map((j, n) => {
    const line = fitIn(`> ${LABEL[j.state]} · ${j.name}`, 262)
    return first + n === i ? line : INDENT + line.slice(2)
  })
  return {
    key: `list|${job.id}|${job.state}`,
    boxes: [
      { x: 4, y: 44, w: 280, h: 240, text: rows.join('\n\n'), border: 1 },
      { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 290, y: 148, w: 282, h: 72, text: `${fitIn(job.name, 264)}\n${fitIn((job.folder !== job.name && job.folder) || ' ', 264)}`, border: 1 },
      { x: 290, y: 232, w: 282, h: 35, text: job.state === 'waiting' && job.reason ? fitIn(job.reason, 270) : ' ' },
    ],
    pics: [statePic(job, now, 290, 282)],
  }
}

/** 자세히: 넓은 상자에 이름, 폴더, 까닭을 더 길게 보여 준다 */
function detailScene(title: string, bright: boolean, job: Job, now: number): Layout {
  return {
    key: `detail|${job.id}|${job.state}`,
    boxes: [
      { x: 8, y: 148, w: 560, h: 72, text: `${fitIn(job.name, 540)}\n${fitIn((job.folder !== job.name && job.folder) || ' ', 540)}`, border: 1 },
      { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 8, y: 232, w: 560, h: 35, text: job.state === 'waiting' && job.reason ? fitIn(job.reason, 548) : ' ' },
    ],
    pics: [statePic(job, now, 8, 288)],
  }
}

export function glassesView(b: Board, now: number): GlassesView {
  const view = (status: string, body: string[], hint: string, hintBright = false, focus = 0): GlassesView =>
    ({ status: oneLine(status), body: body.join('\n'), hint: oneLine(hint) || ' ', hintBright, focus })
  if (!b.jobs) return view('AI 작업', [b.error || '상태를 받는 중입니다'], b.error ? '누르면 다시 받기' : ' ')
  if (!b.jobs.length) return view('AI 작업', ['켜 둔 작업이 없습니다'], b.error || ' ', !!b.error)
  const i = indexOf(b)
  const job = b.jobs[i]
  const waiting = b.jobs.filter((j) => j.state === 'waiting').length
  const stale = isStale(b, now)
  const reason = b.error || (stale ? '예전 상태 · 누르면 새로' : '')
  // 화면이 멈추면 '예전 상태'를 스스로 띄울 수 없어, 받은 시각을 늘 적는다.
  const d = new Date(b.at)
  const at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  // 알림이 제목 자리를 차지해도 받은 시각은 남긴다.
  const warning = reason && `${at} · ${reason}`
  const title = `AI 작업 ${i + 1}/${b.jobs.length}${waiting ? ` · 답 필요 ${waiting}` : ''} · ${at} 기준`
  if (b.detail) {
    const state = [job.state === 'waiting' ? job.reason : LABEL[job.state], ago(job.since, now)].filter(Boolean).join(' · ')
    return { ...view(title, [job.name, job.folder, state].map(oneLine), warning || ' ', !!warning), layout: detailScene(oneLine(warning || title), !!warning, job, now) }
  }
  const first = Math.min(Math.max(0, i - 1), Math.max(0, b.jobs.length - BODY_LINES))
  const lines = b.jobs.slice(first, first + BODY_LINES).map((j) => {
    // 다듬으면 앞 빈칸이 없어지므로 표시를 붙여 자른 뒤 빈칸으로 바꾼다.
    const line = oneLine(`> ${LABEL[j.state]} · ${j.name}`)
    return j.id === job.id ? line : INDENT + line.slice(2)
  })
  return { ...view(title, lines, warning || ' ', !!warning, i - first), layout: listScene(oneLine(warning || title), !!warning, b.jobs, i, now) }
}
