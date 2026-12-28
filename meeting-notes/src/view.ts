// 안경에 띄울 글을 만든다.
import { BODY_LINES, SUMMARY_LINES } from './device.ts'
import { type Meeting, type Run, usedMs } from './meeting.ts'
import { oneLine, rowsOf } from './text.ts'

/** 위에서부터 제목(녹음 상태), 본문. hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

const view = (status: string, body: string[], more: { bright?: boolean; focus?: number; paragraph?: boolean } = {}): GlassesView =>
  ({ status, body: body.join('\n'), hint: ' ', hintBright: !!more.bright, focus: more.focus, paragraph: more.paragraph })

const minutes = (ms: number) => `${Math.floor(ms / 60_000)}분`

/** 긴 안건은 주어진 줄 수까지만 쓰고 마지막 줄을 …로 줄인다 */
function clip(text: string, max: number): string[] {
  const rows = rowsOf(text)
  return rows.length <= max ? rows : [...rows.slice(0, max - 1), oneLine(rows.slice(max - 1).join(' '))]
}

export function runView(r: Run, working: boolean, now: number): GlassesView {
  const status = `${working ? '녹음 중' : '녹음 안 됨'} · ${minutes(now - r.startedAt)}째`
  const warn = !working && now - r.startedAt > 10_000
  if (r.ended) return view('회의 정리', ['녹음을 보내는 중입니다', '폰과 컴퓨터를 켜 두세요'])
  // 녹음이 안 되면 제목을 밝게 하고 본문 끝에 할 일을 적는다.
  const fix = warn ? ['폰을 켜고 서버를 확인하세요'] : []
  if (r.at >= r.items.length) {
    const back = warn ? fix : ['위로 밀면 돌아가기']
    return view(status, ['회의를 끝낼까요?', '누르면 끝내고 요약', ...back], { bright: warn, focus: 0 })
  }
  const item = r.items[r.at]
  const used = usedMs(r, now)
  const over = item.ms !== null && used >= item.ms
  const left = item.ms === null ? '' : over ? `시간이 ${minutes(used - item.ms)} 지났습니다` : `${Math.ceil((item.ms - used) / 60_000)}분 남음`
  const next = r.items[r.at + 1]
  const text = clip(item.text, BODY_LINES - (left ? 1 : 0) - fix.length)
  const rows = [...(text.length ? text : ['회의']), ...(left ? [left] : [])]
  const after = warn ? fix : next && rows.length < BODY_LINES ? [oneLine(`다음: ${next.text}`)] : []
  const focus = warn ? rows.length : over ? rows.length - 1 : text.length > 1 ? undefined : 0
  return view(oneLine(r.items.length > 1 ? `${r.at + 1}/${r.items.length} · ${status}` : status), [...rows, ...after], { bright: warn, focus })
}

/** 요약을 안경에서 넘겨 볼 쪽으로 나눈다 */
export function pagesOf(m: Meeting | undefined): string[] {
  if (m?.stage !== 'done') return []
  const rows = m.summary.split('\n').flatMap(rowsOf)
  return Array.from({ length: Math.ceil(rows.length / SUMMARY_LINES) }, (_, i) => rows.slice(i * SUMMARY_LINES, (i + 1) * SUMMARY_LINES).join('\n'))
}
const STAGES: Record<Meeting['stage'], string> = { recording: '', waiting: '지난 회의를 정리할 차례를 기다립니다', transcribing: '지난 회의를 받아 적는 중입니다', summarizing: '지난 회의를 요약하는 중입니다', done: '', failed: '지난 회의를 정리하지 못했습니다' }

/** page 0은 시작 화면, 그다음부터 지난 회의 요약 */
export function homeView(server: boolean, last: Meeting | undefined, page: number): GlassesView {
  const pages = pagesOf(last)
  if (page > 0 && pages[page - 1]) return view(oneLine(`${page}/${pages.length} · ${last!.title}`), [pages[page - 1]], { paragraph: true })
  const note = oneLine((last && STAGES[last.stage]) || (pages.length ? `지난 회의: ${last!.title}` : ''))
  return view('회의 정리', ['누르면 회의 시작', server ? '녹음하고, 끝나면 요약합니다' : '서버가 꺼져 있어 녹음은 안 됩니다', ...(note ? [note] : [])],
    { focus: !server ? undefined : last?.stage === 'failed' ? 2 : 0 })
}
export const stageText = (m: Meeting) => (m.stage === 'recording' ? '녹음 중이거나 끝내지 않은 회의입니다' : STAGES[m.stage].replace('지난 회의를 ', ''))
