import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApi } from '../local/api.ts'
import { type Ask, check, type Draft, fault, makeWords } from '../local/make.ts'
import { pickModel } from '../local/ollama.ts'
import { createApp } from '../local/server.ts'
import { createStore } from '../local/store.ts'
import { createFlow } from '../src/flow.ts'
import { add, current, dayOf, drop, EMPTY, grade, KEEP_NEW, lacking, NEW_PER_DAY, parseState, plan, reveal, type State } from '../src/study.ts'
import { glassesView, soundOf } from '../src/view.ts'
import { idOf, type Lang, type Word } from '../src/words.ts'

const word = (lang: Lang, n: number | string): Word => ({ id: idOf(lang, `w${n}`), lang, word: `w${n}`, reading: '', meaning: '뜻', example: `w${n} is.`, translation: '번역' })
const many = (lang: Lang, n: number) => Array.from({ length: n }, (_, i) => word(lang, i))
const D: Draft = { word: '景色', reading: 'けしき', meaning: '경치', example: '景色が綺麗です。', used: '景色', translation: '경치가 예쁩니다.' }
const E: Draft = { word: 'laundry', reading: '-', meaning: '빨래', example: 'I do my laundry.', used: 'laundry', translation: '빨래를 합니다.' }
/** 차례로 답하는 가짜 모델 */
const fake = (...replies: unknown[]): Ask => async () => replies.shift()
const file = () => join(mkdtempSync(join(tmpdir(), 'words-')), 'sub', 'w.json')

test('모델에 묻기 전에 알 수 있는 잘못을 거른다', () => {
  assert.equal(fault(D, 'ja'), '')
  assert.equal(fault(E, 'en'), '')
  assert.equal(fault({ ...D, word: '間に合う', reading: 'まにあう', example: '電車に間に合いました。', used: '間に合い' }, 'ja'), '')
  assert.equal(fault({ ...D, word: '検討する', reading: 'けんとうする', example: '前向きに検討します。', used: '検討する' }, 'ja'), '')
  for (const change of [{ example: '空が綺麗です。' }, { reading: '景色' }, { reading: 'keshiki' }, { meaning: '景色' }, { meaning: 'view' }, { translation: '예쁘다😀?？'.repeat(20) }]) assert.notEqual(fault({ ...D, ...change }, 'ja'), '', JSON.stringify(change))
  assert.notEqual(fault({ ...E, word: '빨래' }, 'en'), '')
})
test('가린 채 다시 읽은 것과 다르거나 답에서 빠진 단어는 버린다', async () => {
  const drafts = [D, { ...D, word: '出口', reading: 'でくち' }, { ...D, word: '人気', reading: 'にんき' }, { ...D, word: '眼鏡', reading: 'めがね' }]
  const ok = { samePart: true, sameMeaning: true, translationRight: true }
  const got = await check(fake(
    { items: [{ n: 4, reading: 'メガネ', part: '명사', meaning: '안경' }, { n: 1, reading: 'けしき', part: '명사', meaning: '경치' }, { n: 2, reading: 'でぐち', part: '명사', meaning: '출구' }] },
    { items: [{ n: 1, ...ok, sameMeaning: false }, { n: 4, ...ok }] }), 'ja', drafts)
  assert.deepEqual(got.map((d) => d.word), ['眼鏡'])
  assert.deepEqual(await check(fake({ items: [] }), 'ja', drafts), [])
  assert.deepEqual(await check(fake(null), 'ja', drafts), [])
})
test('이미 만든 단어와 한 묶음 안에서 겹친 단어는 뺀다', async () => {
  const seen: string[] = []
  const reply = [{ items: [E, { ...E, word: 'Laundry' }, { ...E, word: 'Bill', example: 'Bill, please.', used: 'Bill' }] }, { items: [{ n: 1, reading: '-', part: '명사', meaning: '빨래' }] }, { items: [{ n: 1, samePart: true, sameMeaning: true, translationRight: true }] }]
  const got = await makeWords(async (_, user) => { seen.push(user); return reply.shift() }, 'en', 0, new Set(['en:bill', 'ja:x']))
  assert.deepEqual(got.map((w) => [w.id, w.reading]), [['en:laundry', '']])
  assert.match(seen[0], /bill/)
  assert.equal(seen[1].split('\n').length, 1)
})
test('하루에 새 단어 열 개, 두 언어를 번갈아 내고 다음 날 복습이 먼저다', () => {
  let s = plan(add(EMPTY, [...many('ja', 20), ...many('en', 20)]), 100)
  assert.equal(s.queue.length, NEW_PER_DAY)
  assert.deepEqual(s.queue.slice(0, 3), ['ja:w0', 'en:w0', 'ja:w1'])
  s = grade(reveal(s), true, 100)
  s = grade(reveal(s), false, 100)
  assert.deepEqual([s.queue.length, s.queue[3], s.done], [9, 'en:w0', 1])
  // 같은 날 다시 짜도 새 단어가 늘지 않는다.
  assert.equal(plan(s, 100), s)
  while (current(s)) s = grade(reveal(s), true, 100)
  assert.equal(plan(s, 100).queue.length, 0)
  const next = plan(s, 101)
  assert.deepEqual([next.queue.length, next.done, next.cards.find((c) => c.word.id === next.queue[0])!.born], [NEW_PER_DAY * 2, 0, 100])
  // 며칠 쉬어도 새 단어는 열 개뿐이다.
  assert.equal(plan(s, 130).queue.length, NEW_PER_DAY * 2)
})
test('한 언어의 단어가 먼저 와도 언어마다 다섯 개씩이다', () => {
  let s = plan(add(EMPTY, many('ja', 8)), 100)
  assert.equal(s.queue.length, 5)
  s = grade(reveal(s), true, 100)
  s = plan(add(s, [...many('ja', 20), ...many('en', 8)]), 100)
  assert.deepEqual([s.queue.filter((id) => id.startsWith('ja')).length, s.queue.filter((id) => id.startsWith('en')).length], [4, 5])
  assert.equal(plan(add({ ...EMPTY, langs: ['ja'] }, many('ja', 20)), 100).queue.length, NEW_PER_DAY)
})
test('외울수록 다시 볼 날이 멀어지고, 모르면 처음부터다', () => {
  let s = plan(add(EMPTY, [word('en', 1)]), 0)
  const gaps: number[] = []
  let day = 0
  for (let i = 0; i < 7; i++) { s = grade(reveal(plan(s, day)), true, day); gaps.push(s.cards[0].due - day); day = s.cards[0].due }
  assert.deepEqual(gaps, [1, 3, 7, 14, 30, 90, 90])
  s = grade(reveal(plan(s, day)), false, day)
  assert.deepEqual([s.cards[0].step, s.queue], [0, ['en:w1']])
  assert.equal(grade(s, true, day), s)
})
test('조작: 누르기와 밀기, 되돌리기, 종료하는 두 번 누르기는 채점하지 않는다', () => {
  const act = createFlow()
  const s0 = plan(add(EMPTY, many('en', 5)), 5)
  const shown = act(s0, 'tap', 0, 5)
  assert.equal(shown.open, true)
  const knew = act(shown, 'tap', 1000, 5)
  assert.equal(knew.done, 1)
  assert.equal(act(knew, 'exit', 1200, 5), shown)
  const again = act(act(s0, 'next', 0, 5), 'next', 1000, 5)
  assert.equal(again.queue[3], 'en:w0')
  assert.equal(act(again, 'prev', 9000, 5).queue[0], 'en:w0')
  assert.equal(act(again, 'exit', 1100, 5), again)
  assert.equal(act(s0, 'prev', 0, 5), s0)
})
test('언어를 바꾸고, 뺀 단어는 다시 들어오지 않는다', () => {
  const s = plan(add(EMPTY, [...many('ja', 3), ...many('en', 3)]), 5)
  const ja = plan({ ...s, langs: ['ja'] }, 5)
  assert.ok(ja.queue.length === 3 && ja.queue.every((id) => id.startsWith('ja:')))
  assert.equal(plan({ ...ja, langs: ['ja', 'en'] }, 5).queue.length, 6)
  const gone = drop(s, 'ja:w0')
  assert.equal(add(gone, [word('ja', 0)]), gone)
  assert.ok(!gone.queue.includes('ja:w0'))
  assert.equal(lacking(s), KEEP_NEW - 3)
  assert.equal(parseState(''), EMPTY)
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.throws(() => parseState('{}'))
  assert.equal(dayOf(new Date(2026, 11, 26, 3, 59).getTime()), dayOf(new Date(2026, 11, 25, 12).getTime()))
  assert.equal(dayOf(new Date(2026, 11, 26, 4, 1).getTime()) - dayOf(new Date(2026, 11, 25, 12).getTime()), 1)
})
test('안경 글', () => {
  const w: Word = { id: 'ja:景色', lang: 'ja', word: '景色', reading: 'けしき', meaning: '경치', example: '景色が綺麗です。', translation: '경치가 예쁩니다.' }
  let s: State = plan(add(EMPTY, [w]), 5)
  const { big, ...plain } = glassesView(s, false, '')
  assert.deepEqual([big!.items[0].value, big!.items[0].font!.includes('Hiragino Sans')], ['景色', true])
  assert.deepEqual(plain, { status: '일본어 새 단어 · 1개 남음', body: '景色', hint: ' ', hintBright: false })
  s = reveal(s)
  assert.equal(glassesView(s, false, '').big, undefined)
  assert.deepEqual([glassesView(s, false, '').hint, glassesView(s, false, '').body], ['景色 けしき · 케시키', '경치\n景色が綺麗です。\n경치가 예쁩니다.'])
  assert.match(glassesView(grade(s, true, 5), false, '').body, /다 봤습니다\n외운 단어 1개/)
  assert.match(glassesView(EMPTY, true, '').body, /만드는 중/)
  assert.equal(glassesView(EMPTY, false, '연결 안 됨').body, '연결 안 됨')
  assert.equal(soundOf({ ...w, word: '思う', reading: 'おもう' }), 'おもう · 오모우')
  for (const [word, reading, sound] of [['歯', 'は', '하'], ['受け入れる', 'うけいれる', '우케이레루'], ['生える', 'はえる', '하에루'], ['真っ白', 'まっしろ', '맛시로'], ['大きい', 'おおきい', '오-키-'], ['経営', 'けいえい', '케-에-'], ['間に合う', 'まにあう', '마니아우'], ['ビール', 'びーる', '비-루'], ['運転する', 'うんてんする', '운텐스루']]) assert.equal(soundOf({ ...w, word, reading }), `${reading} · ${sound}`, word)
  assert.equal(soundOf({ ...w, word: 'きれい', reading: 'きれい' }), '키레-')
})
test('서버: 모자라면 뒤에서 만들고, 실패하면 쉬고, 다른 사이트는 막는다', async () => {
  let now = 0
  let broken = false
  let calls = 0
  const order: Lang[] = []
  const path = file()
  const make = async (lang: Lang, turn: number) => { calls++; order.push(lang); if (broken) throw new Error('모델 없음'); return Array.from({ length: 6 }, (_, i) => word(lang, turn * 6 + i)) }
  const store = createStore(path, make, () => now)
  const server = createApp(createApi(store))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  const ask = (body: string, headers = {}, method = 'POST') => new Promise<[number, { words: Word[]; making: boolean }]>((ok, no) => {
    request({ port, host: '127.0.0.1', path: '/api/words', method, headers }, async (res) => { let t = ''; for await (const c of res) t += c; ok([res.statusCode!, JSON.parse(t)]) }).on('error', no).end(body)
  })
  const body = (had: string[], want = 20) => JSON.stringify({ langs: ['ja', 'en', 'xx'], had, want })
  assert.deepEqual((await ask(body([])))[1], { words: [], making: true })
  await store.idle()
  assert.deepEqual(order, ['ja', 'en', 'ja', 'en'])
  const { words } = (await ask(body([], 5)))[1]
  assert.deepEqual([words.length, new Set(words.map((w) => w.id)).size], [10, 10])
  await store.idle()
  broken = true
  const all = createStore(path, make, () => now)
  const had = all.take(['ja'], new Set(), 99).words.map((w) => w.id)
  await all.idle()
  const before = calls
  assert.equal(all.take(['ja'], new Set(had), 20).making, false)
  assert.equal(calls, before)
  now += 120_000; broken = false
  assert.equal(all.take(['ja'], new Set(had), 20).making, true)
  await all.idle()
  assert.equal((await ask('{', {}))[0], 400)
  assert.equal((await ask('x'.repeat(1_100_000)))[0], 413)
  assert.equal((await ask(body([]), { origin: 'https://evil.example' }))[0], 403)
  assert.equal((await ask(body([]), { host: 'evil.example' }))[0], 403)
  await store.idle()
  server.close()
})
test('새 단어가 더 나오지 않으면 끝없이 만들지 않고, 이 컴퓨터의 모델만 쓴다', async () => {
  let calls = 0
  const store = createStore(file(), async () => { calls++; return [] }, () => 0)
  store.take(['en'], new Set(), 20)
  await store.idle()
  assert.equal(calls, 4)
  assert.equal(pickModel([{ name: 'big:cloud' }, { name: 'x', remote_host: 'https://a' }, { name: 'ok', capabilities: ['completion'] }]), 'ok')
})
