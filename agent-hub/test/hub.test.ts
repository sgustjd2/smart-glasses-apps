import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { type Agent, childEnv, customAgent, localAgents, missingAgents, runCommand } from '../local/agents.ts'
import { createHub } from '../local/hub.ts'
import { createApp, withCustom } from '../local/server.ts'
import { answerVoice, route, spoken } from '../local/voice.ts'
import { pagesOf } from '../src/text.ts'
import type { Board } from '../src/types.ts'
import { follow, glassesView, LATEST, move } from '../src/view.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TOKEN = 'test-token-test-token-test-token'
function fake(ms = 0, id = 'hermes', names = ['헤르메스']) {
  const prompts: string[] = []
  const agent: Agent = { id, name: id, names, ask: async (p) => { prompts.push(p); if (ms) await wait(ms); return { text: `답${prompts.length}` } } }
  return { agent, prompts }
}
async function serve(hub: ReturnType<typeof createHub>, token = TOKEN) {
  const app = createApp(hub, token)
  await new Promise<void>((r) => app.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(app.address() as AddressInfo).port}`, close: () => app.close() }
}
const voice = (url: string, text: string, path = '/v1/chat/completions', token = TOKEN) => fetch(url + path, {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'EvenCore/1.0' },
  body: JSON.stringify({ model: 'openclaw', messages: [{ role: 'user', content: text }] }),
})
const contentOf = async (r: Response) => (await r.json()).choices[0].message.content

test('같은 음성 요청이 5ms 사이로 두 번 와도 한 번만 맡긴다', async () => {
  for (const ms of [0, 60]) {
    const { agent, prompts } = fake(ms)
    const s = await serve(createHub([agent]))
    const first = voice(s.url, '안녕')
    await wait(5)
    const second = voice(s.url, '안녕')
    assert.deepEqual([await contentOf(await first), await contentOf(await second)], ['답1', '답1'])
    assert.equal(prompts.length, 1)
    s.close()
  }
})

test('시간이 지난 같은 질문은 새로 묻고 지난 대화를 함께 넘긴다', async () => {
  const { agent, prompts } = fake()
  let now = 1_000_000
  const hub = createHub([agent], { now: () => now })
  await hub.wait(hub.ask('hermes', '날씨'), 1000)
  now += 20_000
  await hub.wait(hub.ask('hermes', '날씨'), 1000)
  assert.equal(prompts.length, 2)
  assert.match(prompts[1], /지난 대화[\s\S]*답1[\s\S]*\[질문\]\n날씨$/)
})

test('느린 일은 먼저 맡겼다고 하고 결과는 나중에 준다', async () => {
  const { agent } = fake(80)
  const hub = createHub([agent])
  assert.equal(await answerVoice(hub, '결과 알려줘'), '아직 맡긴 일이 없어요.')
  assert.match(await answerVoice(hub, '긴 일', undefined, 10), /맡겼어요/)
  assert.match(await answerVoice(hub, '결과 알려줘'), /아직 하는 중/)
  await wait(120)
  assert.equal(await answerVoice(hub, '결과'), '답1')
})

test('나중에 온 소식이나 다른 질문이 있어도 기다리라고 한 일의 결과를 준다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-'))
  const hub = createHub([fake(60).agent, fake(0, 'codex', ['코덱스']).agent], { dir })
  await answerVoice(hub, '긴 일', undefined, 5)
  await hub.wait(hub.ask('codex', '짧은 일'), 1000)
  const file = join(dir, 'inbox', 'Duet.txt')
  writeFileSync(file, '소식')
  utimesSync(file, new Date(), new Date(Date.now() - 5000))
  await wait(100)
  assert.equal(hub.board().jobs[0].from, 'Duet')
  for (const say of ['결과 좀 알려줘', '결과 알려줘']) assert.equal(hub.result()?.question, '긴 일', await answerVoice(hub, say))
  assert.equal(hub.board().jobs.length, 3)
})

test('이상한 요청과 읽을 수 없는 소식 파일에도 서버가 꺼지지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-'))
  const s = await serve(createHub([fake().agent], { dir }))
  if (process.platform !== 'win32') symlinkSync('/없는-파일', join(dir, 'inbox', 'x.txt'))
  const status = await new Promise((r) => request({ host: '127.0.0.1', port: new URL(s.url).port, path: '//' }, (res) => { res.resume(); r(res.statusCode) }).end())
  assert.equal(status, 400)
  assert.equal((await fetch(`${s.url}/%`)).status, 404)
  assert.equal((await fetch(`${s.url}/api/jobs`)).status, 200)
  s.close()
})

test('다시 물어야 하는 서버에는 한 번에 하나씩 묻는다', async () => {
  let current = ''
  const other = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) body += c
    const text = JSON.parse(body).messages[0].content
    if (text !== '결과') current = text
    res.end(JSON.stringify({ choices: [{ message: { content: text === '결과' ? `${current}의 답` : '맡겼어요' } }] }))
  })
  await new Promise<void>((r) => other.listen(0, r))
  const agent = customAgent({ id: 'openbot', name: 'OpenBot', url: `http://127.0.0.1:${(other.address() as AddressInfo).port}`, pending: '맡겼어요', poll: '결과' }, '.', {}, 10)
  const replies = await Promise.all([agent.ask('가'), agent.ask('나')])
  assert.deepEqual(replies.map((r) => r.text), ['가의 답', '나의 답'])
  other.close()
})

test('이름 뒤에 조사가 있을 때만 다른 에이전트로 보낸다', () => {
  const agents = [fake().agent, fake(0, 'codex', ['코덱스']).agent]
  assert.deepEqual([route('코덱스한테 정렬 설명해 줘', agents)].map((r) => [r.agent.id, r.question]), [['codex', '정렬 설명해 줘']])
  assert.equal(route('코덱스 요금 알려줘', agents).agent.id, 'hermes')
})

test('주소로 에이전트를 고르고 토큰이 틀리면 막는다', async () => {
  const codex = fake(0, 'codex', ['코덱스'])
  const s = await serve(createHub([fake().agent, codex.agent]))
  await voice(s.url, '안녕', '/codex/v1/chat/completions')
  assert.equal(codex.prompts.length, 1)
  assert.equal((await voice(s.url, '안녕', '/v1/chat/completions', 'wrong')).status, 401)
  assert.equal((await voice(s.url, '안녕', '/none/v1/chat/completions')).status, 404)
  assert.equal((await voice(s.url, ' ')).status, 400)
  s.close()
  const off = await serve(createHub([fake().agent]), '')
  assert.equal((await voice(off.url, '안녕', '/v1/chat/completions', '')).status, 401)
  off.close()
})

test('다른 웹사이트에서 온 요청은 막는다', async () => {
  const { agent, prompts } = fake()
  const s = await serve(createHub([agent]))
  const post = (headers: Record<string, string>) => fetch(`${s.url}/api/jobs`, { method: 'POST', headers, body: JSON.stringify({ agent: 'hermes', question: '안녕' }) })
  assert.equal((await post({ 'Content-Type': 'text/plain' })).status, 403)
  assert.equal((await post({ 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal(prompts.length, 0)
  assert.equal((await post({ 'Content-Type': 'application/json' })).status, 200)
  s.close()
})

test('하루 한도와 동시 작업 수를 지킨다', async () => {
  const { agent } = fake(30)
  const hub = createHub([agent], { daily: 4 })
  for (const q of ['1', '2', '3']) hub.ask('hermes', q)
  assert.match(await answerVoice(hub, '4'), /세 가지/)
  await wait(60)
  await answerVoice(hub, '4')
  assert.match(await answerVoice(hub, '5'), /4번을 다 썼어요/)
})

test('실패해도 읽을 수 있는 답을 주고 까닭은 기록에만 남긴다', async () => {
  const lines: string[] = []
  const hub = createHub([{ id: 'x', name: 'X', names: [], ask: async () => { throw new Error('비밀 경로') } }], { log: (l) => lines.push(l) })
  assert.match(await answerVoice(hub, '안녕'), /답을 받지 못했습니다/)
  assert.match(lines[0], /비밀 경로/)
})

test('기록은 남고, 꺼질 때 하던 일은 중단으로 바뀐다. 소식 폴더도 읽는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-'))
  createHub([fake(50).agent], { dir }).ask('hermes', '하던 일')
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'jobs.json')).mode & 0o777, 0o600)
  const hub = createHub([fake().agent], { dir })
  assert.equal(hub.result()?.state, 'failed')
  const file = join(dir, 'inbox', 'Duet.txt')
  writeFileSync(file, '회의가 30분 당겨졌습니다')
  utimesSync(file, new Date(), new Date(Date.now() - 5000))
  assert.deepEqual([hub.board().jobs[0].from, hub.board().jobs[0].answer], ['Duet', '회의가 30분 당겨졌습니다'])
  assert.equal(readdirSync(join(dir, 'inbox')).length, 0)
  await wait(60)
})

test('비밀값과 유료 API 키는 에이전트로 넘기지 않는다', async () => {
  assert.deepEqual(childEnv({ PATH: 'a', ANTHROPIC_API_KEY: 'x', OPENAI_API_KEY: 'x', G2_BRIDGE_TOKEN: 'x', CLAUDECODE: '1' }), { PATH: 'a' })
  process.env.ANTHROPIC_API_KEY ??= 'dummy'
  const cwd = mkdtempSync(join(tmpdir(), 'hub-'))
  assert.equal(await runCommand([process.execPath, '-e', 'process.stdin.pipe(process.stdout);process.stdout.write(String(process.env.ANTHROPIC_API_KEY))'], '; $(whoami)', cwd), 'undefined; $(whoami)')
  await assert.rejects(runCommand([process.execPath, '-e', 'setTimeout(()=>{},5000)'], '', cwd, 50), /오래/)
})

test('설정한 다른 서버에 묻고, 기다리라는 답이면 결과를 다시 묻는다', async () => {
  const got: string[] = []
  const other = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) body += c
    got.push(JSON.parse(body).messages[0].content)
    res.end(JSON.stringify({ choices: [{ message: { content: got.length === 1 ? '맡겼어요' : '끝' } }] }))
  })
  await new Promise<void>((r) => other.listen(0, r))
  const agent = customAgent({ id: 'openbot', name: 'OpenBot', url: `http://127.0.0.1:${(other.address() as AddressInfo).port}`, pending: '맡겼어요', poll: '결과' }, '.', {}, 10)
  assert.equal((await agent.ask('안녕')).text, '끝')
  assert.deepEqual(got, ['안녕', '결과'])
  other.close()
  assert.throws(() => customAgent({ id: 'x', name: 'X' }, '.'))
})

test('안경 글은 길이 제한을 지키고 장을 넘긴다', () => {
  assert.equal([...spoken('**가**'.repeat(500))].length, 350)
  const pages = pagesOf('스마트 안경에서 읽는 긴 답입니다. '.repeat(60))
  assert.ok(pages.length > 1 && pages.every((p) => Buffer.byteLength(p) <= 999 && p.split('\n').length <= 4))
  const job = { id: 'a', agent: 'x', from: 'X', question: 'q', state: 'done' as const, answer: '긴 답 '.repeat(400), at: 0, endedAt: 1 }
  const board: Board = { agents: [], voice: true, missing: [], jobs: [job, { ...job, id: 'b' }] }
  const next = move(board, LATEST, 'next')
  assert.deepEqual(next, { id: 'a', page: 1 })
  assert.match(glassesView(board, next, false).status, /^2\//)
  assert.equal(move(board, next, 'tap').id, 'b')
  assert.deepEqual(move(board, { id: 'b', page: 0 }, 'tap'), LATEST)
  const newer: Board = { agents: [], voice: true, missing: [], jobs: [{ ...job, id: 'c' }, ...board.jobs] }
  assert.deepEqual(follow(board, newer, { id: 'b', page: 0 }), LATEST)
  assert.deepEqual(follow(board, newer, next), next)
  assert.deepEqual(follow(board, board, { id: 'b', page: 0 }), { id: 'b', page: 0 })
})

test('새 대화라고 하면 앞에서 한 말을 넘기지 않고 하루 한도도 쓰지 않는다', async () => {
  const [a, b] = [fake(), fake(0, 'codex', ['코덱스'])]
  let now = 1_000_000
  const hub = createHub([a.agent, b.agent], { now: () => now, daily: 4 })
  const say = (text: string, id?: string) => { now += 20_000; return answerVoice(hub, text, id) }
  await say('가', 'hermes')
  await say('나', 'codex')
  assert.match(await say('새 대화.', 'codex'), /새 대화/)
  await say('다', 'hermes')
  await say('라', 'codex')
  assert.match(a.prompts[1], /지난 대화/)
  assert.doesNotMatch(b.prompts[1], /지난 대화/)
  assert.equal(b.prompts.length, 2)
  assert.equal(route('새 대화 주제 추천해 줘', hub.agents).question, '새 대화 주제 추천해 줘')
})

test('제미나이는 전용 키가 있을 때만 붙고, 한도를 넘으면 그렇다고 알린다', async () => {
  assert.deepEqual(localAgents('.', { PATH: '', GEMINI_API_KEY: '다른 곳의 유료 키' }), [])
  const found = localAgents('.', { PATH: '', AGENT_HUB_GEMINI_API_KEY: 'k' })
  assert.deepEqual(found.map((a) => a.id), ['gemini'])
  assert.deepEqual(missingAgents(found).map((a) => a.id), ['claude', 'codex', 'hermes'])
  const mine = fake(0, 'gemini').agent
  assert.deepEqual(withCustom(found, [mine]), [mine])

  const real = globalThis.fetch
  const sent: any[] = []
  let status = 200
  globalThis.fetch = async (url, init) => { sent.push([url, JSON.parse(String(init!.body))]); return Response.json({ choices: [{ message: { content: '서울' } }] }, { status }) }
  try {
    const hub = createHub(found)
    assert.equal(await answerVoice(hub, '제미나이한테 수도 알려줘'), '서울')
    assert.match(sent[0][0], /generativelanguage\.googleapis\.com/)
    assert.match(sent[0][1].messages[0].content, /웹 검색을 할 수 없다[\s\S]*수도 알려줘$/)
    status = 429
    assert.match(await answerVoice(hub, '다른 질문'), /Gemini의 사용 한도/)
  } finally { globalThis.fetch = real }
})

test('화면에 음성 연결 여부는 알리고 토큰은 보내지 않는다', async () => {
  for (const token of [TOKEN, '']) {
    const s = await serve(createHub([fake().agent]), token)
    const body = await (await fetch(`${s.url}/api/jobs`)).text()
    assert.equal(JSON.parse(body).voice, !!token)
    assert.ok(!body.includes(TOKEN))
    s.close()
  }
})
