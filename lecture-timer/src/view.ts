// 안경에 띄울 글을 만든다. 초 단위로 바뀌지 않게 모든 시간은 분으로 쓴다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Big } from './big.ts'
import { LINE_WIDTH } from './device.ts'
import type { Layout, Pic } from './scene.ts'
import { type AppState, currentIndex, deltaMs, elapsedMs, remainingMs } from './timer.ts'

const MINUTE = 60_000

/** title 구간, main 남은 시간, sub 빠름과 늦음. big은 main 대신 크게 보여 줄 남은 시간 */
export type GlassesView = { title: string; main: string; sub: string; subBright: boolean; big?: Big; layout?: Layout }

export function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h}시간`, (m || !h) && `${m}분`].filter(Boolean).join(' ')
}

export function totalText(ms: number): string {
  if (ms > 0) return `${minutesText(Math.ceil(ms / MINUTE))} 남음`
  const over = Math.floor(-ms / MINUTE)
  return over ? `${minutesText(over)} 초과` : '시간 종료'
}

export function paceText(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / MINUTE)
  return minutes ? `${minutesText(minutes)} ${ms > 0 ? '늦음' : '빠름'}` : '제시간'
}

function fit(text: string, width: number): string {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(chars.join('') + '…') > width) chars.pop()
  return chars.join('') + '…'
}

/** 남은 시간을 분 단위로 크게. 남음·초과는 위에 작게 */
function timePic(total: string): Pic {
  const [, value = total, label = ''] = total.match(/^(.*) (남음|초과)$/) ?? []
  const run: [string, number][] = (value.match(/\d+|\D+/g) ?? []).map((part) => [part, /\d/.test(part) ? 92 : /\d/.test(value) ? 32 : 52])
  return { x: 8, y: 44, w: 288, h: 124, ops: [['text', label === '초과' ? '초과' : label ? '남은 시간' : '', 6, 28, 24, '#999'], ['run', 6, 108, run, 280]] }
}

/** 이번 구간의 예정 시간 가운데 지난 만큼. 넘으면 가득 찬다 */
function barText(s: AppState, now: number): string {
  const i = currentIndex(s)
  const part = Math.min(1, Math.max(0, (elapsedMs(s, now) - s.entries[i]) / (s.sections[i].minutes * MINUTE)))
  const head = '이번 구간  '
  const cells = Math.floor((LINE_WIDTH - getTextWidth(head)) / Math.max(getTextWidth('━'), getTextWidth('─')))
  const done = Math.round(cells * part)
  return `${head}${'━'.repeat(done)}${'─'.repeat(cells - done)}`
}

/** 구간 점(●지남과 지금, ○남음)과 다음 구간 이름 */
function stepText(s: AppState): string {
  const i = currentIndex(s)
  const n = s.sections.length
  const dots = n <= 14 ? `${'●'.repeat(i + 1)}${'○'.repeat(n - i - 1)}` : `${i + 1}/${n}`
  const next = s.sections[i + 1]
  return fit(`${dots}  ${next ? `다음 ${next.name.replace(/\s+/g, ' ').trim() || `구간 ${i + 2}`}` : '마지막 구간'}`, LINE_WIDTH)
}

/** 왼쪽에 큰 남은 시간, 오른쪽에 빠름·늦음 배지, 아래에 구간 진행 */
function sceneOf(s: AppState, now: number, title: string, total: string, pace: string, paused: boolean): Layout {
  const late = pace.endsWith('늦음')
  return {
    key: 'lecture',
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: title, color: 2 },
      { x: 320, y: 68, w: 248, h: 72, text: `${pace}\n${paused ? '일시정지' : '진행 중'}`, color: pace === '제시간' ? 2 : 4, border: late ? 3 : 1 },
      { x: 8, y: 188, w: 560, h: 35, text: barText(s, now) },
      { x: 8, y: 236, w: 560, h: 35, text: stepText(s), color: 2 },
    ],
    pics: [timePic(total)],
  }
}

export function glassesView(s: AppState, now: number): GlassesView {
  if (s.sections.length === 0) {
    return { title: '강의 타이머', main: '강의 구간이 없습니다', sub: '폰에서 구간을 추가하세요', subBright: false }
  }
  const i = currentIndex(s)
  const name = s.sections[i].name.replace(/\s+/g, ' ').trim() || `구간 ${i + 1}`
  const head = `${i + 1}/${s.sections.length} `
  const title = head + fit(name, LINE_WIDTH - getTextWidth(head))
  if (s.status === 'idle') {
    return { title, main: '누르면 시작', sub: `모두 ${minutesText(remainingMs(s, now) / MINUTE)}`, subBright: false }
  }
  const pace = paceText(deltaMs(s, now))
  const paused = s.status === 'paused'
  const total = totalText(remainingMs(s, now))
  return {
    title,
    main: paused ? `일시정지 · ${total}` : total,
    sub: pace,
    subBright: pace !== '제시간',
    big: { value: total, notes: paused ? ['일시정지'] : [] },
    layout: sceneOf(s, now, title, total, pace, paused),
  }
}
