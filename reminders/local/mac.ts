// 맥의 미리 알림을 osascript(JXA)로 읽고 완료한다. 키나 계정은 없고, 맥이 처음에 한 번 접근을 묻는다.
import { execFile } from 'node:child_process'
import type { Task } from '../src/tasks.ts'

export type Run = (script: string, args: string[]) => Promise<string>
export type MacError = 'permission' | 'platform' | 'upstream'

export class Failure extends Error {
  code: MacError
  constructor(code: MacError) { super(code); this.code = code }
}

const LIST = `function run() {
  const app = Application('Reminders')
  const names = app.lists.name()
  const out = []
  names.forEach((list, i) => {
    // 하나씩 읽으면 매우 느려 속성마다 한 번에 읽는다.
    const open = app.lists[i].reminders.whose({ completed: false })
    const ids = open.id(), titles = open.name(), dues = open.dueDate()
    ids.forEach((id, n) => out.push({ id, title: titles[n], list, due: dues[n] ? dues[n].getTime() : null }))
  })
  return JSON.stringify(out)
}`

// id는 코드에 끼워 넣지 않고 인자로 넘긴다.
const COMPLETE = `function run(argv) {
  Application('Reminders').reminders.byId(argv[0]).completed = true
  return 'ok'
}`

/** 기본 목록에 적는다. 제목은 코드에 끼워 넣지 않고 인자로 넘긴다 */
export const ADD = `function run(argv) {
  const app = Application('Reminders')
  const item = app.Reminder({ name: argv[0] })
  app.defaultList().reminders.push(item)
  return item.id()
}`

export const osascript: Run = (script, args) => new Promise((done, fail) => {
  if (process.platform !== 'darwin') return fail(new Failure('platform'))
  execFile('osascript', ['-l', 'JavaScript', '-e', script, ...args], { timeout: 35_000, maxBuffer: 10_000_000 }, (error, stdout, stderr) => {
    // -1743은 접근을 허용하지 않은 것이다.
    if (error) return fail(new Failure(/-1743|Not authori[sz]ed|권한/.test(stderr) ? 'permission' : 'upstream'))
    done(stdout)
  })
})

export async function readTasks(run: Run = osascript): Promise<Task[]> {
  const raw = await run(LIST, [])
  let rows: unknown
  try { rows = JSON.parse(raw) } catch { throw new Failure('upstream') }
  if (!Array.isArray(rows)) throw new Failure('upstream')
  return rows.flatMap((r): Task[] => (typeof r?.id === 'string' && typeof r.title === 'string'
    ? [{ id: r.id, title: r.title, list: String(r.list ?? ''), due: typeof r.due === 'number' ? r.due : null }] : []))
}

export const completeOne = async (id: string, run: Run = osascript) => { await run(COMPLETE, [id]) }
/** 적은 것의 id를 돌려준다 */
export const addOne = async (title: string, run: Run = osascript) => (await run(ADD, [title])).trim()
