import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApi } from '../local/api.ts'
import { createApp } from '../local/server.ts'
import { readSegments } from '../local/speech.ts'
import { createStore, scriptOf } from '../local/store.ts'
import { pickModel, splitScript, summarize } from '../local/summary.ts'
import { goTo, type Meeting, parseAgenda, startRun, usedMs } from '../src/meeting.ts'
import { createRecorder, HOLD_MAX } from '../src/recorder.ts'
import { homeView, pagesOf, runView } from '../src/view.ts'

const T = new Date(2026, 11, 25, 14, 30, 5).getTime()
const MIN = 60_000
const ID = '20261225-143005'
const root = () => mkdtempSync(join(tmpdir(), 'meeting-'))
const bytes = (n: number, v = 1) => new Uint8Array(n).fill(v)

test('안건을 읽는다', () => {
  assert.deepEqual(parseAgenda('1. 강의 일정 10분\n- 예산(5분)\n\n10분 뒤 할 일\n기타'), [{ text: '강의 일정', ms: 10 * MIN }, { text: '예산', ms: 5 * MIN }, { text: '10분 뒤 할 일', ms: null }, { text: '기타', ms: null }])
})
test('안건을 옮기면 쓴 시간을 안건마다 센다', () => {
  let r = startRun('가 10분\n나', T)
  assert.equal(r.id, ID)
  r = goTo(r, 1, T + 3 * MIN, 180)
  r = goTo(r, 0, T + 4 * MIN, 240)
  assert.equal(usedMs(r, T + 5 * MIN), 4 * MIN)
  r = goTo(r, 2, T + 5 * MIN, 300)
  assert.equal(r.at, 2)
  r = goTo(r, 1, T + 6 * MIN, 360)
  assert.equal(usedMs(r, T + 6 * MIN), 2 * MIN)
  assert.deepEqual(r.notes.map((n) => [n.sec, n.text]), [[0, '가'], [180, '나'], [240, '가'], [300, '나']])
  assert.equal(goTo(r, -5, T, 0).at, 0)
})
test('안경 글: 녹음이 안 되면 숨기지 않는다', () => {
  const r = startRun('가 10분\n나', T)
  const { layout, ...words } = runView(r, true, T + 3 * MIN)
  assert.equal(layout?.boxes[2].text, '가')
  assert.deepEqual(words, { status: '1/2 · 녹음 중 · 3분째', body: '가\n7분 남음\n다음: 나', hint: ' ', hintBright: false, focus: 0, paragraph: undefined })
  assert.deepEqual([runView(r, false, T + 3 * MIN).status, runView(r, false, T + 3 * MIN).hintBright], ['1/2 · 녹음 안 됨 · 3분째', true])
  assert.match(runView(r, true, T + 12 * MIN).body, /2분 지났습니다/)
  assert.equal(runView(startRun('', T), true, T).body, '회의')
  // 안건이 길어도 남은 시간과 녹음 경고는 본문 세 줄 안에 남는다.
  const long = runView(startRun(`${'긴 안건 '.repeat(40)}10분`, T), false, T + 3 * MIN)
  assert.deepEqual([long.body.split('\n').slice(1), long.focus], [['7분 남음', '폰을 켜고 서버를 확인하세요'], 2])
  assert.match(runView(goTo(r, 2, T, 0), true, T).body, /끝낼까요/)
  assert.match(runView(goTo(r, 2, T, 0), true, T + 3 * MIN).status, /녹음 중/)
  const m: Meeting = { id: ID, stage: 'done', title: '일정 회의', summary: '[정한 것]\n- 가\n- 나\n- 다\n- 라', error: '', size: 0, heardAt: 0 }
  assert.equal(pagesOf(m).length, 2)
  assert.equal(homeView(true, m, 1).body, '[정한 것]\n- 가\n- 나\n- 다')
  assert.equal(homeView(true, m, 1).paragraph, true)
  assert.match(homeView(true, m, 0).body, /일정 회의/)
  assert.match(homeView(false, undefined, 0).body, /녹음은 안 됩니다/)
})
test('보내지 못한 소리는 다시 보내고 두 번 넣지 않는다', async () => {
  let server = Buffer.alloc(0)
  let mode: 'ok' | 'off' | 'lost' = 'off'
  const gaps: number[][] = []
  const rec = createRecorder(async (offset, b) => {
    if (mode === 'off') return null
    if (offset === server.length) server = Buffer.concat([server, b])
    return mode === 'lost' ? null : server.length
  }, (sec, lost) => gaps.push([sec, lost]))
  rec.push(bytes(32_000, 1), 0)
  await rec.flush(() => 0)
  assert.equal(rec.working(0), false)
  mode = 'lost'; await rec.flush(() => 0)
  rec.push(bytes(32_000, 2), 1000)
  mode = 'ok'; await rec.flush(() => 1000)
  assert.deepEqual([server.length, server[31_999], server[32_000], rec.isEmpty(), rec.working(1500), rec.working(6000)], [64_000, 1, 2, true, true, false])
  rec.push(bytes(10, 3), 21_000)
  assert.deepEqual(gaps, [[2, 20]])
  mode = 'off'
  for (let i = 0; i < 1300; i++) rec.push(bytes(32_000), 21_000 + i * 1000)
  assert.ok(rec.seconds() * 32_000 <= HOLD_MAX + 64_000)
})
test('받아쓴 글: 지어낸 말을 빼고 안건과 표시를 끼운다', () => {
  const s = (start: number, text: string, no = 0, log = -0.2, ratio = 1) => ({ start, end: start + 1, text, no_speech_prob: no, avg_logprob: log, compression_ratio: ratio })
  // 앞의 70초에는 소리가 있고 그 뒤는 조용하다
  const wav = Buffer.alloc(44 + 80 * 32_000)
  for (let i = 44; i < 44 + 70 * 32_000; i += 2) wav.writeInt16LE(i % 4 ? 2000 : -2000, i)
  const lines = readSegments([s(0, ' 안녕하세요'), s(5, '시청해 주셔서 감사합니다', 0.9, -0.8), s(8, '네네네네', 0, -0.2, 9), s(65, '확정합니다'), s(66, '확정합니다'), s(72, '감사합니다')], wav)
  assert.equal(scriptOf(lines, [{ sec: 0, kind: 'agenda', text: '일정' }, { sec: 65, kind: 'mark', text: '' }, { sec: 70, kind: 'gap', text: '20초' }]), '== 안건: 일정 ==\n[0:00] 안녕하세요\n[1:05] (중요 표시)\n[1:05] 확정합니다\n[1:10] (여기서 녹음이 20초 끊김)')
})
test('요약은 이 컴퓨터의 모델로만 한다', () => {
  assert.equal(pickModel([{ name: 'big:cloud' }, { name: 'x', remote_host: 'https://a' }, { name: 'bge-m3' }, { name: 'e', capabilities: ['embedding'] }, { name: 'ok', capabilities: ['completion'] }]), 'ok')
  assert.equal(pickModel([]), undefined)
})
test('긴 글은 나눠 요약하고 앞부분의 결정을 지킨다', async () => {
  const script = Array.from({ length: 300 }, (_, i) => `[${i}:00] ${'말'.repeat(40)}`).join('\n')
  const parts = splitScript(script)
  assert.equal(parts.join('\n'), script)
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 6000))
  let n = 0
  const { title, summary } = await summarize(script, async () => ({ title: `제목${++n}`, talked: ['같은 말'], decided: n === 1 ? ['첫 결정'] : [], todo: [], open: [] }))
  assert.equal(title, '제목1')
  assert.equal(summary, '[정한 것]\n- 첫 결정\n\n[할 일]\n없음\n\n[이야기한 것]\n- 같은 말')
})
test('서버: 녹음을 이어 받고, 정리하면 소리를 지우고, 다른 사이트는 막는다', async () => {
  const dir = root()
  let wav: Buffer | null = null
  let fail = true
  const store = createStore(dir, { transcribe: async (f) => { wav = readFileSync(f); return [{ sec: 0, text: '확정합니다' }] }, summarize: async (s) => { if (fail) throw new Error('모델 없음'); return { title: '시험', summary: s } } })
  const server = createApp(createApi(store))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  const ask = (method: string, path: string, body?: string | Buffer, headers = {}) => new Promise<[number, string]>((ok, no) => {
    request({ port, host: '127.0.0.1', path, method, headers }, async (res) => { let t = ''; for await (const c of res) t += c; ok([res.statusCode!, t]) }).on('error', no).end(body)
  })
  const at = `/api/meetings/${ID}`
  assert.equal((await ask('POST', `${at}/finish`, '[]'))[0], 404)
  assert.deepEqual(await ask('POST', `${at}/audio?offset=0`, Buffer.alloc(100, 7)), [200, '{"size":100}'])
  assert.deepEqual(await ask('POST', `${at}/audio?offset=0`, Buffer.alloc(100, 7)), [409, '{"size":100}'])
  assert.equal((await ask('POST', `${at}/audio?offset=100`, Buffer.alloc(3_000_000)))[0], 413)
  assert.equal((await ask('POST', `${at}/audio?offset=100`, Buffer.alloc(60, 8)))[0], 200)
  assert.equal((await ask('POST', `${at}/finish`, JSON.stringify([{ sec: 0, kind: 'agenda', text: '일정' }, { sec: 'x', kind: 'mark' }])))[0], 200)
  await store.idle()
  assert.deepEqual([wav!.length, wav!.toString('ascii', 0, 4), wav!.readUInt32LE(40)], [204, 'RIFF', 160])
  assert.deepEqual([store.list()[0].stage, store.list()[0].error, existsSync(join(dir, ID, 'audio.wav'))], ['failed', '모델 없음', true])
  fail = false; wav = null
  await ask('POST', `${at}/finish`); await store.idle()
  assert.deepEqual([store.list()[0].stage, store.list()[0].summary, wav, existsSync(join(dir, ID, 'audio.wav'))], ['done', '== 안건: 일정 ==\n[0:00] 확정합니다', null, false])
  assert.equal((await ask('POST', `${at}/audio?offset=0`, 'x'))[0], 410)
  await ask('PUT', `${at}/summary`, '고침'); assert.equal(store.list()[0].summary, '고침')
  assert.match((await ask('GET', `${at}/script`))[1], /확정합니다/)
  assert.equal((await ask('GET', '/api/meetings', undefined, { origin: 'https://evil.example' }))[0], 403)
  assert.equal((await ask('GET', '/api/meetings', undefined, { host: 'evil.example' }))[0], 403)
  assert.equal((await ask('GET', '/api/meetings/..%2f..%2fetc/script'))[0], 404)
  await ask('DELETE', at); assert.equal(store.list().length, 0)
  server.close()
})
