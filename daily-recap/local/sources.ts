// 오늘 남은 기록을 이 컴퓨터에서 읽는다. 어느 것도 바꾸지 않는다.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { eventsIn } from '../../next-event/local/calendar.ts'
import { download } from '../../next-event/local/source.ts'
import { Failure, osascript, readTasks, type Run } from '../../reminders/local/mac.ts'
import type { Meet, Part, Recap } from '../src/recap.ts'

/** 캘린더를 다시 내려받기까지의 시간 */
const KEEP_MS = 5 * 60_000

const startOf = (t: number) => new Date(t).setHours(0, 0, 0, 0)
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

/** '다음 일정'은 끝난 일정을 버리므로, 저장된 주소를 읽어 오늘 0시부터 지금까지를 다시 뽑는다 */
export function calendarSource(file: string, fixed = '', read = download) {
  let kept: { url: string; at: number; ics: string } | undefined
  return async (now: number): Promise<Recap['events']> => {
    try {
      const url = (fixed || await readFile(file, 'utf8').catch((e) => { if (missing(e)) return ''; throw e })).trim().replace(/^webcals?:/i, 'https:')
      if (!url) return { off: true }
      if (kept?.url !== url || now - kept.at >= KEEP_MS) kept = { url, at: now, ics: await read(url) }
      const value = eventsIn(kept.ics, startOf(now), now + 1).map(({ title, start, allDay }) => ({ title, start, allDay }))
      return { value }
    } catch {
      // 주소가 섞일 수 있으므로 원래 오류는 남기지 않는다.
      return { error: 'upstream' }
    }
  }
}

export const DONE = `function run(argv) {
  const app = Application('Reminders')
  const since = new Date(Number(argv[0]))
  const out = []
  app.lists.name().forEach((_, i) => {
    out.push(...app.lists[i].reminders.whose({ completionDate: { _greaterThan: since } }).name())
  })
  return JSON.stringify(out)
}`

export function taskSource(run: Run = osascript) {
  return async (now: number): Promise<{ done: Part<string[]>; left: Part<string[]> }> => {
    try {
      const open = await readTasks(run)
      const done = JSON.parse(await run(DONE, [String(startOf(now))])) as string[]
      // 내일 이후의 것만 뺀다. 기한 없는 것은 남은 일이다.
      const left = open.filter((t) => t.due === null || t.due < startOf(now) + 86_400_000).map((t) => t.title)
      return { done: { value: done }, left: { value: left } }
    } catch (error) {
      const code = error instanceof Failure ? error.code : 'upstream'
      const part = code === 'platform' ? { off: true } : { error: code }
      return { done: part, left: part }
    }
  }
}

/** 회의 폴더 이름은 녹음을 시작한 때(YYYYMMDD-HHMMSS)다. 저장소를 열면 정리를 다시 시작하므로 파일만 읽는다 */
export async function readMeetings(root: string, now: number): Promise<Recap['meetings']> {
  const d = new Date(now)
  const today = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  try {
    const ids = (await readdir(root)).filter((x) => x.startsWith(`${today}-`)).sort()
    const value: Meet[] = []
    for (const id of ids) {
      const m = await readFile(join(root, id, 'meeting.json'), 'utf8').then(JSON.parse).catch(() => null)
      if (!m) continue
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(id.slice(9, 11)), Number(id.slice(11, 13))).getTime()
      value.push({ title: String(m.title ?? ''), at, summary: String(m.summary ?? ''), busy: m.stage !== 'done' && m.stage !== 'failed' })
    }
    return { value }
  } catch (error) {
    return missing(error) ? { off: true } : { error: 'upstream' }
  }
}

export async function readSpent(file: string, now: number): Promise<Recap['spent']> {
  try {
    const rows = JSON.parse(await readFile(file, 'utf8')) as { total: number; shop: string; at: number }[]
    return { value: rows.filter((p) => p.at >= startOf(now)).sort((a, b) => a.at - b.at).map(({ total, shop, at }) => ({ total, shop, at })) }
  } catch (error) {
    return missing(error) ? { off: true } : { error: 'upstream' }
  }
}
