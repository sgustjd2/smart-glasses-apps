// 안경에 띄울 글을 만든다.
import { LEAD_MS } from './device.ts'
import { dayText, type Plan } from './plan.ts'
import type { Look } from './flow.ts'
import { oneLine, pagesOf } from './text.ts'
import { clockText, spanText } from './time.ts'
import { focusOf, timesOf } from './trip.ts'

/** 위에서부터 상태, 본문, 안내. 본문은 항상 밝다 */
export type GlassesView = { status: string; statusBright: boolean; body: string; next: string }

/** 남은 시간. 분 단위로만 바꾼다 */
export function leftText(ms: number): string {
  const min = Math.ceil(ms / 60_000)
  if (min < 60) return `${min}분`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h}시간${min % 60 ? ` ${min % 60}분` : ''}` : `${Math.floor(h / 24)}일`
}

/** 한 일정을 네 줄씩 나눈 장. 첫 장의 첫 줄은 시각과 할 일이다 */
export function itemPages(plan: Plan, i: number): string[] {
  const item = plan.items[i]
  return item ? pagesOf([`${item.span ? spanText(item.span) + ' ' : ''}${item.title}`, ...item.details].join('\n')) : []
}

function dayLabel(plan: Plan, i: number): string {
  const day = plan.days[plan.items[i].day]
  return [plan.days.length > 1 || !day.date ? `${day.number}일차` : '', day.date ? dayText(day.date) : ''].filter(Boolean).join(' ')
}

export function glassesView(plan: Plan | null, look: Look, now: number): GlassesView {
  if (!plan?.items.length) return { status: '여행 일정', statusBright: false, body: '폰에서 일정을\n붙여넣으세요', next: ' ' }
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
  if (pages.length > 1 && look.page !== null) status.push(`${page + 1}/${pages.length}장`)

  let next: string
  if (look.page !== null) next = page < pages.length - 1 ? '아래로 밀면 이어집니다' : '누르면 닫힙니다'
  else {
    const hint = pages.length > 1 ? '누르면 자세히 · ' : ''
    const after = plan.items[index + 1]
    if (!after) next = `${hint}마지막 일정`
    else {
      const other = after.day !== plan.items[index].day ? `${plan.days[after.day].number}일차 ` : ''
      next = `${hint}다음: ${other}${after.span ? clockText(after.span.start) + ' ' : ''}${after.title}`
    }
  }
  return { status: oneLine(status.join(' · ')), statusBright: soon && times.start - now <= LEAD_MS, body: pages[page], next: oneLine(next) }
}
