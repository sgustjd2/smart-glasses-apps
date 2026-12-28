// 회원, 신고, 관리 기록
import { APPS } from '../src/apps.ts'
import { REPORT_REASONS, type LogEntry, type Member, type Members, type Report } from '../src/state.ts'
import { done, fail, json, now, type User } from './common.ts'
import { published, readBody, VISIBLE } from './gallery.ts'

const PAGE = 30

/** 관리자가 한 일을 남긴다. 다른 문장과 한 번에 실행한다. */
export const record = (db: D1Database, action: string, target: string, reason = '') =>
  db.prepare('INSERT INTO log (at, action, target, reason) VALUES (?, ?, ?, ?)').bind(now(), action, target, reason)

type IsAdmin = (who: { id: number; githubId: number | null }) => boolean

export async function members(db: D1Database, url: URL, isAdmin: IsAdmin) {
  const query = (url.searchParams.get('q') ?? '').trim().slice(0, 40)
  const page = Math.max(0, Math.trunc(Number(url.searchParams.get('page'))) || 0)
  const { results } = await db
    .prepare(
      // 계정을 지운 정지 회원도 해제할 수 있게 함께 보여 준다.
      `SELECT * FROM (
         SELECT u.id, u.login, u.joined_at, u.seen_at, (SELECT COUNT(*) FROM published WHERE user_id = u.id) AS apps, b.reason AS banned, 0 AS left, u.github_id AS githubId, u.github_login AS github
         FROM users u LEFT JOIN bans b ON b.user_id = u.id
         UNION ALL
         SELECT user_id, login, NULL, NULL, 0, reason, 1, github_id, NULL FROM bans WHERE user_id NOT IN (SELECT id FROM users)
       ) WHERE instr(lower(login), lower(?1)) > 0 OR instr(lower(github), lower(?1)) > 0 OR ?1 = ''
       ORDER BY banned IS NULL, seen_at DESC, id LIMIT ?2 OFFSET ?3`,
    )
    .bind(query, PAGE + 1, page * PAGE)
    .all<{ id: number; login: string; joined_at: number | null; seen_at: number | null; apps: number; banned: string | null; left: number; githubId: number | null; github: string | null }>()
  const list = results.slice(0, PAGE).map((row): Member => ({
    id: row.id,
    login: row.login,
    github: row.github || null,
    joined: row.joined_at,
    seen: row.seen_at,
    apps: row.apps,
    banned: row.banned,
    left: Boolean(row.left),
    admin: isAdmin(row),
  }))
  return json({ list, more: results.length > PAGE } satisfies Members)
}

export async function setBan(db: D1Database, request: Request, id: number, isAdmin: IsAdmin) {
  const { ban, reason } = await readBody(request)
  if (typeof ban !== 'boolean') return fail(400, '보낸 내용을 읽을 수 없습니다')
  const member = await db.prepare('SELECT login, github_id AS githubId FROM users WHERE id = ?1 UNION ALL SELECT login, github_id FROM bans WHERE user_id = ?1 LIMIT 1').bind(id).first<{ login: string; githubId: number | null }>()
  if (!member) return fail(404, '없는 회원입니다')
  const { login, githubId } = member
  if (!ban) {
    await db.batch([db.prepare('DELETE FROM bans WHERE user_id = ?').bind(id), record(db, '정지 해제', login)])
    return done()
  }
  if (isAdmin({ id, githubId })) return fail(400, '관리자는 정지할 수 없습니다')
  const why = typeof reason === 'string' ? reason.trim().slice(0, 300) : ''
  if (!why) return fail(400, '정지하는 이유를 적어 주세요')
  await db.batch([
    db.prepare('INSERT INTO bans (user_id, login, reason, at, github_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET reason = excluded.reason').bind(id, login, why, now(), githubId),
    record(db, '정지', login, why),
  ])
  return done()
}

export async function report(db: D1Database, user: User, request: Request, id: string) {
  const { reason, detail } = await readBody(request)
  if (!REPORT_REASONS.includes(reason as string)) return fail(400, '신고 이유를 골라 주세요')
  if (!APPS.some((app) => app.id === id) && !(await published(db, id))) return fail(404, '없는 앱입니다')
  const { meta } = await db
    .prepare(
      // 처리가 끝난 신고는 다시 할 수 있다.
      `INSERT INTO reports (app_id, user_id, reason, detail, at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (app_id, user_id) DO UPDATE SET reason = excluded.reason, detail = excluded.detail, at = excluded.at, status = 'open'
       WHERE reports.status <> 'open'`,
    )
    .bind(id, user.id, reason, typeof detail === 'string' ? detail.trim().slice(0, 300) : '', now())
    .run()
  return meta.changes ? done() : fail(409, '이미 신고한 앱입니다')
}

/** 앱의 이름. 기본 앱은 코드에, 올린 앱은 DB에 있다. 처음 올린 앱은 신청에만 있다. */
export async function appName(db: D1Database, id: string) {
  const data = await db.prepare('SELECT data FROM published WHERE app_id = ?1 UNION ALL SELECT data FROM submissions WHERE app_id = ?1 LIMIT 1').bind(id).first<string>('data')
  return APPS.find((app) => app.id === id)?.name ?? (data ? (JSON.parse(data).name as string) : id)
}

export async function reports(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT r.app_id, r.reason, r.detail, r.at, u.login, p.data, NOT EXISTS (SELECT 1 FROM published WHERE app_id = r.app_id AND ${VISIBLE}) AS hidden
       FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN published p ON p.app_id = r.app_id
       WHERE r.status = 'open' ORDER BY r.at, r.rowid LIMIT 100`,
    )
    .all<{ app_id: string; reason: string; detail: string; at: number; login: string; data: string | null; hidden: number }>()
  return json(
    results.map((row): Report => {
      const own = APPS.find((app) => app.id === row.app_id)
      return {
        id: row.app_id,
        name: own?.name ?? (row.data ? JSON.parse(row.data).name : row.app_id),
        builtIn: Boolean(own),
        hidden: !own && Boolean(row.hidden),
        login: row.login,
        reason: row.reason,
        detail: row.detail,
        at: row.at,
      }
    }),
  )
}

export async function closeReports(db: D1Database, request: Request, id: string) {
  const { status } = await readBody(request)
  if (status !== 'done' && status !== 'dismissed') return fail(400, '보낸 내용을 읽을 수 없습니다')
  const name = await appName(db, id)
  const { meta } = await db.prepare("UPDATE reports SET status = ? WHERE app_id = ? AND status = 'open'").bind(status, id).run()
  if (!meta.changes) return fail(404, '처리할 신고가 없습니다')
  await record(db, status === 'done' ? '신고 처리' : '신고 기각', name).run()
  return done()
}

export async function logs(db: D1Database) {
  const { results } = await db.prepare('SELECT at, action, target, reason FROM log ORDER BY id DESC LIMIT 100').all<LogEntry>()
  return json(results)
}
