import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toLayout } from '../src/glasses.ts'
import { bar, byName, clock, EMPTY, glassesView, type Playing, step, titleOf } from '../src/music.ts'
import { decode, keyOf, lineAt, parseLrc } from '../src/lyrics.ts'
import { createPlayer } from '../src/player.ts'
import { findLyrics, pick, queryOf } from '../src/search.ts'

const playing: Playing = { tracks: [{ name: '1 아침.mp3' }, { name: '2_저녁.m4a' }], index: 0, on: true, at: 65, length: 130, problem: '' }

test('제목, 순서, 시간, 막대', () => {
  assert.equal(titleOf('2_저녁.m4a'), '2 저녁')
  assert.deepEqual([{ name: '10.mp3' }, { name: '2.mp3' }].sort(byName).map((t) => t.name), ['2.mp3', '10.mp3'])
  assert.deepEqual([step(0, -1, 3), step(2, 1, 3), step(0, 1, 0)], [2, 0, 0])
  assert.equal(clock(65.9), '1:05')
  assert.equal(clock(NaN), '0:00')
  assert.equal(bar(65, 130), `${'━'.repeat(10)}${'─'.repeat(10)}`)
})
test('안경: 재생 중인 곡과 다음 곡. 글꼴에 없는 글자가 없고 화면 안에 있다', () => {
  const { boxes } = toLayout(glassesView(playing))
  assert.deepEqual(boxes.map((b) => b.text), ['재생 중 · 1/2', '1 아침', `${bar(65, 130)} 1:05 / 2:10`, '다음 · 2 저녁', '누르면 멈춤 · 밀면 다음, 이전'])
  assert.ok(boxes.every((b) => !b.text.includes('?') && b.y + b.h <= 288))
  assert.match(toLayout(glassesView(EMPTY)).boxes[1].text, /골라/)
  assert.match(glassesView({ ...playing, problem: 'blocked' }).status, /폰에서/)
})
test('넘기면 멈춤과 재생 상태를 지키고, 폰이 막으면 알린다', async () => {
  let deny = false
  const audio = Object.assign(new EventTarget(), {
    src: '', paused: true, currentTime: 0, duration: 100,
    play() { if (deny) return Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })); this.paused = false; return Promise.resolve() },
    pause() { this.paused = true },
  })
  const player = createPlayer(() => {}, audio as unknown as HTMLAudioElement, async () => null)
  player.toggle()
  assert.equal(audio.paused, true)
  player.choose([new File([''], 'b.mp3'), new File([''], 'a.mp3')])
  player.next()
  assert.deepEqual([player.state().index, audio.paused, player.state().tracks[0].name], [1, true, 'a.mp3'])
  player.toggle()
  player.next()
  assert.deepEqual([player.state().index, audio.paused], [0, false])
  audio.dispatchEvent(new Event('ended'))
  assert.equal(player.state().index, 1)
  audio.pause()
  deny = true
  player.toggle()
  await new Promise((ok) => setTimeout(ok, 0))
  assert.equal(player.state().problem, 'blocked')
})

test('가사 파일: 시각, 여러 시각, offset, CP949, 이름 맞추기', () => {
  const lines = parseLrc('[ar:x]\n[00:12.50]첫 줄\n[00:05]<00:05.00>맨 앞\n[00:30.00][01:00.00]후렴\n설명')
  assert.deepEqual(lines.map((l) => [l.at, l.text]), [[5, '맨 앞'], [12.5, '첫 줄'], [30, '후렴'], [60, '후렴']])
  assert.equal(parseLrc('[offset:+1000]\n[00:05.00]a')[0].at, 4)
  assert.deepEqual([lineAt(lines, 0), lineAt(lines, 12.5), lineAt(lines, 999)], [-1, 1, 3])
  assert.equal(decode(new Uint8Array([0xb0, 0xa1]).buffer), '가')
  assert.equal(keyOf('아침.mp3'.normalize('NFD')), keyOf('아침.lrc'))
})
test('가사가 있으면 지금 줄을 밝게, 긴 줄은 두 줄로', () => {
  const lyrics = parseLrc(`[00:00]처음\n[01:00]${'긴 소절 '.repeat(14)}\n[01:30]끝`)
  const { boxes } = toLayout(glassesView({ ...playing, lyrics }))
  assert.equal(boxes[1].text, '처음')
  assert.equal(boxes[2].text.split('\n').length, 2)
  assert.equal(boxes[3].text, '끝')
  assert.ok(boxes.every((b) => b.y + b.h <= 288))
})
test('가사만 더 고르면 듣던 곡은 그대로다', async () => {
  const audio = Object.assign(new EventTarget(), { src: '', paused: true, currentTime: 0, duration: 100, play: () => Promise.resolve(), pause() {} })
  const player = createPlayer(() => {}, audio as unknown as HTMLAudioElement, async () => null)
  await player.choose([new File([''], 'a.mp3'), new File([''], 'b.mp3')])
  player.next()
  await player.choose([new File(['[00:01]라라'], 'b.lrc')])
  assert.equal(player.state().index, 1)
  assert.equal(player.state().lyrics?.[0].text, '라라')
})

test('띄어쓰기 없는 긴 가사와 말줄임표로 끝나는 낱말도 두 줄로', () => {
  for (const text of ['あ'.repeat(40), `그리고… ${'그리고 '.repeat(9)}끝`]) {
    const lines = toLayout(glassesView({ ...playing, lyrics: parseLrc(`[00:00]${text}`) })).boxes[2].text.split('\n')
    assert.equal(lines.length, 2, text)
    assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''))
  }
})
test('못 쓴 가사 파일은 알리고, 같은 파일을 다시 고르면 듣던 곳부터', async () => {
  const audio = Object.assign(new EventTarget(), { src: '', paused: true, currentTime: 0, duration: 100, play: () => Promise.resolve(), pause() {} })
  const player = createPlayer(() => {}, audio as unknown as HTMLAudioElement, async () => null)
  player.restore({ name: 'b', at: 35 })
  await player.choose([new File([''], 'a.mp3'), new File([''], 'b.mp3'), new File(['설명만'], 'a.lrc'), new File(['[00:01]x'], 'c.lrc')])
  assert.deepEqual([player.state().index, audio.currentTime], [1, 35])
  assert.equal(player.state().note, '시각이 없는 가사 파일 1개 · 이름이 같은 곡이 없는 가사 파일 1개')
  assert.deepEqual(player.mark(), { name: 'b', at: 35 })
})

test('검색: 파일 이름에서 제목을 뽑고, 제목과 길이가 맞는 것만 쓴다', async () => {
  assert.deepEqual(queryOf('01. 가수 - 아침 산책 (Official).mp3'), { q: '가수 아침 산책', titles: ['가수 아침 산책', '가수', '아침 산책'] })
  const found = (trackName: string, duration: number, text = '[00:01]x') => ({ trackName, duration, syncedLyrics: text })
  const titles = ['아침 산책']
  assert.equal(pick([found('저녁 산책', 100), found('아침 산책', 110)], titles, 100), null)
  assert.equal(pick([found('아침 산책', 102, '[00:01]먼'), found('아침산책 (Live)', 100, '[00:01]가까운')], titles, 100)?.[0].text, '가까운')
  let url = ''
  await findLyrics('아침 산책.mp3', 100, (async (u: string) => { url = u; return Response.json([]) }) as typeof fetch)
  assert.equal(url, `https://lrclib.net/api/search?q=${encodeURIComponent('아침 산책')}`)
  await assert.rejects(findLyrics('a.mp3', 1, (async () => new Response('', { status: 500 })) as typeof fetch))
})
test('가사 파일이 없는 곡만 찾고, 실패하면 다시 열 때 또 찾는다', async () => {
  const audio = Object.assign(new EventTarget(), { src: '', paused: true, currentTime: 0, duration: 100, play: () => Promise.resolve(), pause() {} })
  const asked: string[] = []
  let fail = true
  const player = createPlayer(() => {}, audio as unknown as HTMLAudioElement, async (name) => { asked.push(name); if (fail) throw new Error('끊김'); return [{ at: 0, text: '찾음' }] })
  const ready = async () => { audio.dispatchEvent(new Event('loadedmetadata')); await new Promise((ok) => setTimeout(ok, 0)) }
  await player.choose([new File([''], 'a.mp3'), new File([''], 'b.mp3'), new File(['[00:01]내 가사'], 'b.lrc')])
  await ready()
  assert.match(player.state().note!, /인터넷/)
  player.next()
  await ready()
  fail = false
  player.prev()
  await ready()
  await ready()
  assert.deepEqual(asked, ['a.mp3', 'a.mp3'])
  assert.equal(player.state().lyrics?.[0].text, '찾음')
})

test('검색: 괄호 속 제목도 맞추고, 안 나오면 제목만으로 다시 찾는다', async () => {
  const hit = { trackName: 'Through the Night (밤편지)', duration: 100, syncedLyrics: '[00:01]x' }
  const asked: string[] = []
  const ask = (async (u: string) => { const q = decodeURIComponent(u.split('q=')[1]); asked.push(q); return Response.json(q === '밤편지' ? [hit] : []) }) as typeof fetch
  assert.equal((await findLyrics('가수 - 밤편지.mp3', 100, ask))?.length, 1)
  assert.deepEqual(asked, ['가수 밤편지', '밤편지'])
})
