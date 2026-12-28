// 안경에 띄울 글을 만든다.
import { LEAD_MS } from './device.ts'
import { dayText, type Plan } from './plan.ts'
import type { Look } from './flow.ts'
import { oneLine, pagesOf } from './text.ts'
import { clockText, spanText } from './time.ts'
import { focusOf, timesOf } from './trip.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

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

export function glassesView(plan: Plan | null, look: Look, now: number): GlassesView {
  if (!plan?.items.length) return { status: '여행 일정', hint: ' ', hintBright: false, body: '폰에서 일정을\n붙여넣으세요' }
  const focus = focusOf(plan, now)
  const index = Math.min(look.index ?? focus.index, plan.items.length - 1)
  const pages = itemPages(plan, index)
  const times = timesOf(plan, index)
  const page = Math.min(look.page ?? 0, pages.length - 1)

  const status = [dayLabel(plan, index)]
  const soon = times !== null && times.start > now
  if (soon) status.push(`${leftText(times.start - now)} 뒤`)
  else if (focus.when === 'after') status.push('끝난 여행')
  else if (index === focus.index && focus.when === 'during' && times && now < (times.end ?? Infinity)) status.push('지금')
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
  return view(lines.join('\n'), 0)
}
