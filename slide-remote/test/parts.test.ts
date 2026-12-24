import { test } from 'node:test'
import assert from 'node:assert/strict'
import { measureTextWrap } from '@evenrealities/pretext'
import { JSDOM } from 'jsdom'
import { matchPages, readPptx } from '../local/pages/notes.ts'
import { powerPointCommand, readAnswer } from '../local/powerpoint.ts'
import { createRemote } from '../local/remote.ts'
import type { Deck } from '../shared/protocol.ts'
import { parseDeck, parseGo } from '../shared/protocol.ts'
import { createLink } from '../shared/link.ts'
import { LINE_WIDTH, NOTE_LINES } from '../src/device.ts'
import { createInputFilter } from '../src/input.ts'
import { glassesView, notePages, oneLine, timeText, turnNote } from '../src/view.ts'
import { makePptx } from './fixtures.ts'

globalThis.DOMParser = new JSDOM().window.DOMParser
const deck = (o: Partial<Deck> = {}): Deck => ({ index: 1, total: 3, title: '표지', note: '', nextTitle: '본론', last: false, ...o })

test('PPTX: 파일 번호가 아니라 발표 순서대로 제목과 노트를 읽고, 쪽 번호 같은 다른 글은 넣지 않는다', () => {
  assert.deepEqual(readPptx(makePptx([{ title: '표지', note: '인사\n소개' }, { title: '숨김', hidden: true, note: 'x' }, { title: '정리' }])), [
    { title: '표지', note: '인사\n소개', hidden: false }, { title: '숨김', note: 'x', hidden: true }, { title: '정리', note: '', hidden: false },
  ])
  assert.throws(() => readPptx(new Uint8Array([1, 2, 3])), /PPTX/)
})

test('노트 짝짓기: 쪽 수가 전체나 보이는 장수와 같을 때만 하고, 아니면 하지 않는다', () => {
  const slides = readPptx(makePptx([{ title: 'a' }, { title: 'b', hidden: true }, { title: 'c' }]))
  assert.deepEqual(matchPages(slides, 3)?.map((s) => s.title), ['a', 'b', 'c'])
  assert.deepEqual(matchPages(slides, 2)?.map((s) => s.title), ['a', 'c'])
  assert.equal(matchPages(slides, 4), null)
  assert.equal(matchPages(slides, 1), null)
})

test('노트 쪽: 글을 빠뜨리지 않고, 어느 쪽도 상자를 넘지 않는다', () => {
  for (const note of ['짧은 노트', '가나다라 마바사 '.repeat(120), 'https://example.com/' + 'a'.repeat(300), '한 줄\r둘째\n\n셋째\v넷째\n다섯째\n여섯째', '이모지 😀 포함', '한글'.normalize('NFD')]) {
    const pages = notePages(note)
    for (const page of pages) {
      assert.ok(measureTextWrap(page, LINE_WIDTH).lineCount <= NOTE_LINES, page)
      assert.ok(Buffer.byteLength(page) <= 999)
    }
    const bare = (s: string) => s.normalize('NFC').replace(/😀|\s/gu, '')
    assert.equal(bare(pages.join('')), bare(note))
  }
  assert.deepEqual(notePages(' \n '), [])
  assert.equal(measureTextWrap(oneLine('긴 제목 '.repeat(50)), LINE_WIDTH).lineCount, 1)
})

test('누르기: 노트 다음 쪽 → 숨김 → 처음. 노트가 없으면 그대로', () => {
  const long = deck({ note: '1\n2\n3\n4\n5' })
  assert.deepEqual([turnNote(long, 0), turnNote(long, 1), turnNote(long, 2)], [1, 2, 0])
  assert.equal(glassesView({ link: 'online', deck: long, leftMs: null }, 2).note, ' ')
  assert.equal(turnNote(deck(), 0), 0)
  assert.equal(turnNote(null, 0), 0)
})

test('안경 글: 상태마다 알맞은 안내가 나온다', () => {
  const at = (b: Parameters<typeof glassesView>[0]) => glassesView(b, 0)
  assert.equal(at({ link: 'connecting', deck: undefined, leftMs: null }).note, '노트북에 연결하는 중입니다')
  assert.match(at({ link: 'online', deck: null, leftMs: null }).note, /PDF를 열거나/)
  assert.deepEqual(at({ link: 'online', deck: deck({ note: '인사' }), leftMs: 20.5 * 60_000 }), { status: '1/3 · 21분 남음', statusBright: false, note: '인사', next: '다음: 본론' })
  const lost = at({ link: 'lost', deck: deck({ last: true }), leftMs: null })
  assert.deepEqual([lost.status, lost.statusBright, lost.note, lost.next], ['연결 끊김 · 1/3', true, '표지', '마지막 슬라이드'])
  assert.deepEqual([61_000, 60_000, 59_000, 0, -59_000, -60_000, -125_000].map(timeText), ['2분 남음', '1분 남음', '1분 안 남음', '시간이 다 됐습니다', '시간이 다 됐습니다', '1분 지남', '2분 지남'])
})

test('입력: 겹쳐 온 밀기와 밀기 직후의 누르기는 버린다', () => {
  const accept = createInputFilter()
  assert.deepEqual([accept('next', 1000), accept('next', 1300), accept('tap', 2000), accept('next', 2100), accept('tap', 3700)], [true, false, false, true, true])
})

test('발표 상태: 파워포인트가 먼저이고, 마지막에서는 다음을 보내지 않는다', () => {
  const sent: string[] = []
  let time = 0
  const remote = createRemote(() => {}, () => time)
  remote.onGo('pdf', (d) => sent.push(`pdf ${d}`))
  remote.onGo('ppt', (d) => sent.push(`ppt ${d}`))
  remote.move('next')
  remote.setDeck('pdf', deck())
  remote.move('next')
  remote.setDeck('ppt', deck({ last: true }))
  remote.move('next')
  remote.move('prev')
  remote.setDeck('ppt', null)
  remote.move('prev')
  assert.deepEqual(sent, ['pdf next', 'ppt prev', 'pdf prev'])

  remote.startTimerOnce()
  assert.equal(remote.state().leftMs, null)
  remote.setMinutes(50)
  remote.startTimerOnce()
  time = 60_000
  remote.startTimerOnce()
  assert.equal(remote.state().leftMs, 49 * 60_000)
  remote.setMinutes(null)
  assert.equal(remote.state().leftMs, null)
})

test('밖에서 온 값: 말이 안 되는 것은 버린다', () => {
  for (const raw of [null, {}, { index: 0, total: 3 }, { index: 4, total: 3 }, { index: 1.5, total: 3 }, { index: '1', total: 3 }]) assert.equal(parseDeck(raw), null)
  for (const raw of ['', 'x', 'null', '{"type":"go","dir":"up","at":1}', '{"type":"go","dir":"next"}', '{"type":"go","dir":"next","at":"1"}']) assert.equal(parseGo(raw), null)
})

test('끊긴 동안의 밀기는 보내지 않고 쌓지도 않는다', () => {
  class Fake extends EventTarget { readyState = 1; sent: string[] = []; send(t: string) { this.sent.push(t) } close() { this.readyState = 3 } }
  const all: Fake[] = []
  let now = 0
  const link = createLink({ open: () => { const f = new Fake(); all.push(f); return f as never }, onMessage() {}, onState() {}, now: () => now })
  link.tick()
  assert.equal(link.send({ a: 1 }), false, '첫 소식 전')
  all[0].dispatchEvent(new MessageEvent('message', { data: '{}' }))
  assert.equal(link.send({ a: 2 }), true)
  now = 18_000
  link.tick()
  assert.equal(link.send({ a: 3 }), false, '끊긴 뒤')
  link.tick()
  all[1].dispatchEvent(new MessageEvent('message', { data: '{}' }))
  assert.deepEqual([all[0].sent, all[1].sent], [['{"a":2}'], []])
})

test('파워포인트 답과 명령', () => {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64')
  assert.deepEqual(readAnswer(b64({ show: true, index: 2, total: 3, last: false, title: '본\v론', note: '한글\r둘째\v셋째', nextTitle: '정리' })), {
    status: 'showing', deck: { index: 2, total: 3, last: false, title: '본 론', note: '한글\n둘째\n셋째', nextTitle: '정리' },
  })
  assert.equal(readAnswer(b64({ show: false }))?.status, 'waiting')
  assert.equal(readAnswer(b64({ show: true, custom: true }))?.status, 'custom')
  assert.equal(readAnswer(b64({ error: true })), null)
  assert.equal(readAnswer('???'), null)
  assert.equal(powerPointCommand('darwin'), null)
  const [file, ...args] = powerPointCommand('win32', 'D:\\Windows')!
  assert.equal(file, 'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  assert.match(args.join(' '), /-InputFormat None -Command/, '없으면 PowerShell이 표준 입력을 가로챈다')
  assert.ok(!args.join(' ').includes('"'), '큰따옴표가 있으면 명령 줄에서 깨진다')
  assert.doesNotMatch(args.join(' '), /ExecutionPolicy|SendKeys|RunAs/i)
})
