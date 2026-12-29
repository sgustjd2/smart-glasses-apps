// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { LEAD_MS } from './device.ts'
import { dayText, type Plan } from './plan.ts'
import type { Look } from './flow.ts'
import type { Layout, Pic } from './scene.ts'
import { oneLine, pagesOf } from './text.ts'
import { clockText, spanText } from './time.ts'
import { focusOf, timesOf } from './trip.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

/** 남은 시간. 분 단위로만 바꾼다 */
export function leftText(ms: number): string {
  const min = Math.ceil(ms / 60_000)
  if (min < 60) return `${min}분`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h}시간${min % 60 ? ` ${min % 60}분` : ''}` : `${Math.floor(h / 24)}일`
}

/** 한 일정을 세 줄씩 나눈 장. 첫 장의 첫 줄은 시각과 할 일이다 */
export function itemPages(plan: Plan, i: number): string[] {
  const item = plan.items[i]
  return item ? pagesOf([`${item.span ? spanText(item.span) + ' ' : ''}${item.title}`, ...item.details].join('\n')) : []
}

/** 평소 화면에는 일정 두 줄과 다음 일정을 띄운다. 그보다 길면 눌러서 본다 */
const SHORT_LINES = 2
export const hasMore = (plan: Plan, i: number) => itemPages(plan, i).join('\n').split('\n').length > SHORT_LINES

function dayLabel(plan: Plan, i: number): string {
  const day = plan.days[plan.items[i].day]
  return [plan.days.length > 1 || !day.date ? `${day.number}일차` : '', day.date ? dayText(day.date) : ''].filter(Boolean).join(' ')
}

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** 시간선 카드: 점과 큰 시작 시각, 오른쪽에 남은 시간, 아래에 일정 상자와 다음 일정 */
function sceneOf(plan: Plan, index: number, title: string, bright: boolean, when: string, lines: string[], after: string): Layout {
  const item = plan.items[index]
  const day = plan.days[item.day]
  const start: Pic['ops'] = item.span
    ? [['run', 48, 68, [[clockText(item.span.start), 60], [item.span.end === null ? '' : ` ~${clockText(item.span.end)}`, 26, '#999']], 236]]
    : [['text', day.date ? dayText(day.date) : `${day.number}일차`, 48, 64, 48, '#fff', 'left', 236]]
  // 시각은 위에 크게 있으므로 첫 줄에서 뺀다.
  const first = item.span && lines[0].startsWith(`${spanText(item.span)} `) ? lines[0].slice(spanText(item.span).length + 1) : lines[0]
  return {
    key: `item-${index}`,
    boxes: [
      { x: 8, y: 140, w: 560, h: 72, text: [first, ...lines.slice(1)].join('\n'), border: 1 },
      { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 8, y: 232, w: 560, h: 35, text: fitIn(`○ ${after}`, 548), color: 2 },
    ],
    pics: [
      { x: 8, y: 44, w: 288, h: 92, ops: [['circle', 20, 46, 11], ['line', 20, 64, 20, 90, 3, '#666'], ...start] },
      { x: 296, y: 44, w: 280, h: 92, ops: when ? [['text', when, 272, 64, 40, '#fff', 'right', 268]] : [] },
    ],
  }
}

export function glassesView(plan: Plan | null, look: Look, now: number): GlassesView {
  if (!plan?.items.length) return { status: '여행 일정', hint: ' ', hintBright: false, body: '폰에서 일정을\n붙여넣으세요' }
  const focus = focusOf(plan, now)
  const index = Math.min(look.index ?? focus.index, plan.items.length - 1)
  const pages = itemPages(plan, index)
  const times = timesOf(plan, index)
  const page = Math.min(look.page ?? 0, pages.length - 1)

  const status = [dayLabel(plan, index)]
  const soon = times !== null && times.start > now
  /** 그림에 크게 적을 때. 제목에도 같은 말이 있다 */
  let when = ''
  if (soon) status.push((when = `${leftText(times.start - now)} 뒤`))
  else if (focus.when === 'after') status.push((when = '끝난 여행'))
  else if (index === focus.index && focus.when === 'during' && times && now < (times.end ?? Infinity)) status.push((when = '지금'))
  if (pages.length > 1 && look.page !== null) status.push(`${page + 1}/${pages.length}`)

  const view = (body: string, focus?: number): GlassesView =>
    ({ status: oneLine(status.join(' · ')), hint: ' ', hintBright: soon && times.start - now <= LEAD_MS, body, focus })
  if (look.page !== null) return view(pages[page])

  const lines = pages[0].split('\n').slice(0, SHORT_LINES)
  if (hasMore(plan, index)) lines.push(oneLine(`${lines.pop()} …`))
  const after = plan.items[index + 1]
  if (after) {
    const other = after.day !== plan.items[index].day ? `${plan.days[after.day].number}일차 ` : ''
    lines.push(oneLine(`다음: ${other}${after.span ? clockText(after.span.start) + ' ' : ''}${after.title}`))
  } else lines.push('마지막 일정')
  const last = lines.pop()!
  const result = view([...lines, last].join('\n'), 0)
  return { ...result, layout: sceneOf(plan, index, oneLine(status.filter((part) => part !== when).join(' · ')), result.hintBright, when, lines, last) }
}
