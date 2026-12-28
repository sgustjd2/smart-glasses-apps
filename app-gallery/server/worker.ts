import { APPS } from '../src/apps.ts'
import { hasDownload, type Counts, type Stars, type State } from '../src/state.ts'
import * as admin from './admin.ts'
import * as community from './community.ts'
import { ApiError, done, fail, HEADERS, json, now, random, sha256, type User } from './common.ts'
import * as gallery from './gallery.ts'
import * as invites from './invites.ts'
import { checkLogins } from './logins.ts'

export type Env = {
  DB: D1Database
  LIMIT: RateLimit
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  /** 이 컴퓨터에서 써 볼 때만 명령에 붙인다. 설정 파일에 적지 않는다. */
  DEV_LOGIN?: string
  /** 앱을 승인할 사람의 GitHub 번호 */
  ADMIN_ID?: string
}

const SESSION_SECONDS = 30 * 24 * 60 * 60
const VISITOR_SECONDS = 365 * 24 * 60 * 60
const LOGIN_SECONDS = 10 * 60
// GitHub 번호는 양수라서 겹치지 않는다.
const TEST_USER: User = { id: -1, login: 'test-maker' }
const TEST_ADMIN: User = { id: -2, login: 'test-admin' }

// https에서는 다른 하위 주소가 덮어쓸 수 없는 이름을 쓴다.
const cookieName = (url: URL, name: string) => (url.protocol === 'https:' ? `__Host-${name}` : name)

function readCookie(request: Request, url: URL, name: string) {
  const prefix = `${cookieName(url, name)}=`
  return request.headers.get('Cookie')?.split('; ').find((part) => part.startsWith(prefix))?.slice(prefix.length)
}

function setCookie(response: Response, url: URL, name: string, value: string, seconds: number) {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  response.headers.append('Set-Cookie', `${cookieName(url, name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`)
  return response
}

/** 로그인한 뒤 돌아갈 곳. 같은 사이트의 화면만 된다. */
export function safeBack(back: string | null, origin: string) {
  if (!back || !URL.canParse(back, origin)) return '/'
  const url = new URL(back, origin)
  // 경로가 //로 시작하면 브라우저가 다른 사이트로 읽는다.
  if (url.origin !== origin || url.pathname.startsWith('//') || url.pathname.startsWith('/api/')) return '/'
  return url.pathname + url.search + url.hash
}

/** 로그인하지 못했다고 화면에 알린다. */
const failed = (back: string) => {
  const [path, hash] = back.split('#')
  return `${path}${path.includes('?') ? '&' : '?'}login=failed${hash ? `#${hash}` : ''}`
}

const redirect = (location: string) => new Response(null, { status: 302, headers: { ...HEADERS, Location: location } })

function loginKind(env: Env, url: URL): State['login'] {
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) return 'github'
  return env.DEV_LOGIN === '1' && url.hostname === '127.0.0.1' ? 'test' : null
}

function isAdmin(env: Env, url: URL, user: Pick<User, 'id'> | null) {
  if (!user) return false
  return loginKind(env, url) === 'test' ? user.id === TEST_ADMIN.id : user.id > 0 && String(user.id) === env.ADMIN_ID
}

async function currentUser(request: Request, env: Env, url: URL) {
  const token = readCookie(request, url, 'session')
  if (!token) return null
  return env.DB.prepare('SELECT users.id, users.login, bans.reason AS banned FROM sessions JOIN users ON users.id = sessions.user_id LEFT JOIN bans ON bans.user_id = users.id WHERE hash = ? AND expires_at > ?')
    .bind(await sha256(token), now())
    .first<User & { banned: string | null }>()
}

async function startSession(env: Env, url: URL, user: User, back: string) {
  const token = random()
  await env.DB.batch([
    // 다른 사람이 쓰던 아이디를 넘겨받았으면 예전 주인의 앱을 내려 둔다.
    env.DB.prepare("UPDATE users SET login = '' WHERE login = ? COLLATE NOCASE AND id <> ?").bind(user.login, user.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE login = '')"),
    env.DB.prepare('INSERT INTO users (id, login, joined_at, seen_at) VALUES (?1, ?2, ?3, ?3) ON CONFLICT (id) DO UPDATE SET login = excluded.login, seen_at = excluded.seen_at').bind(user.id, user.login, now()),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now()),
    env.DB.prepare('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), user.id, now() + SESSION_SECONDS),
  ])
  return setCookie(redirect(back), url, 'session', token, SESSION_SECONDS)
}

async function login(env: Env, url: URL) {
  const back = safeBack(url.searchParams.get('back'), url.origin)
  const kind = loginKind(env, url)
  if (kind === 'test') return startSession(env, url, url.searchParams.get('as') === 'admin' ? TEST_ADMIN : TEST_USER, back)
  if (kind !== 'github') return fail(404, '로그인을 쓸 수 없습니다')
  const state = random()
  const verifier = random()
  const target = new URL('https://github.com/login/oauth/authorize')
  target.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID!,
    redirect_uri: `${url.origin}/api/callback`,
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
  }).toString()
  return setCookie(redirect(target.href), url, 'login', [state, verifier, encodeURIComponent(back).replaceAll('.', '%2E')].join('.'), LOGIN_SECONDS)
}

async function githubUser(env: Env, url: URL, code: string, verifier: string): Promise<User | null> {
  const headers = { Accept: 'application/json', 'User-Agent': 'app-gallery' }
  const answer = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers,
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID!,
      client_secret: env.GITHUB_CLIENT_SECRET!,
      code,
      redirect_uri: `${url.origin}/api/callback`,
      code_verifier: verifier,
    }),
  })
  if (!answer.ok) return null
  const { access_token: token } = await answer.json<{ access_token?: string }>()
  if (!token) return null
  const profile = await fetch('https://api.github.com/user', { headers: { ...headers, Authorization: `Bearer ${token}` } })
  if (!profile.ok) return null
  const { id, login } = await profile.json<Partial<User>>()
  return Number.isSafeInteger(id) && id! > 0 && typeof login === 'string' ? { id: id!, login } : null
}

async function callback(request: Request, env: Env, url: URL) {
  const [state, verifier, back] = readCookie(request, url, 'login')?.split('.', 3) ?? []
  const code = url.searchParams.get('code')
  // 다른 탭에서 시작한 로그인일 수 있으니 쿠키는 지우지 않는다.
  if (loginKind(env, url) !== 'github' || !state || !verifier || url.searchParams.get('state') !== state) return redirect(failed('/'))
  const target = safeBack(back ? decodeURIComponent(back) : null, url.origin)
  const session = async () => {
    const user = await githubUser(env, url, code!, verifier)
    return user && startSession(env, url, user, target)
  }
  // 직접 취소했으면 조용히 돌아가고, 실패했으면 화면에 알린다.
  const cancelled = url.searchParams.get('error') === 'access_denied'
  const response = (code && (await session().catch(() => null))) || redirect(cancelled ? target : failed(target))
  return setCookie(response, url, 'login', '', 0)
}

async function state(request: Request, env: Env, url: URL) {
  const user = await currentUser(request, env, url)
  const manager = isAdmin(env, url, user)
  const [counts, favorites, pending, reports, stars, waiting, asked, unsent] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare('SELECT app_id, favorites, downloads FROM counts'),
    env.DB.prepare('SELECT app_id FROM favorites WHERE user_id = ?').bind(user?.id ?? 0),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending' AND user_id NOT IN (SELECT user_id FROM bans)"),
    env.DB.prepare("SELECT COUNT(DISTINCT app_id) AS n FROM reports WHERE status = 'open'"),
    community.averages(env.DB),
    env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE replied_at IS NULL'),
    invites.mine(env.DB, user?.id ?? 0),
    invites.waiting(env.DB),
  ])
  const body: State = {
    me: user && { login: user.login, admin: manager, banned: user.banned },
    login: loginKind(env, url),
    favorites: favorites.results.map((row) => row.app_id as string),
    invites: invites.byApp(asked.results),
    invited: manager ? (unsent.results[0].n as number) : 0,
    counts: Object.fromEntries(counts.results.map(({ app_id, favorites, downloads }) => [app_id, { favorites, downloads } as Counts])),
    stars: Object.fromEntries(stars.results.map(({ app_id, n, average }) => [app_id, { n, average } as Stars])),
    feedback: manager ? (waiting.results[0].n as number) : 0,
    pending: manager ? (pending.results[0].n as number) : 0,
    reports: manager ? (reports.results[0].n as number) : 0,
  }
  return json(body)
}

async function logout(request: Request, env: Env, url: URL) {
  const token = readCookie(request, url, 'session')
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(token)).run()
  return setCookie(done(), url, 'session', '', 0)
}

async function favorite(request: Request, env: Env, user: User, id: string) {
  const sql = request.method === 'PUT' ? 'INSERT OR IGNORE INTO favorites (user_id, app_id) VALUES (?, ?)' : 'DELETE FROM favorites WHERE user_id = ? AND app_id = ?'
  await env.DB.prepare(sql).bind(user.id, id).run()
  return done()
}

async function download(request: Request, env: Env, url: URL, id: string) {
  const known = readCookie(request, url, 'visitor')
  const visitor = known && /^[\w-]{43}$/.test(known) ? known : random()
  await env.DB.prepare('INSERT OR IGNORE INTO downloads (visitor, app_id) VALUES (?, ?)').bind(visitor, id).run()
  return visitor === known ? done() : setCookie(done(), url, 'visitor', visitor, VISITOR_SECONDS)
}

/** 계정을 지운다. 올린 앱도 함께 내려간다. */
async function deleteAccount(env: Env, url: URL, user: User) {
  await gallery.deleteAllBy(env.DB, user)
  return setCookie(done(), url, 'session', '', 0)
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const { method } = request
  const { pathname } = url
  const route = `${method} ${pathname}`
  const image = /^\/api\/images\/([\w-]+)\/(glasses|phone)$/.exec(pathname)
  const manager = (user: User | null) => isAdmin(env, url, user)
  const managerId = (id: number) => isAdmin(env, url, { id })

  if (method === 'GET') {
    if (route === 'GET /api/state') return state(request, env, url)
    if (route === 'GET /api/apps') return gallery.list(env.DB)
    if (image) {
      const rev = url.searchParams.get('rev') ?? ''
      return gallery.image(env.DB, image[1], image[2] as 'glasses' | 'phone', rev, () => currentUser(request, env, url), manager)
    }
  }

  const rated = /^\/api\/ratings\/([\w-]+)$/.exec(pathname)

  // 여기부터는 횟수를 제한한다. 주소는 횟수를 세는 데만 쓰고 저장하지 않는다.
  const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' })
  if (route === 'GET /api/login' || route === 'GET /api/callback') {
    // 주소창으로 여는 요청이라 오류도 화면으로 돌려보낸다.
    const lost = () => redirect(failed(safeBack(url.searchParams.get('back'), url.origin)))
    if (!success) return lost()
    return (route === 'GET /api/login' ? login(env, url) : callback(request, env, url)).catch(lost)
  }
  if (!success) return fail(429, '잠시 뒤에 다시 해 주세요')
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return fail(403, '이 사이트에서 보낸 요청이 아닙니다')
  if (route === 'POST /api/logout') return logout(request, env, url)
  // 리뷰는 로그인하지 않아도 읽는다.
  if (rated && method === 'GET') {
    const viewer = await currentUser(request, env, url)
    return community.ratings(env.DB, rated[1], viewer, manager(viewer))
  }

  const [, kind, id = ''] = /^\/api\/([a-z]+)(?:\/([\w-]+))?$/.exec(pathname) ?? []
  if (kind === 'downloads' && method === 'POST') {
    const app = APPS.find((item) => item.id === id) ?? (await gallery.published(env.DB, id))
    return app && hasDownload(app) ? download(request, env, url, id) : fail(404, '없는 앱입니다')
  }

  const user = await currentUser(request, env, url)
  if (!user) return fail(401, '로그인이 필요합니다')
  // 정지된 회원도 로그인, 내 앱 지우기, 계정 지우기는 할 수 있다.
  const adds = kind === 'favorites' || (kind === 'submissions' && method !== 'DELETE') || ((kind === 'reports' || kind === 'ratings' || kind === 'feedback' || kind === 'invites') && method === 'POST') || (kind === 'ratings' && method === 'PUT')
  if (user.banned && adds) return fail(403, `이용이 정지된 계정입니다: ${user.banned}`)
  if (kind === 'reports' && id && method === 'POST') return admin.report(env.DB, user, request, id)
  if (kind === 'ratings' && id && method === 'PUT') return community.rate(env.DB, user, manager(user), request, id)
  if (kind === 'ratings' && id && method === 'DELETE') return community.unrate(env.DB, user, id)
  if (kind === 'invites' && id && method === 'POST') return invites.request(env.DB, user, request, id)
  if (kind === 'invites' && id && method === 'DELETE') return invites.cancel(env.DB, user, id)
  if (route === 'POST /api/feedback') return community.sendFeedback(env.DB, user, request)
  if (route === 'GET /api/feedback') return community.feedback(env.DB, user, manager(user) && url.searchParams.has('all'))
  if (kind === 'favorites' && (method === 'PUT' || method === 'DELETE')) {
    // 빼는 것은 숨겨진 앱도 된다. 내 활동에서 지운다.
    if (method === 'PUT' && !APPS.some((item) => item.id === id) && !(await gallery.published(env.DB, id))) return fail(404, '없는 앱입니다')
    return favorite(request, env, user, id)
  }
  if (route === 'DELETE /api/me') return deleteAccount(env, url, user)
  if (route === 'GET /api/mine') return gallery.mine(env.DB, user)
  if (route === 'POST /api/submissions') return gallery.submit(env.DB, user, request)
  if (kind === 'submissions' && id && method === 'PUT') return gallery.submit(env.DB, user, request, id)
  if (kind === 'submissions' && id && method === 'DELETE') return gallery.withdraw(env.DB, user, id)
  if (kind === 'apps' && id && method === 'DELETE') return gallery.takeDown(env.DB, user, manager(user), id)
  if ((['review', 'members', 'reports', 'log', 'comments'].includes(kind) || (kind === 'feedback' && id) || route === 'GET /api/invites' || (kind === 'invites' && method === 'PUT')) && !manager(user)) return fail(403, '관리자만 볼 수 있습니다')
  if (route === 'GET /api/invites') return invites.list(env.DB)
  if (kind === 'invites' && id && method === 'PUT') return invites.close(env.DB, request, Number(id))
  if (route === 'GET /api/members') return admin.members(env.DB, url, managerId)
  if (kind === 'members' && id && method === 'POST') return admin.setBan(env.DB, request, Number(id), managerId)
  if (route === 'GET /api/reports') return admin.reports(env.DB)
  if (kind === 'reports' && id && method === 'PUT') return admin.closeReports(env.DB, request, id)
  if (route === 'GET /api/log') return admin.logs(env.DB)
  if (kind === 'comments' && id && method === 'DELETE') return community.removeRating(env.DB, Number(id))
  if (kind === 'feedback' && id && method === 'PUT') return community.answer(env.DB, request, Number(id))
  if (route === 'GET /api/review') return gallery.reviews(env.DB)
  if (kind === 'review' && id && method === 'POST') return gallery.decide(env.DB, request, id)
  return fail(404, '없는 주소입니다')
}

export default {
  fetch: (request: Request, env: Env) =>
    handle(request, env).catch((error) => {
      if (error instanceof ApiError) return json({ error: error.message, field: error.field }, error.status)
      console.error(error)
      return fail(503, '지금은 답할 수 없습니다')
    }),
  scheduled: (controller: ScheduledController, env: Env) => checkLogins(env, Math.floor(controller.scheduledTime / 3_600_000)),
}
