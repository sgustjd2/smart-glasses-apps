import { cleanDraft, DraftError, GLASSES_LIMIT, PHONE_LIMIT, PHONE_MAX, type Draft } from '../src/draft.ts'
import { APPS } from '../src/apps.ts'
import { pngSize } from '../src/png.ts'
import type { Mine, Published, Review, Submission } from '../src/state.ts'
import { appName, record } from './admin.ts'
import { ApiError, done, fail, HEADERS, json, now, random, sha256, type User } from './common.ts'

const MAX_WAITING = 5
// base64는 원래보다 3분의 1쯤 길다. 글이 들어갈 자리를 더한다.
const MAX_BODY = Math.ceil(((GLASSES_LIMIT + PHONE_LIMIT) * 4) / 3) + 100_000

type Row = { app_id: string; rev: string; login: string; data: string; has_phone: number; status: Submission['status']; reason: string; hidden?: number; updated_at?: number | null }
const FIELDS = 'app_id, rev, login, data, phone IS NOT NULL AS has_phone'
/** 올린 사람의 아이디가 그대로인 앱만 공개한다. */
const SAME_LOGIN = 'EXISTS (SELECT 1 FROM users WHERE users.id = user_id AND users.github_login = published.login COLLATE NOCASE)'
const banned = (table: string) => `EXISTS (SELECT 1 FROM bans WHERE bans.user_id = ${table}.user_id)`
/** 누구에게나 보이는 앱. 정지된 회원의 앱은 숨긴다. */
export const VISIBLE = `${SAME_LOGIN} AND NOT ${banned('published')}`
const toPublished = (row: Row): Published => ({ id: row.app_id, rev: row.rev, login: row.login, data: JSON.parse(row.data), phone: Boolean(row.has_phone), updated: row.updated_at ?? null })
const toSubmission = (row: Row): Submission => ({ ...toPublished(row), status: row.status, reason: row.reason })

export async function published(db: D1Database, id: string): Promise<Draft | null> {
  const data = await db.prepare(`SELECT data FROM published WHERE app_id = ? AND ${VISIBLE}`).bind(id).first<string>('data')
  return data && JSON.parse(data)
}

export async function list(db: D1Database) {
  const { results } = await db.prepare(`SELECT ${FIELDS}, updated_at FROM published WHERE ${VISIBLE} ORDER BY rowid`).all<Row>()
  return json(results.map(toPublished))
}

export async function mine(db: D1Database, user: User) {
  const [apps, submissions, reviews] = await db.batch<Row>([
    db.prepare(`SELECT ${FIELDS}, updated_at, NOT ${SAME_LOGIN} AS hidden FROM published WHERE user_id = ? ORDER BY rowid`).bind(user.id),
    db.prepare(`SELECT ${FIELDS}, status, reason FROM submissions WHERE user_id = ? ORDER BY rowid`).bind(user.id),
    db.prepare(`SELECT app_id, stars, body, at, (SELECT data FROM published WHERE published.app_id = ratings.app_id AND ${VISIBLE}) AS data FROM ratings WHERE ratings.user_id = ? ORDER BY at DESC`).bind(user.id),
  ])
  return json({ apps: apps.results.map((row) => ({ ...toPublished(row), hidden: Boolean(row.hidden) })), submissions: submissions.results.map(toSubmission), reviews: (reviews.results as unknown as ReviewRow[]).map(toReview) } satisfies Mine)
}

type ReviewRow = { app_id: string; stars: number; body: string; at: number; data: string | null }
const toReview = ({ app_id, stars, body, at, data }: ReviewRow) => ({ app: app_id, name: APPS.find((app) => app.id === app_id)?.name ?? (data ? (JSON.parse(data) as Draft).name : null), stars, body, at })

/** 승인 전 그림은 올린 사람과 관리자만 본다. */
export async function image<T extends User>(db: D1Database, id: string, kind: 'glasses' | 'phone', rev: string, viewer: () => Promise<T | null>, isAdmin: (user: T) => boolean) {
  const open = await db.prepare(`SELECT ${kind} FROM published WHERE app_id = ? AND rev = ? AND ${VISIBLE}`).bind(id, rev).first<string | null>(kind)
  let text = open
  // 숨긴 공개본과 승인 전 그림은 올린 사람과 관리자에게만 준다. 고치기 화면이 다시 불러온다.
  const user = open ? null : await viewer()
  if (user) {
    const own = (table: 'published' | 'submissions') => db.prepare(`SELECT ${kind} FROM ${table} WHERE app_id = ? AND rev = ? AND (user_id = ? OR ?)`).bind(id, rev, user.id, isAdmin(user) ? 1 : 0).first<string | null>(kind)
    text = (await own('published')) ?? (await own('submissions'))
  }
  if (!text) return fail(404, '없는 그림입니다')
  // rev가 바뀌면 주소도 바뀌므로 공개된 그림은 오래 두어도 된다.
  const cache = open ? 'public, max-age=86400' : 'no-store'
  return new Response(decode(text), { headers: { ...HEADERS, 'Cache-Control': cache, 'Content-Type': 'image/png', 'Content-Security-Policy': "default-src 'none'" } })
}

function decode(text: string) {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** 멈춘 PNG 한 장인지, 크기가 맞는지 끝까지 확인한다. */
function checkPng(field: string, value: unknown, limit: number, fits: (width: number, height: number) => boolean) {
  const wrong = new ApiError(400, '그림을 다시 골라 주세요', field)
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4) throw wrong
  if (value.length > Math.ceil(limit / 3) * 4) throw new ApiError(400, '그림이 너무 큽니다', field)
  const size = pngSize(atob(value))
  if (!size || !fits(size.width, size.height)) throw wrong
  return value
}

export async function readBody(request: Request) {
  const large = new ApiError(413, '보낸 내용이 너무 큽니다')
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) throw large
  const text = await request.text()
  if (text.length > MAX_BODY) throw large
  try {
    return (JSON.parse(text) ?? {}) as Record<string, unknown>
  } catch {
    throw new ApiError(400, '보낸 내용을 읽을 수 없습니다')
  }
}

/** 새 앱을 올리거나, id가 있으면 내 앱을 고쳐 올린다. 고칠 때도 다시 승인을 받는다. */
export async function submit(db: D1Database, user: User & { github: string | null }, request: Request, id?: string) {
  const { github } = user
  if (!github) return fail(403, '앱을 올리려면 GitHub를 연결해 주세요')
  const body = await readBody(request)
  let draft: Draft
  try {
    draft = cleanDraft(body.data, github)
  } catch (error) {
    if (error instanceof DraftError) throw new ApiError(400, error.message, error.field)
    throw error
  }
  const glasses = checkPng('glasses', body.glasses, GLASSES_LIMIT, (width, height) => width === 576 && height === 288)
  const phone = body.phone ? checkPng('phone', body.phone, PHONE_LIMIT, (width, height) => width > 0 && height > 0 && width <= PHONE_MAX.width && height <= PHONE_MAX.height) : null

  // 답을 받지 못해 다시 보낸 신청이면 같은 번호가 되어 두 번 올라가지 않는다.
  const app = id ?? `u${typeof body.key === 'string' ? (await sha256(`${user.id}:${body.key.slice(0, 100)}`)).slice(0, 12) : random(9)}`
  const rev = random(9)
  const own = id ? 'AND (EXISTS (SELECT 1 FROM published WHERE app_id = ?1 AND user_id = ?2) OR EXISTS (SELECT 1 FROM submissions WHERE app_id = ?1 AND user_id = ?2))' : ''
  const { meta } = await db
    .prepare(
      `INSERT INTO submissions (app_id, user_id, rev, data, glasses, phone, login)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
       WHERE (SELECT COUNT(*) FROM submissions WHERE user_id = ?2 AND app_id <> ?1) < ${MAX_WAITING} ${own}
       ON CONFLICT (app_id) DO UPDATE SET login = excluded.login, rev = excluded.rev, data = excluded.data, glasses = excluded.glasses, phone = excluded.phone, status = 'pending', reason = ''
       WHERE submissions.user_id = excluded.user_id`,
    )
    .bind(app, user.id, rev, JSON.stringify(draft), glasses, phone, github)
    .run()
  if (meta.changes) return json({ id: app }, 201)
  if (id) {
    const owned = await db.prepare('SELECT 1 FROM published WHERE app_id = ?1 AND user_id = ?2 UNION SELECT 1 FROM submissions WHERE app_id = ?1 AND user_id = ?2').bind(id, user.id).first()
    if (!owned) return fail(404, '내가 올린 앱이 아닙니다')
  }
  return fail(409, `승인을 기다리거나 돌려받은 앱은 ${MAX_WAITING}개까지 둘 수 있습니다`)
}

export async function withdraw(db: D1Database, user: User, id: string) {
  const { meta } = await db.prepare('DELETE FROM submissions WHERE app_id = ? AND user_id = ?').bind(id, user.id).run()
  return meta.changes ? done() : fail(404, '없는 신청입니다')
}

/** 앱과 함께 즐겨찾기와 받기 기록도 지운다. counts는 트리거가 고친 뒤에 지운다. */
const removal = (db: D1Database, id: string) =>
  ['published', 'submissions', 'favorites', 'downloads', 'counts', 'reports', 'ratings'].map((table) => db.prepare(`DELETE FROM ${table} WHERE app_id = ?`).bind(id))

async function openReasons(db: D1Database, id: string) {
  const { results } = await db.prepare("SELECT DISTINCT reason FROM reports WHERE app_id = ? AND status = 'open'").bind(id).all<{ reason: string }>()
  return results.map((row) => row.reason).join(', ')
}

export async function takeDown(db: D1Database, user: User, admin: boolean, id: string) {
  const owner = await db.prepare('SELECT user_id FROM published WHERE app_id = ?').bind(id).first<number>('user_id')
  if (owner === null || (owner !== user.id && !admin)) return fail(404, '없는 앱입니다')
  // 관리자가 남의 앱을 내리면 받은 신고를 이유로 남긴다.
  const notes = owner === user.id ? [] : [record(db, '앱 내리기', await appName(db, id), await openReasons(db, id))]
  await db.batch([...notes, ...removal(db, id)])
  return done()
}

export async function deleteAllBy(db: D1Database, user: User) {
  const { results } = await db.prepare('SELECT app_id FROM published WHERE user_id = ?').bind(user.id).all<{ app_id: string }>()
  // 세션, 즐겨찾기, 신청은 users를 지울 때 함께 지워진다.
  await db.batch([...results.flatMap((row) => removal(db, row.app_id)), db.prepare('DELETE FROM users WHERE id = ?').bind(user.id)])
}

export async function reviews(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT s.app_id, s.rev, s.login, s.data, s.phone IS NOT NULL AS has_phone, s.status, s.reason, p.data AS before,
         s.glasses IS NOT p.glasses AS new_glasses, s.phone IS NOT p.phone AS new_phone
       FROM submissions s LEFT JOIN published p ON p.app_id = s.app_id
       WHERE s.status = 'pending' AND NOT ${banned('s')} ORDER BY s.rowid LIMIT 50`,
    )
    .all<Row & { before: string | null; new_glasses: number; new_phone: number }>()
  return json(
    results.map((row): Review => ({ ...toSubmission(row), before: row.before && JSON.parse(row.before), images: { glasses: Boolean(row.new_glasses), phone: Boolean(row.new_phone) } })),
  )
}

/** 관리자가 본 rev와 지금 rev가 같을 때만 승인하거나 돌려보낸다. */
export async function decide(db: D1Database, request: Request, id: string) {
  const { rev, approve, reason } = await readBody(request)
  if (typeof rev !== 'string' || typeof approve !== 'boolean') return fail(400, '보낸 내용을 읽을 수 없습니다')
  let changes: number
  if (approve) {
    const [added] = await db.batch([
      db
        .prepare(
          `INSERT INTO published (app_id, user_id, login, rev, data, glasses, phone, updated_at)
           SELECT app_id, user_id, login, rev, data, glasses, phone, ?3 FROM submissions WHERE app_id = ?1 AND rev = ?2 AND status = 'pending' AND NOT ${banned('submissions')}
             AND EXISTS (SELECT 1 FROM users WHERE users.id = user_id AND users.github_login = submissions.login COLLATE NOCASE)
           ON CONFLICT (app_id) DO UPDATE SET login = excluded.login, rev = excluded.rev, data = excluded.data, glasses = excluded.glasses, phone = excluded.phone, updated_at = excluded.updated_at`,
        )
        .bind(id, rev, now()),
      db.prepare("DELETE FROM submissions WHERE app_id = ?1 AND rev = ?2 AND status = 'pending' AND EXISTS (SELECT 1 FROM published WHERE app_id = ?1 AND rev = ?2)").bind(id, rev),
    ])
    changes = added.meta.changes
  } else {
    const why = typeof reason === 'string' ? reason.trim().slice(0, 500) : ''
    if (!why) return fail(400, '돌려보내는 이유를 적어 주세요')
    changes = (await db.prepare("UPDATE submissions SET status = 'rejected', reason = ? WHERE app_id = ? AND rev = ? AND status = 'pending'").bind(why, id, rev).run()).meta.changes
  }
  if (changes) await record(db, approve ? '승인' : '돌려보냄', await appName(db, id), approve ? '' : String(reason).trim().slice(0, 500)).run()
  return changes ? done() : fail(409, '보는 사이에 내용이나 올린 사람의 아이디가 바뀌었거나 이미 처리됐습니다. 다시 열어 확인해 주세요.')
}
