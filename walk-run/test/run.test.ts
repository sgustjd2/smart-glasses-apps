import assert from 'node:assert/strict'
import test from 'node:test'
import { act, addFix, averagePace, currentPace, elapsed, idle, parseState, stateText, type State } from '../src/run.ts'

const M = 1 / 111_195 // 위도 1m
const BASE = { lat: 37.5, lon: 127 }

/** 늘 같은 순서의 난수 */
function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}
/** 북쪽으로 speed(m/s)로 seconds초 걷는다. noise는 축마다 ±m */
function walk(s: State, from: number, seconds: number, speed: number, noise = 0, start = 0, seed = 1, every = 1, accuracy = 10) {
  const r = random(seed)
  const jitter = () => (r() * 2 - 1) * noise
  for (let t = 0; t <= seconds; t += every) s = addFix(s, { lat: BASE.lat + (start + t * speed + jitter()) * M, lon: BASE.lon + jitter() * M, at: from + t * 1000, accuracy })
  return s
}
const run = () => act(idle(), 'tap', 0)

test('1km를 걸으면 오차가 있어도 1km 안팎이고 구간이 하나 생긴다', () => {
  for (const seed of [1, 7, 99]) {
    const s = walk(run(), 0, 800, 1.4, 5, 0, seed)
    assert.ok(s.dist > 1050 && s.dist < 1180, `${seed}: ${s.dist}`) // 걸은 거리는 1120m
    assert.equal(s.splits.length, 1)
  }
  const s = walk(run(), 0, 800, 1.4)
  assert.ok(Math.abs(s.dist - 1120) < 25, String(s.dist))
  const pace = currentPace(s, 800_000)!
  assert.ok(Math.abs(pace - 714_000) < 50_000, String(pace)) // 1km에 11분 54초
  assert.ok(Math.abs(averagePace(s, 800_000)! - 714_000) < 30_000)
})

test('10분 서 있으면 거리가 거의 늘지 않고 지금 속도는 비운다', () => {
  for (const seed of [1, 7, 99]) {
    const s = walk(run(), 0, 600, 0, 7, 0, seed)
    assert.ok(s.dist < 40, `${seed}: ${s.dist}`)
  }
  const stopped = walk(walk(run(), 0, 100, 1.4), 101_000, 60, 0, 0, 140)
  assert.equal(currentPace(stopped, 161_000), null)
})

test('위치가 뜸하게 와도 서 있으면 거의 늘지 않고 걸으면 비슷하게 센다', () => {
  for (const seed of [1, 7, 99]) {
    for (const every of [5, 12]) {
      const stand = walk(run(), 0, 600, 0, 10, 0, seed, every)
      assert.ok(stand.dist < 40, `서기 ${seed}/${every}: ${stand.dist}`)
      const moving = walk(run(), 0, 600, 1.3, 5, 0, seed, every)
      assert.ok(moving.dist > 720 && moving.dist < 830, `걷기 ${seed}/${every}: ${moving.dist}`) // 780m
    }
  }
})

test('오차가 25m여도 걷는 동안 거리를 센다', () => {
  const s = walk(run(), 0, 600, 1.3, 15, 0, 1, 1, 25)
  assert.ok(s.dist > 720 && s.dist < 830, String(s.dist))
})

test('튄 값 하나와 순서가 뒤바뀐 값, 오차가 큰 값은 버린다', () => {
  let s = walk(run(), 0, 100, 1.4)
  const before = s.dist
  s = addFix(s, { lat: BASE.lat + 900 * M, lon: BASE.lon, at: 101_000, accuracy: 10 })
  s = addFix(s, { lat: BASE.lat + 143 * M, lon: BASE.lon, at: 102_000, accuracy: 10 })
  assert.ok(s.dist - before < 20, String(s.dist - before))
  assert.equal(addFix(s, { lat: BASE.lat, lon: BASE.lon, at: 50_000, accuracy: 10 }), s)
  assert.equal(addFix(s, { lat: BASE.lat, lon: BASE.lon, at: 200_000, accuracy: 80 }), s)
  s = walk(s, 103_000, 100, 1.4, 0, 144)
  assert.ok(Math.abs(s.dist - 284) < 25, String(s.dist))
})

test('멈춘 동안 옮긴 거리와 시간은 세지 않는다', () => {
  let s = walk(run(), 0, 100, 1.4)
  const before = s.dist
  s = act(s, 'tap', 100_000)
  assert.equal(s.anchor, null)
  s = walk(s, 101_000, 60, 3, 0, 140)
  assert.equal(s.dist, before)
  s = act(s, 'tap', 400_000)
  s = walk(s, 400_000, 100, 1.4, 0, 700)
  assert.ok(Math.abs(s.dist - before - 140) < 15, String(s.dist))
  assert.equal(elapsed(s, 500_000), 200_000)
})

test('잠깐 끊기면 직선으로 잇고, 차를 탄 거리는 더하지 않는다', () => {
  const s = walk(run(), 0, 100, 1.4)
  const gap = walk(s, 220_000, 100, 1.4, 0, 308)
  assert.ok(Math.abs(gap.dist - 448) < 30, String(gap.dist))
  const ride = walk(s, 101_000, 100, 15, 0, 160)
  assert.ok(ride.dist < s.dist + 30, String(ride.dist))
})

test('시작, 멈춤, 끝, 새로 시작', () => {
  let s = run()
  assert.equal(act(s, 'swipe', 1000), s)
  s = act(s, 'tap', 1000)
  assert.equal(s.phase, 'paused')
  s = act(s, 'swipe', 2000)
  assert.equal(s.phase, 'finished')
  assert.equal(elapsed(s, 99_000), 1000)
  assert.equal(act(s, 'swipe', 3000), s)
  assert.equal(act(s, 'tap', 3000).phase, 'idle')
})

test('저장한 기록을 되살리고, 오래됐거나 깨졌으면 안전하게 연다', () => {
  const s = walk(run(), 0, 800, 1.4)
  const text = stateText(s, 800_000)
  assert.ok(!text.includes('smooth'))
  const soon = parseState(text, 900_000)
  assert.equal(soon.phase, 'running')
  assert.equal(soon.dist, s.dist)
  assert.deepEqual(soon.splits, s.splits)
  const late = parseState(text, 800_000 + 86_400_000)
  assert.equal(late.phase, 'paused')
  assert.equal(late.done, 800_000)
  assert.equal(late.anchor, null)
  for (const raw of ['', 'null', '{', '{"phase":"running"}', '[1]']) assert.equal(parseState(raw, 0).phase, 'idle')
})
