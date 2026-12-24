import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardsOf } from '../src/cards.ts'
import { createFlow, follow, type Place, settle, START } from '../src/flow.ts'
import { parseLyrics } from '../src/lyrics.ts'
import { deleteSong, EMPTY, losesTimes, moveSong, parseState, readSong, saveSong, setTimes } from '../src/songs.ts'
import { hasMissing } from '../src/text.ts'
import { glassesView } from '../src/view.ts'

// 시험용 글은 모두 직접 지은 것이다.
const read = (t: string) => parseLyrics(t).lines.map((l) => (l.part ? `${l.part}|` : '') + l.text)

test('줄마다 한 소절로 읽고 부분 이름과 만든 사람은 뺀다', () => {
  assert.deepEqual(read('작사: 아무개\n작곡 : 아무개\n\n[1절]\n시험 노래 첫 줄\n시험 노래 둘째 줄\n\n후렴\n라라 시험 중\n(워어어)\n\nVerse 2\n셋째 줄\n[간주]\n(Bridge)\n넷째 줄\n---\n♪'), ['1절|시험 노래 첫 줄', '1절|시험 노래 둘째 줄', '후렴|라라 시험 중', '후렴|(워어어)', 'Verse 2|셋째 줄', '(간주)', 'Bridge|넷째 줄'])
  assert.deepEqual(read('절대로 멈추지 않아\n랩처럼 빠르게\n후렴이 지나면'), ['절대로 멈추지 않아', '랩처럼 빠르게', '후렴이 지나면'])
})
test('반복 표시는 앞에서 부른 부분으로 채운다', () => {
  assert.deepEqual(read('[후렴]\n가\n나\n[2절]\n다\n[후렴]\n[아웃트로]\n라'), ['후렴|가', '후렴|나', '2절|다', '후렴|가', '후렴|나', '아웃트로|라'])
  assert.deepEqual(read('후렴\n가\n\n2절\n다\n(후렴 반복)\n라'), ['후렴|가', '2절|다', '후렴|가', '라'])
  assert.deepEqual(read('Chorus\n가\n[2절]\n나\nchorus x2'), ['Chorus|가', '2절|나', 'Chorus|가', 'Chorus|가'])
  assert.deepEqual(read('가\n(후렴 반복)'), ['가', '(후렴 반복)'])
})
test('부른 사람 이름이 적힌 가사', () => {
  assert.deepEqual(read('[지민] 첫 줄\n둘째 줄\n[정국]\n셋째 줄'), ['지민|첫 줄', '지민|둘째 줄', '정국|셋째 줄'])
  // 이름 뒤에 후렴이 다시 적혀 있으면 두 번 넣지 않는다
  assert.deepEqual(read('[후렴]\n[지민]\n가\n[2절]\n나\n[후렴]\n[지민]\n가'), ['후렴 지민|가', '2절|나', '후렴 지민|가'])
  assert.deepEqual(read('[후렴] 가\n[후렴 반복]\n[2절]\n나\n[후렴]'), ['후렴|가', '후렴|가', '2절|나', '후렴|가'])
})
test('간주와 부르는 사람이 붙은 부분 이름에서도 후렴이 빠지거나 겹치지 않는다', () => {
  assert.deepEqual(read('[후렴]\n가\n[2절]\n나\n[후렴]\n[간주]\n[3절]\n다'), ['후렴|가', '2절|나', '후렴|가', '(간주)', '3절|다'])
  assert.deepEqual(read('[후렴]\n가\n[간주]\n[2절]\n나\n[후렴]'), ['후렴|가', '(간주)', '2절|나', '후렴|가'])
  assert.deepEqual(read('[Chorus: All]\n가\n[Verse 2: 지민]\n나\n[Chorus]'), ['Chorus All|가', 'Verse 2 지민|나', 'Chorus All|가'])
  assert.deepEqual(read('[Pre-Chorus]\n가\n[Chorus]\n나\n[Pre-Chorus]\n[Chorus]'), ['Pre-Chorus|가', 'Chorus|나', 'Pre-Chorus|가', 'Chorus|나'])
})
test('시각이 적힌 가사(LRC)', () => {
  const p = parseLyrics('[ti:시험 노래]\n[ar:아무개]\n[00:10.50]가\n[00:15.00][00:40.00]나\n[00:20.5]\n[00:30.000]다')
  assert.equal(p.title, '시험 노래')
  assert.deepEqual(p.lines.map((l) => l.text), ['가', '나', '(간주)', '다', '나'])
  assert.deepEqual(p.times, [10500, 15000, 20500, 30000, 40000])
  assert.equal(parseLyrics('[00:10.50]가\n나').times, null)
  assert.equal(parseLyrics('가\n나').times, null)
})

const TEXT = '가 소절\n나 소절\n다 소절'
function stage(...texts: string[]) {
  let s = EMPTY
  texts.forEach((t, i) => { s = saveSong(s, null, `곡${i + 1}`, t).state })
  const ids = s.songs.map((x) => x.id)
  const flow = createFlow()
  let p: Place = settle(START, [], s.songs)
  let exit = false
  const cards = () => cardsOf(readSong(s.songs.find((x) => x.id === p.song)!))
  const view = () => glassesView(s.songs, p, cards())
  return {
    go(action: Parameters<typeof flow>[1], now: number) { const r = flow(p, action, ids, cards(), now); p = r.place; exit = r.exit; return view() },
    wait(now: number) { p = follow(p, cards(), now); return view() },
    exit: () => exit, view,
  }
}
test('박자가 없으면 누르거나 밀 때마다 다음 소절, 끝나면 다음 곡', () => {
  const g = stage(TEXT, '라 소절')
  assert.deepEqual([g.view().body, g.view().next], ['곡1', '다음 곡: 곡2'])
  assert.deepEqual([g.go('tap', 0).body, g.view().next], ['가 소절', '나 소절\n다 소절'])
  assert.equal(g.go('tap', 100).body, '가 소절')
  assert.equal(g.go('tap', 1000).body, '나 소절')
  assert.equal(g.go('next', 2000).body, '다 소절')
  assert.equal(g.view().next, '다음 곡: 곡2')
  assert.equal(g.go('tap', 3000).body, '곡2')
  assert.equal(g.go('prev', 4000).body, '곡1')
  assert.equal(g.go('next', 5000).body, '곡2')
  assert.equal(g.go('next', 6000).body, '곡2')
  g.go('tap', 7000)
  assert.equal(g.go('tap', 8000).body, '곡2')
})
test('노래 중 두 번 누르면 제목으로, 제목에서 두 번 누르면 끝', () => {
  const g = stage(TEXT)
  g.go('tap', 0); g.go('next', 1000)
  assert.equal(g.go('exit', 2000).body, '곡1')
  assert.equal(g.exit(), false)
  g.go('exit', 3000)
  assert.equal(g.exit(), true)
})
test('두 번 누르기가 한 번 누르기 뒤에 와도 누르기 전 자리에서 판단한다', () => {
  const g = stage(TEXT, '라 소절')
  g.go('tap', 0); g.go('exit', 200)
  assert.equal(g.exit(), true)
  g.go('tap', 1000); g.go('next', 2000); g.go('next', 3000)
  assert.equal(g.go('tap', 5000).body, '곡2')
  assert.equal(g.go('exit', 5200).body, '곡1')
  assert.equal(g.exit(), false)
})
test('부르던 곡을 고치면 제목으로, 다른 것을 고치면 그대로', () => {
  const a = saveSong(saveSong(EMPTY, null, '곡1', LRC).state, null, '곡2', TEXT).state
  const p: Place = { song: 1, at: 2, zero: 5 }
  const title = { song: 1, at: null, zero: null }
  assert.deepEqual(settle(p, a.songs, saveSong(a, 1, '곡1', '가').state.songs), title)
  assert.deepEqual(settle(p, a.songs, setTimes(a, 1, [0, 1, 2, 3]).songs), title)
  assert.deepEqual(settle(p, a.songs, moveSong(saveSong(a, 2, '곡2', '가').state, 1, 1).songs), p)
})
const LRC = '[00:10.00]가\n[00:14.00]나\n[00:18.00]다\n[00:22.00]라'
test('박자가 있으면 첫 소절에 눌러 저절로 넘기고, 밀면 다시 맞춘다', () => {
  const g = stage(LRC)
  assert.match(g.go('tap', 0).hint, /시작될 때/)
  assert.equal(g.wait(60_000).body, '가')
  g.go('tap', 100_000)
  assert.equal(g.wait(103_000).body, '가')
  assert.equal(g.wait(103_700).body, '나')
  // 공연이 느려서 뒤로 밀면 그 소절이 지금 시작한 것으로 본다
  assert.equal(g.go('prev', 104_000).body, '가')
  assert.equal(g.wait(107_600).body, '가')
  assert.equal(g.wait(107_700).body, '나')
  g.go('next', 108_000)
  assert.equal(g.wait(111_700).body, '라')
  assert.equal(g.wait(999_000).body, '라')
})
test('멈췄다가 이어서 넘긴다', () => {
  const g = stage(LRC)
  g.go('tap', 0); g.go('tap', 1000)
  assert.match(g.go('tap', 2000).hint, /시작될 때/)
  assert.equal(g.wait(50_000).body, '가')
  g.go('tap', 50_000)
  assert.equal(g.wait(53_700).body, '나')
  assert.match(g.go('tap', 54_000).hint, /멈춤/)
  assert.equal(g.wait(90_000).body, '나')
})

test('긴 소절은 두 줄씩 나누고 시간도 나눈다', () => {
  const long = '아주 길게 이어지는 시험용 소절 '.repeat(8)
  const cards = cardsOf(parseLyrics(`[00:00.00]${long}\n[00:08.00]끝`))
  assert.ok(cards.length >= 3 && cards.every((c) => c.rows.length <= 2))
  assert.deepEqual([cards[0].at, cards.at(-1)!.at], [0, 8000])
  assert.ok(cards[1].at! > 0 && cards[1].at! < 8000)
})
test('저장, 순서, 박자', () => {
  let { state: s } = saveSong(EMPTY, null, '곡1', TEXT)
  s = saveSong(s, null, '곡2', '라').state
  s = setTimes(s, 1, [0, 1000, 2000])
  assert.deepEqual(readSong(s.songs[0]).times, [0, 1000, 2000])
  // 부분 이름만 고치면 박자가 남고, 소절이 바뀌면 지운다
  assert.deepEqual(saveSong(s, 1, '곡1', `[1절]\n${TEXT}`).state.songs[0].times, [0, 1000, 2000])
  assert.equal(losesTimes(s.songs[0], '가 소절'), true)
  assert.equal(saveSong(s, 1, '곡1', '가 소절').state.songs[0].times, null)
  assert.deepEqual(moveSong(s, 1, 1).songs.map((x) => x.id), [2, 1])
  assert.equal(moveSong(s, 1, -1), s)
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.throws(() => parseState('{}'))
  assert.equal(settle({ song: 1, at: 1, zero: null }, s.songs, deleteSong(s, 1).songs).song, 2)
  assert.match(glassesView([], START, []).body, /붙여넣으세요/)
})
test('안경에 없는 글자를 알아낸다', () => {
  assert.equal(hasMissing('라라 la la? 워어∼ don´t'), false)
  assert.equal(hasMissing('สวัสดี'), true)
})
