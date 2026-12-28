// 서버와 앱이 함께 쓰는 모양과 순서
export type Task = { id: string; title: string; list: string; due: number | null }

/** 기한이 빠른 것부터. 기한 없는 것은 받은 순서대로 뒤에 둔다 */
export const sortTasks = (tasks: Task[]) => [...tasks].sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || 0)

const DAY = 24 * 60 * 60_000
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)

/** '지남', '오늘 15:00', '내일', '1/3'. 0시 정각은 날짜만 정한 것으로 본다 */
export function dueText(due: number | null, now: number): string {
  if (due === null) return ''
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY)
  const date = new Date(due)
  const time = date.getHours() || date.getMinutes() ? ` ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}` : ''
  if (days < 0 || (time && due < now)) return '지남'
  return `${days === 0 ? '오늘' : days === 1 ? '내일' : `${date.getMonth() + 1}/${date.getDate()}`}${time}`
}
