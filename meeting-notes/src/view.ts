// 안경에 띄울 글을 만든다.
import { BODY_LINES } from './device.ts'
import { type Meeting, type Run, usedMs } from './meeting.ts'
import { oneLine, rowsOf } from './text.ts'

/** 위에서부터 녹음 상태, 안건이나 요약, 안내. hintBright면 안내도 밝게 한다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean }

const minutes = (ms: number) => `${Math.floor(ms / 60_000)}분`

export function runView(r: Run, working: boolean, now: number): GlassesView {
  const status = `${working ? '녹음 중' : '녹음 안 됨'} · ${minutes(now - r.startedAt)}째`
  const warn = !working && now - r.startedAt > 10_000
  if (r.ended) return { status: '회의 정리', body: '녹음을 보내는 중입니다\n폰과 컴퓨터를 켜 두세요', hint: ' ', hintBright: false }
  if (r.at >= r.items.length) return { status, body: '회의를 끝낼까요?\n누르면 끝내고 요약', hint: '위로 밀면 돌아가기', hintBright: false }
  const item = r.items[r.at]
  const used = usedMs(r, now)
  const over = item.ms !== null && used >= item.ms
  const left = item.ms === null ? '' : over ? `시간이 ${minutes(used - item.ms)} 지났습니다` : `${Math.ceil((item.ms - used) / 60_000)}분 남음`
  const next = r.items[r.at + 1]
  const text = rowsOf(item.text).slice(0, BODY_LINES - 1)
  return {
    status: oneLine(r.items.length > 1 ? `${r.at + 1}/${r.items.length} · ${status}` : status),
    body: [...text, left].filter(Boolean).join('\n') || '회의',
    hint: warn ? '폰을 켜고 서버를 확인하세요' : over ? '밀어서 다음으로 넘어가세요' : oneLine(next ? `다음: ${next.text}` : '누르면 중요 표시 · 밀면 끝내기'),
    hintBright: warn || over,
  }
}

/** 요약을 안경에서 넘겨 볼 쪽으로 나눈다 */
export function pagesOf(m: Meeting | undefined): string[] {
  if (m?.stage !== 'done') return []
  const rows = m.summary.split('\n').flatMap(rowsOf)
  return Array.from({ length: Math.ceil(rows.length / BODY_LINES) }, (_, i) => rows.slice(i * BODY_LINES, (i + 1) * BODY_LINES).join('\n'))
}
const STAGES: Record<Meeting['stage'], string> = { recording: '', waiting: '지난 회의를 정리할 차례를 기다립니다', transcribing: '지난 회의를 받아 적는 중입니다', summarizing: '지난 회의를 요약하는 중입니다', done: '', failed: '지난 회의를 정리하지 못했습니다' }

/** page 0은 시작 화면, 그다음부터 지난 회의 요약 */
export function homeView(server: boolean, last: Meeting | undefined, page: number): GlassesView {
  const pages = pagesOf(last)
  if (page > 0 && pages[page - 1]) return { status: oneLine(`${page}/${pages.length} · ${last!.title}`), body: pages[page - 1], hint: '누르면 처음으로', hintBright: false }
  return {
    status: '회의 정리',
    body: server ? '누르면 회의 시작\n녹음하고, 끝나면 요약합니다' : '누르면 회의 시작\n서버가 꺼져 있어 녹음은 안 됩니다',
    hint: oneLine((last && STAGES[last.stage]) || (pages.length ? `밀면 요약 보기: ${last!.title}` : ' ')),
    hintBright: last?.stage === 'failed',
  }
}
export const stageText = (m: Meeting) => (m.stage === 'recording' ? '녹음 중이거나 끝내지 않은 회의입니다' : STAGES[m.stage].replace('지난 회의를 ', ''))
