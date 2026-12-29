import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before, beforeEach } from 'node:test'
import { getPlatformProxy } from 'wrangler'
import { PER_RUN } from '../server/logins.ts'
import worker, { safeBack, type Env } from '../server/worker.ts'
import type { Feedback, InviteRequest, LogEntry, Members, Mine, Published, Ratings, Report, Review, State } from '../src/state.ts'

const LOCAL = 'http://127.0.0.1:5503'
const SITE = 'https://gallery.example'
const GITHUB = { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' }
const folder = mkdtempSync(join(tmpdir(), 'app-gallery-'))
const realFetch = globalThis.fetch
let proxy: Awaited<ReturnType<typeof getPlatformProxy>>
let base: Env
let allowed = true
let authAllowed = true

before(async () => {
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', folder], { stdio: 'pipe', env: { ...process.env, CI: '1' } })
  proxy = await getPlatformProxy({ persist: { path: join(folder, 'v3') } })
  base = { DB: proxy.env.DB as D1Database, LIMIT: { limit: async () => ({ success: allowed }) }, AUTH: { limit: async () => ({ success: authAllowed }) } }
})
after(async () => {
  await proxy?.dispose()
  rmSync(folder, { recursive: true, force: true })
})
beforeEach(async () => {
  allowed = true
  authAllowed = true
  globalThis.fetch = realFetch
  await base.DB.batch(['passkeys', 'challenges', 'favorites', 'downloads', 'sessions', 'submissions', 'published', 'users', 'counts', 'bans', 'reports', 'log', 'ratings', 'feedback', 'invites'].map((table) => base.DB.prepare(`DELETE FROM ${table}`)))
})

/** 쿠키를 기억하는 브라우저 하나 */
function browser(origin = LOCAL, extra: Partial<Env> = { DEV_LOGIN: '1' }) {
  const jar = new Map<string, string>()
  const send = async (method: string, path: string, headers: Record<string, string> = method === 'GET' ? {} : { Origin: origin }, body?: unknown) => {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
    const response = await worker.fetch(new Request(origin + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { ...headers, ...(cookie && { Cookie: cookie }) } }), { ...base, ...extra })
    for (const line of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!
      if (line.includes('Max-Age=0')) jar.delete(name)
      else jar.set(name, value)
    }
    return response
  }
  const state = async () => (await (await send('GET', '/api/state')).json()) as State
  const write = (method: string, path: string, body: unknown) => send(method, path, { Origin: origin }, body)
  const read = async <T>(path: string) => (await (await send('GET', path)).json()) as T
  return { jar, send, state, write, read }
}

function fakeGithub(user: unknown = { id: 7, login: 'someone' }) {
  const calls: { url: string; init: RequestInit }[] = []
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init })
    return Response.json(String(input).endsWith('/access_token') ? { access_token: 'token-value' } : user)
  }
  return calls
}

async function start(page: ReturnType<typeof browser>, back = '/app?id=checklist') {
  const target = new URL((await page.send('GET', `/api/login?back=${encodeURIComponent(back)}`)).headers.get('Location')!)
  return target.searchParams
}

test('처음에는 로그인하지 않았고 수가 없다', async () => {
  assert.deepEqual(await browser().state(), { me: null, login: 'test', favorites: [], invites: {}, invited: 0, counts: {}, stars: {}, feedback: 0, pending: 0, reports: 0 })
})

test('시험 계정은 켰을 때 127.0.0.1에서만 된다', async () => {
  const open = async (origin: string, env: Partial<Env>) => (await browser(origin, env).send('GET', '/api/login')).status
  assert.equal(await open(LOCAL, { DEV_LOGIN: '1' }), 302)
  assert.equal(await open(LOCAL, {}), 404)
  for (const origin of [SITE, 'http://localhost:5503', 'http://127.0.0.1.evil.example', 'http://192.168.0.2:5503']) assert.equal(await open(origin, { DEV_LOGIN: '1' }), 404, origin)
  assert.equal((await browser(SITE, { DEV_LOGIN: '1', GITHUB_CLIENT_ID: 'id' }).state()).login, null)
})

test('즐겨찾기를 넣고 빼고, 두 번 해도 한 번만 센다', async () => {
  const page = browser()
  assert.equal((await page.send('PUT', '/api/favorites/checklist')).status, 401)
  await page.send('GET', '/api/login')
  for (let i = 0; i < 2; i++) assert.equal((await page.send('PUT', '/api/favorites/checklist')).status, 204)
  await base.DB.batch([base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (9, 'other', 9, 'other')"), base.DB.prepare("INSERT INTO favorites VALUES (9, 'checklist')")])
  let state = await page.state()
  assert.deepEqual(state.favorites, ['checklist'])
  assert.equal(state.counts.checklist.favorites, 2)
  for (let i = 0; i < 2; i++) await page.send('DELETE', '/api/favorites/checklist')
  state = await page.state()
  assert.deepEqual(state.favorites, [])
  assert.equal(state.counts.checklist.favorites, 1)
})

test('받기는 브라우저마다 앱 하나에 한 번만 세고 계정과 잇지 않는다', async () => {
  const page = browser()
  for (let i = 0; i < 3; i++) assert.equal((await page.send('POST', '/api/downloads/checklist')).status, 204)
  await page.send('POST', '/api/downloads/bus-arrival')
  await browser().send('POST', '/api/downloads/checklist')
  const { counts } = await page.state()
  assert.equal(counts.checklist.downloads, 2)
  assert.equal(counts['bus-arrival'].downloads, 1)
  assert.equal((await page.send('POST', '/api/downloads/home-appliances')).status, 404)
})

test('다른 사이트, 없는 앱, 잦은 요청은 받지 않는다', async () => {
  const page = browser()
  await page.send('GET', '/api/login')
  for (const headers of [{}, { Origin: 'https://evil.example' }, { Origin: 'null' }] as Record<string, string>[]) {
    for (const [method, path] of [['PUT', '/api/favorites/checklist'], ['POST', '/api/downloads/checklist'], ['POST', '/api/logout']]) {
      assert.equal((await page.send(method, path, headers)).status, 403)
    }
  }
  assert.equal((await page.send('PUT', '/api/favorites/nope')).status, 404)
  assert.equal((await page.send('POST', '/api/favorites/checklist')).status, 404)
  allowed = false
  assert.equal((await page.send('PUT', '/api/favorites/checklist')).status, 429)
  assert.deepEqual((await page.state()).counts, {})
})

test('로그아웃하거나 기한이 지나면 로그인이 풀린다', async () => {
  const page = browser()
  await page.send('GET', '/api/login')
  const old = page.jar.get('session')!
  assert.equal((await page.state()).me?.login, 'test-maker')
  await page.send('POST', '/api/logout')
  page.jar.set('session', old)
  assert.equal((await page.state()).me, null)
  await page.send('GET', '/api/login')
  await base.DB.prepare('UPDATE sessions SET expires_at = 1').run()
  assert.equal((await page.state()).me, null)
})

test('GitHub로 로그인하고 보던 화면으로 돌아간다', async () => {
  const calls = fakeGithub()
  const page = browser(SITE, GITHUB)
  const sent = await start(page, '/app.html?id=checklist')
  assert.equal(sent.get('redirect_uri'), `${SITE}/api/callback`)
  assert.equal(sent.get('code_challenge_method'), 'S256')
  assert.equal(sent.has('scope'), false)
  // 패스키로 바꾼 뒤에는 예전에 GitHub로 가입한 계정만 GitHub로 들어온다.
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, 'someone', 7, 'someone')").run()
  const response = await page.send('GET', `/api/callback?code=abc&state=${sent.get('state')}`)
  assert.equal(response.headers.get('Location'), '/app.html?id=checklist')
  assert.deepEqual([...page.jar.keys()], ['__Host-session'])
  assert.match(response.headers.getSetCookie()[0], /Path=\/; HttpOnly; SameSite=Lax; .*Secure/)
  assert.equal((await page.state()).me?.login, 'someone')

  const verifier = (calls[0].init.body as URLSearchParams).get('code_verifier')!
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(verifier))).toString('base64url')
  assert.equal(hash, sent.get('code_challenge'))
  assert.ok(new Headers(calls[1].init.headers).get('User-Agent'))
  // 토큰과 쿠키 값은 저장하지 않는다.
  const { results } = await base.DB.prepare('SELECT * FROM users, sessions').all()
  assert.ok(!JSON.stringify(results).includes('token-value') && !JSON.stringify(results).includes(page.jar.get('__Host-session')!))
})

test('취소하면 조용히 돌아가고, 실패하면 알린다', async () => {
  const calls = fakeGithub({ message: 'Bad credentials' })
  const page = browser(SITE, GITHUB)
  let sent = await start(page)
  const denied = await page.send('GET', `/api/callback?error=access_denied&state=${sent.get('state')}`)
  assert.equal(denied.headers.get('Location'), '/app?id=checklist')
  assert.equal(page.jar.size, 0)

  // state가 다르면 실패하지만, 다른 탭에서 시작한 로그인은 그대로 된다.
  sent = await start(page)
  assert.equal((await page.send('GET', '/api/callback?code=abc&state=wrong')).headers.get('Location'), '/?login=failed')
  assert.equal(calls.length, 0)
  const callback = `/api/callback?code=abc&state=${sent.get('state')}`
  assert.equal((await page.send('GET', callback)).headers.get('Location'), '/app?id=checklist&login=failed')
  assert.equal(calls.length, 2)

  for (const answer of [() => { throw new Error('offline') }, () => new Response('', { status: 500 }), () => Response.json({ error: 'bad_verification_code' })]) {
    globalThis.fetch = async () => answer()
    sent = await start(page)
    assert.equal((await page.send('GET', `/api/callback?code=abc&state=${sent.get('state')}`)).headers.get('Location'), '/app?id=checklist&login=failed')
  }
  assert.equal((await page.state()).me, null)
  allowed = false
  assert.equal((await page.send('GET', '/api/login?back=/app')).headers.get('Location'), '/app?login=failed')
})

test('로그인 뒤 다른 사이트로 보내지 않는다', () => {
  for (const back of [null, '', '//evil.example', '/\\evil.example', 'https://evil.example/', 'javascript:alert(1)', '/.//evil.example', '/api/login', `${SITE}//evil.example`]) assert.equal(safeBack(back, SITE), '/', String(back))
  assert.equal(safeBack('/app?id=checklist&install=kit', SITE), '/app?id=checklist&install=kit')
})

// 앱 올리기와 승인

const chunk = (type: string, data: Buffer) => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)])
}
/** 조각의 모양만 맞춘 PNG */
function png(width: number, height: number, size = 100, extra = Buffer.alloc(0), tail = Buffer.alloc(0)) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header), extra, chunk('IDAT', Buffer.alloc(size)), chunk('IEND', Buffer.alloc(0)), tail]).toString('base64')
}

const DRAFT = {
  name: '걸음 수', summary: '오늘 걸은 수를 봅니다', category: '외출·모임', version: '0.1.0', source: 'https://github.com/test-maker/steps',
  screen: { text: '5200걸음', crop: { x: 10, y: 10, w: 100, h: 40 } },
  real: false, checked: ['시뮬레이터'], unchecked: [], caution: '', controls: [['두 번 누르기', '종료']], usage: ['앱을 엽니다'],
  installs: [{ kind: 'laptop', needs: ['노트북'], steps: ['켭니다'], url: 'https://github.com/test-maker/steps/releases/tag/v0.1.0' }],
  troubles: [], privacy: ['저장하지 않습니다'], changes: [],
}
const form = (change = {}, images = {}) => ({ data: { ...DRAFT, ...change }, glasses: png(576, 288), phone: png(750, 1520), ...images })

async function people() {
  const [maker, admin, guest] = [browser(), browser(), browser()]
  await maker.send('GET', '/api/login')
  await admin.send('GET', '/api/login?as=admin')
  return { maker, admin, guest }
}

/** 시험 계정이 아닌 다른 사람으로 로그인한 브라우저 */
async function stranger() {
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (9, 'other', 9, 'other')").run()
  const page = browser()
  await page.send('GET', '/api/login')
  await base.DB.prepare('UPDATE sessions SET user_id = 9 WHERE rowid = (SELECT MAX(rowid) FROM sessions)').run()
  assert.equal((await page.state()).me?.login, 'other')
  return page
}

async function submitted(maker: ReturnType<typeof browser>, body: unknown = form()) {
  const response = await maker.write('POST', '/api/submissions', body)
  assert.equal(response.status, 201)
  return ((await response.json()) as { id: string }).id
}
const review = async (admin: ReturnType<typeof browser>, id: string) => (await admin.read<Review[]>('/api/review')).find((item) => item.id === id)!

test('올리기 → 돌려받기 → 고치기 → 승인 → 공개', async () => {
  const { maker, admin, guest } = await people()
  const id = await submitted(maker)
  assert.deepEqual(await guest.read('/api/apps'), [])
  assert.equal((await admin.state()).pending, 1)
  assert.equal((await maker.state()).pending, 0)
  const first = await review(admin, id)
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev: first.rev, approve: false, reason: ' ' })).status, 400)
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev: first.rev, approve: false, reason: '사용법을 더 적어 주세요' })).status, 204)
  assert.equal((await maker.read<Mine>('/api/mine')).submissions[0].reason, '사용법을 더 적어 주세요')
  assert.deepEqual(await admin.read('/api/review'), [])

  assert.equal((await maker.write('PUT', `/api/submissions/${id}`, form({ usage: ['앱을 엽니다', '걷습니다'] }))).status, 201)
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })).status, 204)
  const [app] = await guest.read<Published[]>('/api/apps')
  assert.equal(app.login, 'test-maker')
  assert.equal(app.data.usage.length, 2)
  assert.equal((await guest.send('POST', `/api/downloads/${id}`)).status, 204)
  assert.equal((await maker.send('PUT', `/api/favorites/${id}`)).status, 204)
  assert.deepEqual((await guest.state()).counts[id], { favorites: 1, downloads: 1 })

  // 공개된 뒤에 고치면 승인 전까지 예전 내용이 보인다.
  await maker.write('PUT', `/api/submissions/${id}`, form({ name: '새 이름' }))
  assert.equal((await guest.read<Published[]>('/api/apps'))[0].data.name, '걸음 수')
  const change = await review(admin, id)
  assert.equal(change.before?.name, '걸음 수')
  assert.deepEqual(change.images, { glasses: false, phone: false })
  await admin.write('POST', `/api/review/${id}`, { rev: change.rev, approve: true })
  const after = await guest.read<Published[]>('/api/apps')
  assert.deepEqual(after.map((item) => item.data.name), ['새 이름'])
  assert.equal((await guest.state()).counts[id].favorites, 1)
})

test('관리자가 본 내용과 다르면 승인되지 않는다', async () => {
  const { maker, admin, guest } = await people()
  const id = await submitted(maker)
  const { rev } = await review(admin, id)
  await maker.write('PUT', `/api/submissions/${id}`, form({ name: '바꿔치기' }))
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev, approve: true })).status, 409)
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev, approve: false, reason: '이유' })).status, 409)
  assert.deepEqual(await guest.read('/api/apps'), [])
  const now = await review(admin, id)
  await admin.write('POST', `/api/review/${id}`, { rev: now.rev, approve: true })
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev: now.rev, approve: true })).status, 409)
})

test('남의 앱은 고치거나 보거나 내릴 수 없다', async () => {
  const { maker, admin, guest } = await people()
  const id = await submitted(maker)
  const { rev } = await review(admin, id)
  const other = await stranger()
  const theirs = form({ source: 'https://github.com/other/steps', installs: [{ ...DRAFT.installs[0], url: 'https://github.com/other/steps/releases/tag/v1' }] })
  const image = `/api/images/${id}/glasses?rev=${rev}`
  for (const page of [other, guest]) {
    assert.ok([401, 404].includes((await page.write('PUT', `/api/submissions/${id}`, theirs)).status))
    assert.ok([401, 404].includes((await page.send('DELETE', `/api/submissions/${id}`)).status))
    assert.equal((await page.send('GET', `${image}&draft`)).status, 404)
    assert.ok([401, 403].includes((await page.send('GET', '/api/review')).status))
    assert.ok([401, 403].includes((await page.write('POST', `/api/review/${id}`, { rev, approve: true })).status))
  }
  assert.deepEqual((await other.read<Mine>('/api/mine')).submissions, [])
  assert.equal((await maker.write('POST', `/api/review/${id}`, { rev, approve: true })).status, 403)
  for (const page of [maker, admin]) {
    const response = await page.send('GET', `${image}&draft`)
    assert.deepEqual([response.status, response.headers.get('Content-Type'), response.headers.get('Cache-Control')], [200, 'image/png', 'no-store'])
  }
  await admin.write('POST', `/api/review/${id}`, { rev, approve: true })
  assert.equal((await guest.send('GET', image)).status, 200)
  assert.equal((await other.send('DELETE', `/api/apps/${id}`)).status, 404)
  assert.equal((await other.write('PUT', `/api/submissions/${id}`, theirs)).status, 404)
  assert.equal((await maker.write('PUT', '/api/submissions/checklist', form())).status, 404)
})

test('ADMIN_ID가 없으면 아무도 관리자가 아니다', async () => {
  fakeGithub()
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, 'someone', 7, 'someone')").run()
  const admin = async (extra: Partial<Env>) => {
    const page = browser(SITE, { ...GITHUB, ...extra })
    await page.send('GET', `/api/callback?code=abc&state=${(await start(page)).get('state')}`)
    return (await page.state()).me?.admin
  }
  assert.equal(await admin({}), false)
  assert.equal(await admin({ ADMIN_ID: '8' }), false)
  assert.equal(await admin({ ADMIN_ID: '7' }), true)
})

test('맞지 않는 내용과 그림은 받지 않는다', async () => {
  const { maker } = await people()
  const kit = DRAFT.installs[0]
  const wrong: [string | undefined, unknown][] = [
    ['name', form({ name: ' \u200b ' })],
    ['summary', form({ summary: '가'.repeat(61) })],
    ['category', form({ category: '아무거나' })],
    ['source', form({ source: 'https://github.com/other/steps' })],
    ['source', form({ source: 'https://github.com.evil.example/test-maker/steps' })],
    ['source', form({ source: 'https://github.com:444/test-maker/steps' })],
    ['source', form({ source: 'https://test-maker@github.com/test-maker/steps' })],
    ['install-laptop', form({ installs: [{ ...kit, url: 'https://evil.example/app.zip' }] })],
    ['install-laptop', form({ installs: [{ ...kit, url: 'https://github.com/test-maker/steps/blob/main/x.zip' }] })],
    ['install-qr', form({ installs: [{ ...kit, kind: 'qr', url: 'https://other.github.io/steps/' }] })],
    ['installs', form({ installs: [] })],
    ['installs', form({ installs: [kit, kit] })],
    ['controls', form({ controls: [['아무 동작', '종료']] })],
    ['glasses', form({ screen: { text: '글', crop: { x: 500, y: 0, w: 100, h: 10 } } })],
    ['glasses', form({}, { glasses: png(575, 288) })],
    ['glasses', form({}, { glasses: Buffer.from('<svg onload="alert(1)">'.repeat(9)).toString('base64') })],
    ['glasses', form({}, { glasses: png(576, 288, 200_010) })],
    ['glasses', form({}, { glasses: png(576, 288, 100, chunk('acTL', Buffer.alloc(8))) })],
    ['glasses', form({}, { glasses: png(576, 288, 100, chunk('tEXt', Buffer.from('secret'))) })],
    ['glasses', form({}, { glasses: png(576, 288, 100, undefined, Buffer.from('PK')) })],
    ['glasses', form({}, { glasses: Buffer.from(png(576, 288), 'base64').subarray(0, 90).toString('base64') })],
    ['name', form({ name: '\u3164\u2800' })],
    ['phone', form({}, { phone: png(751, 1000) })],
    ['name', { data: null, glasses: png(576, 288) }],
  ]
  for (const [field, body] of wrong) {
    const response = await maker.write('POST', '/api/submissions', body)
    const answer = (await response.json()) as { field?: string }
    assert.equal(response.status, 400, field)
    if ((body as { data: unknown }).data) assert.equal(answer.field, field)
  }
  assert.equal((await maker.write('POST', '/api/submissions', form({}, { phone: 'A'.repeat(900_000) }))).status, 413)
  assert.equal((await maker.write('POST', '/api/submissions', null)).status, 400)
  assert.deepEqual((await maker.read<Mine>('/api/mine')).submissions, [])
})

test('정해지지 않은 항목은 버리고 기다리는 앱은 5개까지 둔다', async () => {
  const { maker } = await people()
  const id = await submitted(maker, form({ author: 'someone', evil: 1, name: ' 걸음\n수\u202e ' }))
  for (let i = 0; i < 4; i++) await submitted(maker)
  const [first] = (await maker.read<Mine>('/api/mine')).submissions
  assert.deepEqual([first.data.name, Object.keys(first.data).filter((key) => !(key in DRAFT))], ['걸음 수', []])
  assert.equal((await maker.write('POST', '/api/submissions', form())).status, 409)
  // 가득 차도 이미 올린 것은 고칠 수 있다.
  assert.equal((await maker.write('PUT', `/api/submissions/${id}`, form())).status, 201)
  assert.equal((await maker.send('DELETE', `/api/submissions/${id}`)).status, 204)
  await submitted(maker)
})

test('앱을 내리거나 계정을 지우면 기록과 수도 지워진다', async () => {
  const { maker, admin, guest } = await people()
  const publish = async () => {
    const id = await submitted(maker)
    await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })
    await admin.send('PUT', `/api/favorites/${id}`)
    await guest.send('POST', `/api/downloads/${id}`)
    return id
  }
  const [mine, byAdmin] = [await publish(), await publish()]
  assert.equal((await maker.send('DELETE', `/api/apps/${mine}`)).status, 204)
  assert.equal((await admin.send('DELETE', `/api/apps/${byAdmin}`)).status, 204)
  assert.deepEqual([await guest.read('/api/apps'), (await admin.state()).favorites, (await guest.state()).counts], [[], [], {}])

  await publish()
  await submitted(maker)
  for (const page of [maker, admin]) await page.send('PUT', '/api/favorites/checklist')
  assert.equal((await maker.send('DELETE', '/api/me')).status, 204)
  assert.equal((await maker.state()).me, null)
  assert.deepEqual((await guest.state()).counts, { checklist: { favorites: 1, downloads: 0 } })
  for (const table of ['submissions', 'published', 'downloads']) assert.equal(await base.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n'), 0, table)
})

test('GitHub 아이디가 바뀌면 다시 승인받을 때까지 내려 둔다', async () => {
  const { maker, admin, guest } = await people()
  const approve = async (id: string) => (await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })).status
  const id = await submitted(maker)
  await approve(id)
  const rename = (login: string) => base.DB.prepare('UPDATE users SET github_login = ? WHERE id = -1').bind(login).run()
  const shown = async () => (await guest.read<Published[]>('/api/apps')).length
  await rename('Test-Maker')
  assert.equal(await shown(), 1)
  await rename('new-name')
  assert.equal(await shown(), 0)
  assert.equal((await guest.send('POST', `/api/downloads/${id}`)).status, 404)
  assert.equal((await maker.read<Mine>('/api/mine')).apps[0].hidden, true)
  const moved = form({ source: 'https://github.com/new-name/steps', installs: [{ ...DRAFT.installs[0], url: 'https://github.com/new-name/steps/releases/tag/v1' }] })
  assert.equal((await maker.write('PUT', `/api/submissions/${id}`, form())).status, 400)
  assert.equal((await maker.write('PUT', `/api/submissions/${id}`, moved)).status, 201)
  // 검토하는 사이에 또 바뀌면 승인되지 않고 신청은 남는다.
  await rename('other-name')
  assert.equal(await approve(id), 409)
  assert.equal((await maker.read<Mine>('/api/mine')).submissions.length, 1)
  await rename('new-name')
  assert.equal(await approve(id), 204)
  assert.equal((await guest.read<Published[]>('/api/apps'))[0].login, 'new-name')
})

test('같은 아이디를 넘겨받은 사람이 GitHub를 연결하면 예전 주인의 앱을 내린다', async () => {
  const { maker, admin, guest } = await people()
  const id = await submitted(maker)
  await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })
  fakeGithub({ id: 77, login: 'Test-maker' })
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (77, 'next', 77, 'before')").run()
  const next = browser(SITE, GITHUB)
  await next.send('GET', `/api/callback?code=abc&state=${(await start(next)).get('state')}`)
  assert.deepEqual(await guest.read('/api/apps'), [])
  assert.deepEqual((await next.read<Mine>('/api/mine')).apps, [])
  assert.equal((await maker.state()).me?.github, null)
})

test('다시 보낸 신청은 하나로 남고, 고친 신청만 취소하면 공개본은 그대로다', async () => {
  const { maker, admin, guest } = await people()
  const body = { ...form(), key: 'same' }
  const id = await submitted(maker, body)
  assert.equal(await submitted(maker, body), id)
  assert.equal((await maker.read<Mine>('/api/mine')).submissions.length, 1)
  await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })
  await maker.write('PUT', `/api/submissions/${id}`, form({}, { glasses: png(576, 288, 200), phone: '' }))
  assert.deepEqual((await review(admin, id)).images, { glasses: true, phone: true })
  await maker.send('DELETE', `/api/submissions/${id}`)
  const [app] = await guest.read<Published[]>('/api/apps')
  assert.deepEqual([app.id, app.phone], [id, true])
})

// 회원 관리, 신고, 기록

async function approved() {
  const { maker, admin, guest } = await people()
  const id = await submitted(maker)
  await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: true })
  return { maker, admin, guest, id }
}

test('회원, 신고, 기록은 관리자만 본다', async () => {
  const { maker, guest } = await people()
  for (const path of ['/api/members', '/api/reports', '/api/log']) {
    assert.equal((await guest.send('GET', path)).status, 401)
    assert.equal((await maker.send('GET', path)).status, 403)
  }
  assert.equal((await maker.write('POST', '/api/members/-2', { ban: true, reason: '이유' })).status, 403)
  assert.equal((await maker.write('PUT', '/api/reports/checklist', { status: 'done' })).status, 403)
})

test('정지하면 앱이 숨고 쓰기가 막히며, 계정을 지우고 다시 와도 그대로다', async () => {
  const { maker, admin, guest, id } = await approved()
  const [app] = await guest.read<Published[]>('/api/apps')
  assert.ok(app.updated)
  const picture = `/api/images/${id}/glasses?rev=${app.rev}`
  assert.equal((await guest.send('GET', picture)).status, 200)
  assert.equal((await admin.write('POST', '/api/members/-1', { ban: true, reason: ' ' })).status, 400)
  assert.equal((await admin.write('POST', '/api/members/-2', { ban: true, reason: '이유' })).status, 400)
  assert.equal((await admin.write('POST', '/api/members/999', { ban: true, reason: '이유' })).status, 404)
  assert.equal((await admin.write('POST', '/api/members/-1', { ban: true, reason: '도배' })).status, 204)

  assert.equal((await maker.state()).me?.banned, '도배')
  assert.deepEqual(await guest.read('/api/apps'), [])
  assert.equal((await guest.send('GET', picture)).status, 404)
  assert.equal((await maker.write('POST', '/api/submissions', form())).status, 403)
  assert.equal((await maker.write('PUT', `/api/submissions/${id}`, form())).status, 403)
  assert.equal((await maker.send('PUT', '/api/favorites/checklist')).status, 403)
  assert.equal((await maker.write('POST', '/api/reports/checklist', { reason: '그 밖의 문제' })).status, 403)

  assert.equal((await maker.send('DELETE', '/api/me')).status, 204)
  await maker.send('GET', '/api/login')
  assert.equal((await maker.state()).me?.banned, '도배')
  const { list } = await admin.read<Members>('/api/members?q=maker')
  assert.equal(list.length, 1)
  assert.equal(list[0].banned, '도배')

  assert.equal((await admin.write('POST', '/api/members/-1', { ban: false })).status, 204)
  assert.equal((await maker.write('POST', '/api/submissions', form())).status, 201)
  assert.deepEqual((await admin.read<LogEntry[]>('/api/log')).map((item) => item.action), ['정지 해제', '정지', '승인'])
})

test('정지를 풀면 숨긴 앱이 다시 보이고, 정지 중인 신청은 승인되지 않는다', async () => {
  const { maker, admin, guest, id } = await approved()
  await maker.write('PUT', `/api/submissions/${id}`, form({ changes: ['글자를 키웠습니다'] }))
  const { rev } = await review(admin, id)
  await admin.write('POST', '/api/members/-1', { ban: true, reason: '확인 중' })
  assert.deepEqual(await admin.read('/api/review'), [])
  assert.equal((await admin.state()).pending, 0)
  assert.equal((await admin.write('POST', `/api/review/${id}`, { rev, approve: true })).status, 409)
  await admin.write('POST', '/api/members/-1', { ban: false })
  assert.equal((await guest.read<Published[]>('/api/apps')).length, 1)
  await admin.write('POST', `/api/review/${id}`, { rev, approve: true })
  assert.deepEqual((await guest.read<Published[]>('/api/apps'))[0].data.changes, ['글자를 키웠습니다'])
})

test('신고는 한 번만 받고, 처리하거나 앱을 내리면 기록이 남는다', async () => {
  const { admin, guest, id } = await approved()
  const other = await stranger()
  const report = (path: string, reason = '작동하지 않아요') => other.write('POST', `/api/reports/${path}`, { reason, detail: '안 켜짐' })
  assert.equal((await guest.write('POST', `/api/reports/${id}`, { reason: '작동하지 않아요' })).status, 401)
  assert.equal((await report(id, '아무 말')).status, 400)
  assert.equal((await report('nope')).status, 404)
  assert.equal((await report(id)).status, 204)
  assert.equal((await report(id)).status, 409)
  assert.equal((await report('checklist')).status, 204)
  assert.equal((await admin.state()).reports, 2)
  const list = await admin.read<Report[]>('/api/reports')
  assert.deepEqual(list.map((item) => [item.id, item.builtIn, item.login]), [[id, false, 'other'], ['checklist', true, 'other']])

  assert.equal((await admin.write('PUT', '/api/reports/checklist', { status: 'dismissed' })).status, 204)
  assert.equal((await admin.write('PUT', '/api/reports/checklist', { status: 'done' })).status, 404)
  assert.equal((await report('checklist')).status, 204)

  assert.equal((await admin.send('DELETE', `/api/apps/${id}`)).status, 204)
  assert.deepEqual((await admin.read<Report[]>('/api/reports')).map((item) => item.id), ['checklist'])
  const [last] = await admin.read<LogEntry[]>('/api/log')
  assert.deepEqual([last.action, last.target, last.reason], ['앱 내리기', '걸음 수', '작동하지 않아요'])
})

test('숨긴 앱의 그림은 올린 사람이 고칠 때 다시 받고, 다른 사람은 받지 못한다', async () => {
  const { maker, guest } = await approved()
  const [app] = await guest.read<Published[]>('/api/apps')
  const picture = `/api/images/${app.id}/glasses?rev=${app.rev}`
  await base.DB.prepare("UPDATE users SET github_login = 'renamed' WHERE id = -1").run()
  assert.equal((await guest.send('GET', picture)).status, 404)
  const own = await maker.send('GET', picture)
  assert.deepEqual([own.status, own.headers.get('Cache-Control')], [200, 'no-store'])
})

test('처음 올린 앱을 돌려보내도 기록에는 앱 이름이 남는다', async () => {
  const { maker, admin } = await people()
  const id = await submitted(maker)
  await admin.write('POST', `/api/review/${id}`, { rev: (await review(admin, id)).rev, approve: false, reason: '설명 부족' })
  const [last] = await admin.read<LogEntry[]>('/api/log')
  assert.deepEqual([last.action, last.target, last.reason], ['돌려보냄', '걸음 수', '설명 부족'])
})

async function signIn(as = '') {
  const page = browser()
  await page.send('GET', `/api/login${as}`)
  return page
}

test('리뷰는 한 사람이 앱마다 하나이고, 로그인하지 않아도 읽는다', async () => {
  const guest = browser()
  assert.equal((await guest.write('PUT', '/api/ratings/checklist', { stars: 5 })).status, 401)
  const page = await signIn()
  for (const stars of [0, 6, 2.5, '5', undefined]) assert.equal((await page.write('PUT', '/api/ratings/checklist', { stars })).status, 400, String(stars))
  assert.equal((await page.write('PUT', '/api/ratings/no-such-app', { stars: 5 })).status, 404)
  assert.equal((await page.write('PUT', '/api/ratings/checklist', { stars: 2, body: '처음' })).status, 204)
  assert.equal((await page.write('PUT', '/api/ratings/checklist', { stars: 4, body: '  고침  ' })).status, 204)
  const seen = await guest.read<Ratings>('/api/ratings/checklist')
  assert.deepEqual(seen.list.map(({ login, stars, body, mine }) => [login, stars, body, mine]), [['test-maker', 4, '고침', false]])
  assert.equal(seen.write, false)
  assert.deepEqual((await guest.state()).stars, { checklist: { n: 1, average: 4 } })
})

test('처음부터 있던 앱의 만든 사람인 관리자는 별점을 주지 못하고, 남의 리뷰는 지울 수 있다', async () => {
  const page = await signIn()
  const admin = await signIn('?as=admin')
  assert.equal((await admin.write('PUT', '/api/ratings/checklist', { stars: 5 })).status, 403)
  await page.write('PUT', '/api/ratings/checklist', { stars: 1, body: '별로' })
  assert.equal((await admin.send('DELETE', '/api/ratings/checklist')).status, 404)
  const { list } = await admin.read<Ratings>('/api/ratings/checklist')
  assert.equal((await page.send('DELETE', `/api/comments/${list[0].id}`)).status, 403)
  assert.equal((await admin.send('DELETE', `/api/comments/${list[0].id}`)).status, 204)
  assert.deepEqual((await page.state()).stars, {})
  const [entry] = await admin.read<LogEntry[]>('/api/log')
  assert.equal(entry.action, '리뷰 삭제')
  assert.ok(!JSON.stringify(entry).includes('별로'))
})

test('내 리뷰는 지울 수 있고, 정지하면 목록과 평균에서 빠지며, 계정을 지우면 사라진다', async () => {
  const page = await signIn()
  const admin = await signIn('?as=admin')
  await page.write('PUT', '/api/ratings/checklist', { stars: 3 })
  assert.equal((await page.send('DELETE', '/api/ratings/checklist')).status, 204)
  await page.write('PUT', '/api/ratings/checklist', { stars: 3 })
  await admin.write('POST', '/api/members/-1', { ban: true, reason: '광고' })
  assert.deepEqual((await page.state()).stars, {})
  assert.deepEqual((await page.read<Ratings>('/api/ratings/checklist')).list, [])
  assert.equal((await page.write('PUT', '/api/ratings/checklist', { stars: 5 })).status, 403)
  assert.equal((await page.write('POST', '/api/feedback', { kind: '그 밖의 의견', body: '안녕' })).status, 403)
  await page.send('DELETE', '/api/me')
  assert.equal(await base.DB.prepare('SELECT COUNT(*) AS n FROM ratings').first('n'), 0)
})

test('의견은 본인과 관리자만 보고, 관리자만 답한다', async () => {
  const page = await signIn()
  const admin = await signIn('?as=admin')
  assert.equal((await browser().send('GET', '/api/feedback')).status, 401)
  assert.equal((await page.write('POST', '/api/feedback', { kind: '아무거나', body: '글' })).status, 400)
  assert.equal((await page.write('POST', '/api/feedback', { kind: '잘 안 돼요', body: ' ' })).status, 400)
  for (let i = 0; i < 5; i++) assert.equal((await page.write('POST', '/api/feedback', { kind: '잘 안 돼요', body: `글 ${i}` })).status, 204)
  assert.equal((await page.write('POST', '/api/feedback', { kind: '잘 안 돼요', body: '여섯 번째' })).status, 409)
  assert.equal((await admin.state()).feedback, 5)
  assert.equal((await page.state()).feedback, 0)
  const [first] = await admin.read<Feedback[]>('/api/feedback?all')
  assert.equal((await page.write('PUT', `/api/feedback/${first.id}`, { reply: '내가 답' })).status, 403)
  assert.equal((await admin.write('PUT', `/api/feedback/${first.id}`, { reply: '고칠게요' })).status, 204)
  assert.equal((await page.read<Feedback[]>('/api/feedback')).find((item) => item.id === first.id)!.reply, '고칠게요')
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (9, 'other', 9, 'other')").run()
  await base.DB.prepare("INSERT INTO feedback (user_id, kind, body, at) VALUES (9, '그 밖의 의견', '남의 글', 1)").run()
  assert.equal((await page.read<Feedback[]>('/api/feedback')).length, 5)
  assert.equal((await page.read<Feedback[]>('/api/feedback?all')).length, 5)
  assert.equal((await admin.read<Feedback[]>('/api/feedback')).length, 0)
  assert.equal((await admin.read<Feedback[]>('/api/feedback?all')).length, 6)
})

test('올린 앱은 올린 사람이 별점을 주지 못하고, 내리면 리뷰도 지워진다', async () => {
  await base.DB.batch([
    base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (-1, 'test-maker', -1, 'test-maker')"),
    base.DB.prepare("INSERT INTO published (app_id, user_id, login, rev, data, glasses) VALUES ('umine', -1, 'test-maker', 'r', '{\"name\":\"내 앱\"}', '')"),
    base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (9, 'other', 9, 'other')"),
    base.DB.prepare("INSERT INTO ratings (app_id, user_id, stars, at) VALUES ('umine', 9, 5, 1)"),
  ])
  const page = await signIn()
  assert.equal((await page.write('PUT', '/api/ratings/umine', { stars: 5 })).status, 403)
  assert.equal((await page.send('DELETE', '/api/apps/umine')).status, 204)
  assert.equal(await base.DB.prepare('SELECT COUNT(*) AS n FROM ratings').first('n'), 0)
})

const APP = "INSERT INTO published (app_id, user_id, login, rev, data, glasses) VALUES (?, ?, ?, 'r', '{\"name\":\"앱\"}', '')"
const maker = (id: number, login: string) => [base.DB.prepare('INSERT INTO users (id, login, github_id, github_login) VALUES (?1, ?2, ?1, ?2)').bind(id, login), base.DB.prepare(APP).bind(`u${id}`, id, login)]
const check = (hour = 0) => worker.scheduled({ scheduledTime: hour * 3_600_000 } as ScheduledController, { ...base, ...GITHUB })
const logins = async () => (await base.DB.prepare('SELECT github_login AS login FROM users ORDER BY id').all<{ login: string }>()).results.map((row) => row.login)
const listed = async () => (await browser().read<Published[]>('/api/apps')).map((app) => app.id).sort()

/** 번호마다 정한 답을 주는 GitHub */
function accounts(answers: Record<number, string | number>) {
  const asked: number[] = []
  globalThis.fetch = async (input, init) => {
    const id = Number(String(input).split('/').at(-1))
    assert.match(String(input), /^https:\/\/api\.github\.com\/user\/\d+$/)
    assert.equal(new Headers(init?.headers).get('Authorization'), `Basic ${btoa('id:secret')}`)
    asked.push(id)
    const answer = answers[id] ?? `user${id}`
    return typeof answer === 'number' ? new Response('', { status: answer }) : Response.json({ login: answer })
  }
  return asked
}

test('아이디를 바꿨거나 없어진 사람의 앱은 로그인하지 않아도 내려 둔다', async () => {
  await base.DB.batch([...maker(1, 'user1'), ...maker(2, 'old-name'), ...maker(3, 'gone'), ...maker(4, 'Same')])
  accounts({ 2: 'new-name', 3: 404, 4: 'same' })
  await check()
  assert.deepEqual(await logins(), ['user1', 'new-name', '', 'Same'])
  assert.deepEqual(await listed(), ['u1', 'u4'])
  const { results } = await base.DB.prepare('SELECT action, target FROM log ORDER BY id').all()
  assert.deepEqual(results, [{ action: 'GitHub 아이디 바뀜', target: 'old-name' }, { action: 'GitHub 계정 없어짐', target: 'gone' }])
})

test('GitHub가 답하지 못하면 아무것도 바꾸지 않는다', async () => {
  await base.DB.batch([...maker(1, 'a'), ...maker(2, 'b')])
  for (const status of [403, 429, 500]) {
    const asked = accounts({ 1: status, 2: status })
    await check()
    assert.deepEqual(asked, [1], String(status))
  }
  assert.deepEqual(await logins(), ['a', 'b'])
})

test('사람이 많으면 시간마다 이어서 확인해 모두 돈다', async () => {
  const ids = Array.from({ length: PER_RUN + 5 }, (_, i) => i + 1)
  await base.DB.batch(ids.flatMap((id) => maker(id, `user${id}`)))
  const seen = new Set<number>()
  for (const hour of [0, 1]) {
    const asked = accounts({})
    await check(hour)
    assert.equal(asked.length, PER_RUN)
    asked.forEach((id) => seen.add(id))
  }
  assert.equal(seen.size, ids.length)
})

test('승인을 기다리는 동안 아이디를 바꾸면 승인되지 않는다', async () => {
  await base.DB.batch([
    base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (5, 'before', 5, 'before')"),
    base.DB.prepare("INSERT INTO submissions (app_id, user_id, login, rev, data, glasses) VALUES ('unew', 5, 'before', 'r', '{}', '')"),
  ])
  accounts({ 5: 'after' })
  await check()
  const admin = await signIn('?as=admin')
  assert.equal((await admin.write('POST', '/api/review/unew', { rev: 'r', approve: true })).status, 409)
  assert.deepEqual(await listed(), [])
})

test('내 활동에는 내 리뷰만 나오고, 볼 수 없게 된 앱의 리뷰도 지울 수 있다', async () => {
  const page = await signIn()
  await base.DB.batch([
    base.DB.prepare("INSERT INTO users (id, login) VALUES (7, 'other')"),
    base.DB.prepare("INSERT INTO ratings (app_id, user_id, stars, body, at) VALUES ('checklist', 7, 1, '남의 글', 1), ('gone-app', -1, 3, '사라진 앱', 2)"),
  ])
  await page.write('PUT', '/api/ratings/trip-plan', { stars: 5, body: '내 글' })
  const { reviews } = await page.read<Mine>('/api/mine')
  assert.deepEqual(reviews.map(({ app, name, body }) => [app, name, body]), [['trip-plan', '여행 일정', '내 글'], ['gone-app', null, '사라진 앱']])
  assert.equal((await page.send('DELETE', '/api/ratings/gone-app')).status, 204)
})

test('로그인한 뒤 화면 안의 위치로 돌아간다', async () => {
  assert.equal(safeBack('/app?id=checklist#ratings', SITE), '/app?id=checklist#ratings')
  assert.equal(safeBack('//evil.example/#x', SITE), '/')
  const response = await browser().send('GET', '/api/login?back=' + encodeURIComponent('/app?id=checklist#ratings'))
  assert.equal(response.headers.get('Location'), '/app?id=checklist#ratings')
})

test('올린 앱이 숨으면 내 활동에서 이름이 빠지고, 즐겨찾기와 리뷰는 지울 수 있다', async () => {
  await base.DB.batch(maker(9, 'other'))
  const page = await signIn()
  assert.equal((await page.write('PUT', '/api/favorites/u9', undefined)).status, 204)
  assert.equal((await page.write('PUT', '/api/ratings/u9', { stars: 4 })).status, 204)
  assert.deepEqual((await page.read<Mine>('/api/mine')).reviews.map((one) => one.name), ['앱'])
  await base.DB.prepare("UPDATE users SET github_login = 'renamed' WHERE id = 9").run()
  assert.deepEqual((await page.read<Mine>('/api/mine')).reviews.map((one) => one.name), [null])
  assert.equal((await page.send('DELETE', '/api/favorites/u9')).status, 204)
  assert.equal((await page.send('DELETE', '/api/ratings/u9')).status, 204)
  assert.deepEqual((await page.state()).favorites, [])
})

test('초대는 처음부터 있던 베타 앱에만 로그인한 사람이 요청한다', async () => {
  const body = { email: ' me@example.com ' }
  assert.equal((await browser().write('POST', '/api/invites/checklist', body)).status, 401)
  await base.DB.batch(maker(9, 'other'))
  const page = await signIn()
  for (const id of ['meeting-notes', 'u9', 'no-such-app']) assert.equal((await page.write('POST', `/api/invites/${id}`, body)).status, 404, id)
  for (const email of ['', 'a@b', 'a b@c.de', 'a@c.de,x@y.kr', '<a@c.de>', `${'a'.repeat(250)}@c.de`, 5]) assert.equal((await page.write('POST', '/api/invites/checklist', { email })).status, 400, String(email))
  assert.equal((await page.write('POST', '/api/invites/checklist', body)).status, 204)
  assert.equal((await page.send('GET', '/api/invites')).status, 403)
  assert.equal((await page.write('PUT', '/api/invites/1', { sent: true })).status, 403)
  assert.deepEqual((await page.state()).invites, { checklist: 'waiting' })
  assert.equal((await page.state()).invited, 0)
  await base.DB.prepare("INSERT INTO bans (user_id, login, reason, at) VALUES (-1, 'test-maker', '사유', 1)").run()
  assert.equal((await page.write('POST', '/api/invites/trip-plan', body)).status, 403)
  const admin = await signIn('?as=admin')
  assert.deepEqual(await admin.read<InviteRequest[]>('/api/invites'), [])
  assert.equal((await admin.state()).invited, 0)
})

test('초대를 처리하면 이메일이 지워지고, 옛 번호로는 새 요청을 건드리지 못한다', async () => {
  const page = await signIn()
  const admin = await signIn('?as=admin')
  const ask = (email: string) => page.write('POST', '/api/invites/checklist', { email })
  const waiting = () => admin.read<InviteRequest[]>('/api/invites')
  const stored = () => base.DB.prepare('SELECT email, status FROM invites').all().then((found) => found.results)
  await ask('old@example.com')
  const [old] = await waiting()
  await ask('new@example.com')
  assert.equal((await admin.write('PUT', `/api/invites/${old.id}`, { sent: true })).status, 404)
  const [next] = await waiting()
  assert.deepEqual([next.name, next.login, next.email], ['챙길 것 확인', 'test-maker', 'new@example.com'])
  assert.equal((await admin.state()).invited, 1)
  assert.ok(!JSON.stringify(await admin.state()).includes('example.com'))
  assert.equal((await admin.write('PUT', `/api/invites/${next.id}`, { sent: true })).status, 204)
  assert.deepEqual(await stored(), [{ email: '', status: 'sent' }])
  assert.deepEqual((await page.state()).invites, { checklist: 'sent' })
  assert.ok(!JSON.stringify(await admin.read<LogEntry[]>('/api/log')).includes('example.com'))
  await ask('again@example.com')
  assert.equal((await page.send('DELETE', '/api/invites/checklist')).status, 204)
  assert.deepEqual(await stored(), [])
  await ask('bye@example.com')
  assert.equal((await page.send('DELETE', '/api/me')).status, 204)
  assert.deepEqual(await stored(), [])
})

// 패스키

const b64 = (value: ArrayBuffer | Uint8Array | string) => Buffer.from(value as Uint8Array).toString('base64url')
const sha = async (data: Uint8Array | string) => new Uint8Array(await crypto.subtle.digest('SHA-256', Buffer.from(data)))
/** DER 모양의 서명. 진짜 인증기처럼 보낸다. */
function der(raw: Uint8Array) {
  const part = (bytes: Uint8Array) => {
    let value = Buffer.from(bytes)
    while (value.length > 1 && value[0] === 0) value = value.subarray(1)
    if (value[0] & 0x80) value = Buffer.concat([Buffer.from([0]), value])
    return Buffer.concat([Buffer.from([2, value.length]), value])
  }
  const body = Buffer.concat([part(raw.slice(0, 32)), part(raw.slice(32))])
  return Buffer.concat([Buffer.from([0x30, body.length]), body])
}

/** 진짜 키로 서명하는 가짜 기기 */
async function device() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const id = Buffer.from(crypto.getRandomValues(new Uint8Array(16)))
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  const auth = async (flags: number, extra = Buffer.alloc(0)) => Buffer.concat([await sha(new URL(SITE).hostname), Buffer.from([flags, 0, 0, 0, 0]), extra])
  return {
    async created(challenge: string) {
      const attested = Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id])
      return { id: b64(id), publicKey: b64(await crypto.subtle.exportKey('spki', pair.publicKey)), alg: -7, authData: b64(await auth(0x45, attested)), clientData: b64(client('webauthn.create', challenge, SITE)) }
    },
    async used(challenge: string, { from = SITE, flags = 0x05 } = {}) {
      const data = client('webauthn.get', challenge, from)
      const authData = await auth(flags)
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, Buffer.concat([authData, await sha(data)]))
      return { id: b64(id), authData: b64(authData), clientData: b64(data), signature: b64(der(new Uint8Array(signature))) }
    },
  }
}

type Browser = ReturnType<typeof browser>
type Device = Awaited<ReturnType<typeof device>>
const options = async (page: Browser, path: string, body: unknown = {}) => ((await (await page.write('POST', `/api/passkey/${path}`, body)).json()) as { challenge: string }).challenge
const signUp = async (page: Browser, name: string, key: Device) => (await page.write('POST', '/api/passkey/register', await key.created(await options(page, 'register/options', { name })))).status
const enter = async (page: Browser, key: Device) => (await page.write('POST', '/api/passkey/login', await key.used(await options(page, 'login/options')))).status
const visit = () => browser(SITE, GITHUB)

test('패스키로 계정을 만들고, 다른 브라우저에서 다시 들어온다', async () => {
  const key = await device()
  const page = visit()
  assert.equal(await signUp(page, '새사람', key), 204)
  assert.deepEqual((await page.state()).me, { login: '새사람', github: null, admin: false, banned: null })
  const again = visit()
  assert.equal(await enter(again, key), 204)
  assert.equal((await again.state()).me?.login, '새사람')
  // 처음 보는 키는 들어올 수 없다.
  assert.equal(await enter(visit(), await device()), 404)
  // GitHub를 연결하지 않으면 앱을 올릴 수 없다.
  assert.equal((await again.write('POST', '/api/submissions', form())).status, 403)
  // 계정을 지우면 패스키도 함께 지워진다.
  assert.equal((await again.send('DELETE', '/api/me')).status, 204)
  assert.equal(await enter(visit(), key), 404)
})

test('다시 보낸 값, 지난 값, 다른 곳의 값, 본인 확인이 없는 패스키는 받지 않는다', async () => {
  const key = await device()
  await signUp(visit(), 'someone', key)
  const guest = visit()
  const sent = await key.used(await options(guest, 'login/options'))
  assert.equal((await guest.write('POST', '/api/passkey/login', sent)).status, 204)
  const other = visit()
  assert.equal((await other.write('POST', '/api/passkey/login', sent)).status, 400)
  const tries: [string, (challenge: string) => Promise<unknown>][] = [
    ['다른 곳', (challenge) => key.used(challenge, { from: 'https://evil.example' })],
    ['본인 확인 없음', (challenge) => key.used(challenge, { flags: 0x01 })],
    ['틀린 서명', async (challenge) => ({ ...(await key.used(challenge)), signature: (await key.used('x')).signature })],
    ['꾸민 값', () => key.used('made-up')],
  ]
  for (const [what, make] of tries) assert.equal((await other.write('POST', '/api/passkey/login', await make(await options(other, 'login/options')))).status, 400, what)
  const old = await options(other, 'login/options')
  await base.DB.prepare('UPDATE challenges SET expires_at = 0').run()
  assert.equal((await other.write('POST', '/api/passkey/login', await key.used(old))).status, 400)
  assert.equal((await other.state()).me, null)
  // 다른 사이트에서 보낸 요청은 막는다.
  assert.equal((await other.send('POST', '/api/passkey/login/options', { Origin: 'https://evil.example' })).status, 403)
})

test('쓰는 닉네임, 남의 GitHub 아이디, 정지된 이름으로는 만들 수 없다', async () => {
  await base.DB.batch([
    base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, 'Taken', 7, 'octo')"),
    base.DB.prepare("INSERT INTO bans (user_id, login, reason, at) VALUES (8, 'banned', '광고', 1)"),
  ])
  for (const name of ['taken', 'OCTO', 'Banned', 'a', '빈 칸', '<b>']) {
    const { status } = await visit().write('POST', '/api/passkey/register/options', { name })
    assert.ok([400, 409].includes(status), name)
  }
  // 같은 이름을 두 곳에서 동시에 만들면 하나만 된다.
  const [first, second] = [visit(), visit()]
  const [one, two] = [await device(), await device()]
  const asked = [await options(first, 'register/options', { name: 'same' }), await options(second, 'register/options', { name: 'SAME' })]
  assert.equal((await first.write('POST', '/api/passkey/register', await one.created(asked[0]))).status, 204)
  assert.equal((await second.write('POST', '/api/passkey/register', await two.created(asked[1]))).status, 409)
})

test('GitHub로 가입한 관리자는 패스키를 더해도 관리자다', async () => {
  fakeGithub()
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, 'someone', 7, 'someone')").run()
  const extra = { ...GITHUB, ADMIN_ID: '7' }
  const page = browser(SITE, extra)
  await page.send('GET', `/api/callback?code=abc&state=${(await start(page)).get('state')}`)
  const key = await device()
  assert.equal((await page.write('POST', '/api/passkey/register', await key.created(await options(page, 'register/options')))).status, 204)
  const again = browser(SITE, extra)
  assert.equal(await enter(again, key), 204)
  assert.deepEqual((await again.state()).me, { login: 'someone', github: 'someone', admin: true, banned: null })
  // 로그아웃한 사이에는 그 계정에 패스키를 더할 수 없다.
  const asked = await options(page, 'register/options')
  await page.write('POST', '/api/logout', undefined)
  assert.equal((await page.write('POST', '/api/passkey/register', await (await device()).created(asked))).status, 401)
})

test('GitHub는 가입한 계정에만 들어가고, 연결은 겹치거나 정지된 것을 받지 않는다', async () => {
  fakeGithub()
  const callback = async (page: Browser) => (await page.send('GET', `/api/callback?code=abc&state=${(await start(page)).get('state')}`)).headers.get('Location')
  assert.equal(await callback(visit()), '/app?id=checklist&login=unknown')

  const page = visit()
  await signUp(page, 'fresh', await device())
  await base.DB.prepare("INSERT INTO bans (user_id, login, reason, at, github_id) VALUES (7, 'someone', '광고', 1, 7)").run()
  assert.equal(await callback(page), '/app?id=checklist&login=banned')
  await base.DB.batch([base.DB.prepare('DELETE FROM bans'), base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, 'someone', 7, 'someone')")])
  assert.equal(await callback(page), '/app?id=checklist&login=taken')
  assert.equal((await page.state()).me?.github, null)
  await base.DB.prepare('DELETE FROM users WHERE id = 7').run()
  assert.equal(await callback(page), '/app?id=checklist')
  assert.deepEqual((await page.state()).me, { login: 'fresh', github: 'someone', admin: false, banned: null })
})

test('마이그레이션은 GitHub로 가입한 계정의 앱과 정지를 그대로 둔다', () => {
  const old = mkdtempSync(join(tmpdir(), 'app-gallery-old-'))
  const run = (...args: string[]) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--persist-to', old, '--json', ...args], { stdio: 'pipe', encoding: 'utf8' })
  try {
    for (const name of readdirSync('migrations').sort().filter((name) => name < '0006')) run('--file', `migrations/${name}`)
    run('--command', "INSERT INTO users (id, login) VALUES (5, 'maker'); INSERT INTO published (app_id, user_id, login, rev, data, glasses) VALUES ('u', 5, 'maker', 'r', '{}', ''); INSERT INTO bans (user_id, login, reason, at) VALUES (6, 'bad', 'x', 1)")
    run('--file', 'migrations/0006_passkeys.sql')
    const rows = (sql: string) => JSON.parse(run('--command', sql))[0].results
    assert.equal(rows('SELECT COUNT(*) AS n FROM published JOIN users ON users.id = user_id AND users.github_login = published.login')[0].n, 1)
    assert.equal(rows('SELECT github_id FROM bans')[0].github_id, 6)
  } finally {
    rmSync(old, { recursive: true, force: true })
  }
})

test('관리자는 닉네임과 다른 GitHub 아이디로도 회원을 찾는다', async () => {
  await base.DB.prepare("INSERT INTO users (id, login, github_id, github_login) VALUES (7, '별명', 7, 'octo')").run()
  const admin = await signIn('?as=admin')
  for (const q of ['별명', 'OCT']) assert.deepEqual((await admin.read<Members>(`/api/members?q=${encodeURIComponent(q)}`)).list.map((one) => [one.login, one.github]), [['별명', 'octo']], q)
})

const PROOF = 'a'.repeat(43)
const OTHER = 'b'.repeat(43)
const join_ = (page: ReturnType<typeof browser>, name: string, proof = PROOF) => page.write('POST', '/api/password/signup', { name, proof })
const enterWith = (page: ReturnType<typeof browser>, name: string, proof = PROOF) => page.write('POST', '/api/password/login', { name, proof })

test('닉네임과 비밀번호로 가입하고 들어온다. 저장한 값은 보낸 값이 아니다', async () => {
  const page = browser(SITE, {})
  assert.equal((await join_(page, '가나다')).status, 204)
  assert.equal((await page.state()).me?.login, '가나다')
  const stored = await base.DB.prepare("SELECT password FROM users WHERE login = '가나다'").first<string>('password')
  assert.ok(stored && !stored.includes(PROOF))
  // 자모가 풀린 글자(NFD)로 적어도 같은 닉네임이다.
  const other = browser(SITE, {})
  assert.equal((await enterWith(other, '가나다'.normalize('NFD'))).status, 204)
  assert.equal((await join_(browser(SITE, {}), '가나다'.normalize('NFD'))).status, 409)
})

test('틀린 비밀번호, 없는 닉네임, 비밀번호 없는 계정은 같은 답을 받는다', async () => {
  await join_(browser(), 'Maker')
  await base.DB.prepare("INSERT INTO users (id, login) VALUES (5, 'keyonly')").run()
  const answers = []
  for (const [name, proof] of [['maker', OTHER], ['nobody', PROOF], ['keyonly', PROOF]]) {
    const response = await enterWith(browser(), name, proof)
    assert.equal(response.status, 400)
    answers.push(((await response.json()) as { error: string }).error)
  }
  assert.equal(new Set(answers).size, 1)
  assert.equal((await enterWith(browser(), 'MAKER')).status, 204)
  assert.equal((await join_(browser(), 'maker')).status, 409)
  assert.equal((await join_(browser(), 'short', 'x')).status, 400)
})

test('비밀번호 시도가 잦으면 받지 않는다', async () => {
  authAllowed = false
  assert.equal((await join_(browser(), 'slow')).status, 429)
  assert.equal((await enterWith(browser(), 'slow')).status, 429)
})

test('비밀번호를 바꾸려면 지금 것이 맞아야 하고, 다른 기기의 로그인은 끊긴다', async () => {
  const [first, second] = [browser(), browser()]
  await join_(first, 'changer')
  await enterWith(second, 'changer')
  assert.equal((await browser().write('POST', '/api/password', { proof: OTHER })).status, 401)
  assert.equal((await first.write('POST', '/api/password', { proof: OTHER })).status, 400)
  assert.equal((await first.write('POST', '/api/password', { proof: OTHER, current: PROOF })).status, 204)
  assert.equal((await first.state()).me?.login, 'changer')
  assert.equal((await second.state()).me, null)
  assert.equal((await enterWith(browser(), 'changer')).status, 400)
  assert.equal((await enterWith(browser(), 'changer', OTHER)).status, 204)
})

test('비밀번호가 없던 계정은 처음 정할 때 지금 것을 묻지 않고, 정한 뒤에는 그것으로 들어온다', async () => {
  const page = browser()
  await page.send('GET', '/api/login')
  assert.equal((await page.write('POST', '/api/password', { proof: PROOF })).status, 204)
  assert.equal((await enterWith(browser(), 'test-maker')).status, 204)
})
