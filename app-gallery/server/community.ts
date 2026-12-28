// 앱 리뷰와 스토어에 보내는 의견
import { APPS } from '../src/apps.ts'
import { FEEDBACK_KINDS, type Feedback, type Rating, type Ratings } from '../src/state.ts'
import { appName, record } from './admin.ts'
import { done, fail, json, now, type User } from './common.ts'
import { published, readBody } from './gallery.ts'

const MAX_UNANSWERED = 5
/** 정지된 회원의 리뷰는 목록과 평균에서 뺀다. */
const SHOWN = 'ratings.user_id NOT IN (SELECT user_id FROM bans)'

export const averages = (db: D1Database) => db.prepare(`SELECT app_id, COUNT(*) AS n, AVG(stars) AS average FROM ratings WHERE ${SHOWN} GROUP BY app_id`)

/** 만든 사람은 자기 앱에 별점을 줄 수 없다. 처음부터 있던 앱은 관리자가 만든 사람이다. */
async function isMaker(db: D1Database, user: User, admin: boolean, id: string) {
  if (APPS.some((app) => app.id === id)) return admin
  return Boolean(await db.prepare('SELECT 1 FROM published WHERE app_id = ? AND user_id = ?').bind(id, user.id).first())
}

const exists = async (db: D1Database, id: string) => APPS.some((app) => app.id === id) || Boolean(await published(db, id))

export async function ratings(db: D1Database, id: string, user: (User & { banned?: string | null }) | null, admin: boolean) {
  if (!(await exists(db, id))) return fail(404, '없는 앱입니다')
  const { results } = await db
    .prepare(
      `SELECT ratings.id, users.login, stars, body, at, ratings.user_id = ?2 AS mine FROM ratings JOIN users ON users.id = ratings.user_id
       WHERE app_id = ?1 AND ${SHOWN} ORDER BY mine DESC, at DESC, ratings.id DESC LIMIT 100`,
    )
    .bind(id, user?.id ?? 0)
    .all<Omit<Rating, 'mine'> & { mine: number }>()
  const list = results.map((row): Rating => ({ ...row, mine: Boolean(row.mine) }))
  const maker = user ? await isMaker(db, user, admin, id) : false
  return json({ list, write: Boolean(user && !user.banned && !maker), maker, admin } satisfies Ratings)
}

/** 한 사람은 앱마다 하나. 다시 보내면 고친다. */
export async function rate(db: D1Database, user: User, admin: boolean, request: Request, id: string) {
  const { stars, body } = await readBody(request)
  if (!Number.isInteger(stars) || (stars as number) < 1 || (stars as number) > 5) return fail(400, '별점을 골라 주세요')
  if (!(await exists(db, id))) return fail(404, '없는 앱입니다')
  if (await isMaker(db, user, admin, id)) return fail(403, '내가 만든 앱에는 별점을 줄 수 없습니다')
  await db
    .prepare(
      `INSERT INTO ratings (app_id, user_id, stars, body, at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (app_id, user_id) DO UPDATE SET stars = excluded.stars, body = excluded.body, at = excluded.at`,
    )
    .bind(id, user.id, stars, typeof body === 'string' ? body.trim().slice(0, 500) : '', now())
    .run()
  return done()
}

export async function unrate(db: D1Database, user: User, id: string) {
  const { meta } = await db.prepare('DELETE FROM ratings WHERE app_id = ? AND user_id = ?').bind(id, user.id).run()
  return meta.changes ? done() : fail(404, '없는 리뷰입니다')
}

/** 관리자가 남의 리뷰를 지운다. */
export async function removeRating(db: D1Database, id: number) {
  const row = await db.prepare('SELECT app_id, login FROM ratings JOIN users ON users.id = ratings.user_id WHERE ratings.id = ?').bind(id).first<{ app_id: string; login: string }>()
  if (!row) return fail(404, '없는 리뷰입니다')
  await db.batch([db.prepare('DELETE FROM ratings WHERE id = ?').bind(id), record(db, '리뷰 삭제', `${await appName(db, row.app_id)} (${row.login})`)])
  return done()
}

export async function sendFeedback(db: D1Database, user: User, request: Request) {
  const { kind, body } = await readBody(request)
  if (!FEEDBACK_KINDS.includes(kind as string)) return fail(400, '종류를 골라 주세요')
  const text = typeof body === 'string' ? body.trim().slice(0, 1000) : ''
  if (!text) return fail(400, '내용을 적어 주세요')
  const { meta } = await db
    .prepare(`INSERT INTO feedback (user_id, kind, body, at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM feedback WHERE user_id = ?1 AND replied_at IS NULL) < ${MAX_UNANSWERED}`)
    .bind(user.id, kind, text, now())
    .run()
  return meta.changes ? done() : fail(409, `답을 기다리는 의견은 ${MAX_UNANSWERED}개까지 보낼 수 있습니다`)
}

/** 보통은 자기 것만 준다. 관리자가 ?all로 부를 때만 모두 준다. 답을 기다리는 것이 먼저다. */
export async function feedback(db: D1Database, user: User, all: boolean) {
  const { results } = await db
    .prepare(
      `SELECT feedback.id, users.login, kind, body, at, reply, replied_at AS replied FROM feedback JOIN users ON users.id = feedback.user_id
       WHERE ?2 OR user_id = ?1 ORDER BY replied_at IS NOT NULL, feedback.id DESC LIMIT 100`,
    )
    .bind(user.id, all ? 1 : 0)
    .all<Feedback>()
  return json(results)
}

export async function answer(db: D1Database, request: Request, id: number) {
  const { reply } = await readBody(request)
  const text = typeof reply === 'string' ? reply.trim().slice(0, 1000) : ''
  if (!text) return fail(400, '답을 적어 주세요')
  const { meta } = await db.prepare('UPDATE feedback SET reply = ?, replied_at = ? WHERE id = ?').bind(text, now(), id).run()
  if (!meta.changes) return fail(404, '없는 의견입니다')
  await record(db, '의견 답변', `#${id}`).run()
  return done()
}

