import assert from 'node:assert/strict'
import test from 'node:test'
import { addTick, type AppState, createCoach, openSession, parseState, shouldResume, usualOf } from '../src/coach.ts'
import { BREAK_SEC } from '../src/device.ts'
import { createMeter, type Tick } from '../src/meter.ts'
import { inTurn } from '../src/turn.ts'
import { glassesView, reportOf, type Scene, spans } from '../src/view.ts'

/** 초당 rate번 커졌다 작아지는 소리. 0이면 소음만 */
function sound(sec: number, rate: number, noise = 0.002): Uint8Array {
  const out = new Int16Array(sec * 16000)
  let seed = 1
  for (let i = 0; i < out.length; i++) {
    const t = i / 16000
    seed = (seed * 16807) % 2147483647
    const voice = rate ? 0.3 * Math.sin(2 * Math.PI * 600 * t) * Math.sin(Math.PI * rate * t) ** 2 : 0
    out[i] = (voice + noise * (seed / 1073741824 - 1)) * 32767
  }
  return new Uint8Array(out.buffer)
}
const total = (ticks: Tick[]) => ticks.reduce((a, t) => [a[0] + t.syllables, a[1] + t.speech], [0, 0])

test('소리의 오르내림을 세고, 무음과 소음은 말로 세지 않는다', () => {
  const [n, sec] = total(createMeter().push(sound(20, 5)))
  assert.ok(Math.abs(n - 100) <= 3 && sec > 19, `${n}번 ${sec}초`)
  for (const quiet of [new Uint8Array(640_000), sound(20, 0, 0.05), sound(20, 0, 0.0005)]) {
    const [m, spoken] = total(createMeter().push(quiet))
    assert.ok(m <= 2 && spoken < 1, `${m}번 ${spoken}초`)
  }
})
test('소리를 어떻게 나눠 넣어도 결과가 같다', () => {
  const pcm = sound(6, 4)
  const meter = createMeter()
  const parts: Tick[] = []
  for (let at = 0; at < pcm.length; at += 706) parts.push(...meter.push(pcm.slice(at, at + 706)))
  assert.deepEqual(parts, createMeter().push(pcm))
})

test('1.5초 넘게 쉬면 어디서 쉬어도 쉰 것으로 보고, 1초 숨 고르기는 아니다', () => {
  for (let at = 0; at < 10; at++) {
    for (const [gap, rested] of [[1.9, true], [1, false]] as const) {
      const before = sound(12, 5).slice(0, (11 + at / 10) * 32000)
      const pcm = Buffer.concat([before, sound(2, 0).slice(0, gap * 32000), sound(5, 5)])
      const most = Math.max(...createMeter().push(pcm).slice(5).map((t) => t.quiet))
      assert.equal(most >= BREAK_SEC, rested, `${at}: ${gap}초 쉼을 ${most}초로 잼`)
    }
  }
})

const say = (syllables: number): Tick => ({ syllables, speech: 1, quiet: 0 })
const hush: Tick = { syllables: 0, speech: 0, quiet: 2 }
test('평소보다 빠르면 한 번만 알리고, 한참 뒤에도 빠르면 다시 알린다', () => {
  const coach = createCoach()
  const heard: number[] = []
  for (let i = 0; i < 400; i++) {
    const kind = coach.step(i % 20 === 0 ? hush : say(i < 100 ? 5 : 6.5), 5)
    if (kind) { assert.equal(kind, 'fast'); heard.push(i) }
  }
  assert.equal(heard.length, 3)
  assert.ok(heard[0] > 105 && heard[0] < 135)
  assert.ok(heard[1] - heard[0] >= 120)
})
test('평소를 모르거나 평소와 비슷하면 빠르다고 하지 않는다', () => {
  for (const [rate, usual] of [[9, null], [5.4, 5]] as const) {
    const coach = createCoach()
    for (let i = 0; i < 170; i++) assert.equal(coach.step(say(rate), usual), null)
  }
})
test('3분 이어 말하면 알리고, 쉬거나 마이크가 끊기면 새로 센다', () => {
  const coach = createCoach()
  const run = (n: number) => Array.from({ length: n }, () => coach.step(say(5), null)).map((k, i) => (k ? i + 1 : 0)).filter(Boolean)
  assert.deepEqual(run(310), [180, 300])
  coach.step(hush, null)
  assert.deepEqual(run(179), [])
  coach.gap()
  assert.deepEqual(run(180), [180])
})

test('두 알림이 겹치면 앞의 것을 다 보여 준 뒤에 띄운다', () => {
  const coach = createCoach()
  const at: number[] = []
  for (let i = 0; i < 200; i++) if (coach.step(say(i < 145 ? 5 : 8), 5)) at.push(i)
  assert.equal(at.length, 2)
  assert.ok(at[1] - at[0] > 7)
})

const T = 1_800_000_000_000
test('분마다 기록하고 평소 빠르기는 가운뎃값으로 정한다', () => {
  let s: AppState = openSession({ sessions: [], on: false }, T)
  assert.equal(usualOf(s.sessions), null)
  for (let i = 0; i < 240; i++) s = addTick(s, say(i < 60 ? 9 : 5), i === 70 ? 'fast' : null, T + i * 1000)
  assert.equal(s.sessions[0].minutes.length, 4)
  assert.equal(usualOf(s.sessions), 5)
  assert.deepEqual(reportOf(s.sessions[0], 5), ['말한 시간 4분', '빨랐던 때: 1분', '3분 넘게 이어 말한 때가 없습니다'])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  // 잠깐 멈췄으면 같은 강의, 오래 지났으면 새 강의
  assert.equal(openSession(s, T + 10 * 60_000), s)
  assert.equal(openSession(s, T + 60 * 60_000).sessions.length, 2)
  for (const bad of ['', 'null', '{"sessions":[{"at":1}]}', '{"sessions":3}']) assert.deepEqual(parseState(bad), { sessions: [], on: false })
})
test('듣던 중에 앱이 다시 열리면 이어서 듣고, 멈췄거나 오래됐으면 듣지 않는다', () => {
  const s = parseState(JSON.stringify({ ...openSession({ sessions: [], on: false }, T), on: true }))
  assert.equal(shouldResume(s, T + 70_000), true)
  assert.equal(shouldResume(s, T + 10 * 60_000), false)
  assert.equal(shouldResume({ ...s, on: false }, T), false)
  assert.equal(shouldResume({ sessions: [], on: true }, T), false)
})
test('듣는 동안은 비우고, 알림과 고장만 보여 준다', () => {
  const on: Scene = { mode: 'on', resumable: true, mic: 'ok', alert: null, fresh: false, peek: false, ratio: 1, hasUsual: true, run: 200 }
  assert.equal(glassesView(on).body, ' ')
  assert.match(glassesView({ ...on, alert: 'fast' }).body, /천천히/)
  assert.match(glassesView({ ...on, alert: 'long' }).body, /^3분째 쉬지 않음/)
  assert.match(glassesView({ ...on, mic: 'lost', alert: 'fast' }).body, /끊겼습니다/)
  assert.match(glassesView({ ...on, mode: 'paused' }).body, /멈췄습니다/)
  assert.match(glassesView({ ...on, peek: true }).body, /평소와 비슷함\n3분째/)
  assert.equal(spans([8, 3, 7, 7]), '3분, 7~8분')
})
test('마이크도 화면과 겹치지 않게 차례로 부른다', async () => {
  let now = 0
  let most = 0
  const slow = async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return true }
  const bridge = inTurn({ audioControl: slow, textContainerUpgrade: slow } as never)
  await Promise.all([bridge.audioControl(true), bridge.textContainerUpgrade({} as never), bridge.audioControl(false)])
  assert.equal(most, 1)
})
