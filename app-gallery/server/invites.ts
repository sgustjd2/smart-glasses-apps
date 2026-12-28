// 비공개 베타 초대 요청. 초대는 관리자가 Even Hub에서 직접 보낸다.
import { APPS } from '../src/apps.ts'
import type { InviteRequest, InviteStatus } from '../src/state.ts'
import { appName, record } from './admin.ts'
import { done, fail, json, now, type User } from './common.ts'
import { readBody } from './gallery.ts'

/** 관리자가 초대할 수 있는 것은 처음부터 있던 앱뿐이다. */
const invitable = (id: string) => APPS.some((app) => app.id === id && app.installs.some((install) => install.kind === 'beta'))
/** 정지된 회원의 요청은 목록과 할 일에서 뺀다. */
const WAITING = "status = 'waiting' AND invites.user_id NOT IN (SELECT user_id FROM bans)"
const EMAIL = /^[^\s,;<>"]+@[^\s,;<>"@]+\.[^\s,;<>"@]+$/

export const mine = (db: D1Database, userId: number) => db.prepare('SELECT app_id, status FROM invites WHERE user_id = ?').bind(userId)
export const waiting = (db: D1Database) => db.prepare(`SELECT COUNT(*) AS n FROM invites WHERE ${WAITING}`)
export const byApp = (rows: Record<string, unknown>[]) => Object.fromEntries(rows.map((row) => [row.app_id as string, row.status as InviteStatus]))

/** 다시 요청하면 새 번호를 받는다. 관리자의 옛 화면에서 새 주소가 지워지지 않는다. */
export async function request(db: D1Database, user: User, request: Request, id: string) {
  if (!invitable(id)) return fail(404, '초대를 요청할 수 없는 앱입니다')
  const { email } = await readBody(request)
  const address = typeof email === 'string' ? email.trim() : ''
  if (address.length > 254 || !EMAIL.test(address)) return fail(400, '이메일 주소를 확인해 주세요')
  await db.prepare('INSERT OR REPLACE INTO invites (app_id, user_id, email, at) VALUES (?, ?, ?, ?)').bind(id, user.id, address, now()).run()
  return done()
}

export async function cancel(db: D1Database, user: User, id: string) {
  const { meta } = await db.prepare('DELETE FROM invites WHERE app_id = ? AND user_id = ?').bind(id, user.id).run()
  return meta.changes ? done() : fail(404, '없는 요청입니다')
}

export async function list(db: D1Database) {
  const { results } = await db
    .prepare(`SELECT invites.id, app_id, users.login, email, at FROM invites JOIN users ON users.id = invites.user_id WHERE ${WAITING} ORDER BY app_id, at, invites.id LIMIT 200`)
    .all<{ id: number; app_id: string; login: string; email: string; at: number }>()
  return json(results.map(({ app_id, ...row }): InviteRequest => ({ ...row, app: app_id, name: APPS.find((app) => app.id === app_id)?.name ?? app_id })))
}

/** 보냈거나 돌려보내면 이메일을 비운다. 기록에도 남기지 않는다. */
export async function close(db: D1Database, request: Request, id: number) {
  const { sent } = await readBody(request)
  if (typeof sent !== 'boolean') return fail(400, '보낸 내용을 읽을 수 없습니다')
  const row = await db.prepare("SELECT app_id, login FROM invites JOIN users ON users.id = invites.user_id WHERE invites.id = ? AND status = 'waiting'").bind(id).first<{ app_id: string; login: string }>()
  if (!row) return fail(404, '이미 처리했거나 바뀐 요청입니다. 새로 고쳐 주세요')
  await db.batch([
    db.prepare("UPDATE invites SET status = ?, email = '' WHERE id = ?").bind(sent ? 'sent' : 'returned', id),
    record(db, sent ? '초대 보냄' : '초대 주소 확인 요청', `${await appName(db, row.app_id)} (${row.login})`),
  ])
  return done()
}
