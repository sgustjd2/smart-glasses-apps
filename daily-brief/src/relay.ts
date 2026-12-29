// 내 컴퓨터의 서버에서 다섯 가지를 따로 받는다. 하나가 늦거나 안 돼도 나머지는 나온다.
import type { Agenda, CalendarEvent } from '../../next-event/src/events.ts'
import type { Headline, News } from '../../news-headlines/src/news.ts'
import type { Job } from '../../ai-board/src/jobs.ts'
import type { Forecast } from '../../rain-alert/src/forecast.ts'
import type { Task } from '../../reminders/src/tasks.ts'
import type { Part } from './brief.ts'

/** 이 까닭이면 쓰지 않는 것이라 줄을 뺀다 */
const OFF = new Set(['platform', 'missing'])

/** 실패하면 이전 값을 남긴다 */
async function get<B, T>(path: string, timeout: number, before: Part<T>, pick: (body: B) => Part<T>): Promise<Part<T>> {
  let error = 'offline'
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(timeout), cache: 'no-store' })
    const body = await response.json()
    if (response.ok) return pick(body as B)
    error = String(body.error ?? 'upstream')
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  return OFF.has(error) ? { off: true } : { ...before, error }
}

export const getEvents = (before: Part<CalendarEvent[]>, fresh: boolean) => get<Agenda, CalendarEvent[]>(`/api/events${fresh ? '?fresh' : ''}`, 20_000, before, (a) => {
  if (!a.connected) return { off: true }
  // 캘린더를 한 번도 읽지 못했으면 빈 목록을 일정 없음으로 보이지 않게 한다.
  if (a.error) return a.at ? { value: a.events, at: a.at, error: a.error } : { error: a.error }
  return { value: a.events, at: a.at }
})
export const getTasks = (before: Part<Task[]>) => get<{ tasks: Task[] }, Task[]>('/api/tasks', 40_000, before, (b) => ({ value: b.tasks, at: Date.now() }))
export const getJobs = (before: Part<Job[]>) => get<{ jobs: Job[] }, Job[]>('/api/jobs', 20_000, before, (b) => ({ value: b.jobs, at: Date.now() }))
/** 예보에는 1km쯤의 위치면 충분하다 */
export const getWeather = (before: Part<Forecast>, lat: number, lon: number) => get<{ forecast: Forecast; age: number }, Forecast>(`/relay/forecast?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, 12_000, before, (b) => ({ value: b.forecast, at: Date.now() - b.age }))
export const getNews = (before: Part<Headline[]>) => get<News, Headline[]>('/api/news', 20_000, before, (n) => (n.old || !n.items.length ? { error: 'upstream' } : { value: n.items, at: n.at }))
