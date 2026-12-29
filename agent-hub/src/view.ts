// 안경에 띄울 글을 만든다.
import { oneLine, pagesOf } from './text.ts'
import type { Board, Job } from './types.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; card?: Card }
/** 작업을 볼 때의 머리와 발. badge 누가 맡았는지, title 질문, bar 장 위치(한 장이면 비움) */
export type Card = { badge: string; title: string; bar: string }
/** id 보고 있는 작업. 비면 가장 새 것을 따라간다 */
export type Place = { id: string; page: number }
export const LATEST: Place = { id: '', page: 0 }

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 16); return '━'.repeat(n) + '─'.repeat(16 - n) }

export const jobAt = (board: Board | null, place: Place): Job | undefined => board?.jobs.find((j) => j.id === place.id) ?? board?.jobs[0]
const bodyOf = (job: Job) => pagesOf(job.state === 'running' ? `${job.question}\n답을 기다리는 중입니다` : job.answer)

/** 밀면 장을 넘기고, 누르면 하나 앞의 답으로 간다. 끝에서 누르면 가장 새 답으로 돌아온다 */
export function move(board: Board | null, place: Place, action: 'tap' | 'next' | 'prev'): Place {
  const job = jobAt(board, place)
  if (!board || !job) return LATEST
  if (action === 'tap') {
    const older = board.jobs[board.jobs.indexOf(job) + 1]
    return older ? { id: older.id, page: 0 } : LATEST
  }
  const last = bodyOf(job).length - 1
  return { id: job.id, page: Math.max(0, Math.min(last, Math.min(place.page, last) + (action === 'next' ? 1 : -1))) }
}

/** 새 작업이 생기면 그것을 보여 준다. 긴 답의 뒷장을 읽는 중이면 그대로 둔다 */
export const follow = (old: Board | null, next: Board, place: Place): Place =>
  old && old.jobs[0]?.id !== next.jobs[0]?.id && !place.page ? LATEST : place

export function glassesView(board: Board | null, place: Place, offline: boolean): GlassesView {
  const plain = (body: string): GlassesView => ({ status: '에이전트 허브', body, hint: ' ', hintBright: false, paragraph: true })
  if (!board) return plain(offline ? '내 컴퓨터에\n연결되지 않습니다' : '불러오는 중입니다')
  const job = jobAt(board, place)
  if (!job) return plain('아직 맡긴 일이 없습니다\n"헤이 이븐"으로 묻거나 폰에서 적으세요')
  const pages = bodyOf(job)
  const page = Math.min(place.page, pages.length - 1)
  const position = pages.length > 1 ? `${page + 1}/${pages.length}` : ''
  const title = [position, job.from, job.state !== 'running' ? job.question : ''].filter(Boolean).join(' · ')
  return {
    status: oneLine(title),
    body: pages[page],
    hint: offline ? [position, '내 컴퓨터에 연결되지 않습니다'].filter(Boolean).join(' · ') : ' ',
    hintBright: offline,
    paragraph: true,
    card: {
      badge: oneLine(job.state === 'running' ? `${job.from} · 기다림` : job.from),
      title: job.state === 'running' ? ' ' : oneLine(job.question),
      bar: position ? `${barOf(page + 1, pages.length)}  ${position}` : ' ',
    },
  }
}
