import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLUES, enter, FLOORS, isWon, MAX, newGame, parseGame, START, WATER, WIND, type Clue, type Game } from '../src/game.ts'
import { createPlay } from '../src/play.ts'
import { glassesView, HIDE_MS } from '../src/view.ts'

function seeded(seed = 1) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}
const PAIRS: [Clue, Clue][] = [[0, 1], [0, 2], [1, 2]]
/** 층과 불빛마다의 정확한 성공률. pick은 두 길의 성공률을 받아 값을 고른다 */
function winRate(pick: (a: number, b: number, x: Clue, y: Clue) => number) {
  const memo = new Map<number, number>()
  const value = (floor: number, light: number): number => {
    if (floor >= FLOORS) return 1
    if (light <= 0) return 0
    const key = floor * 100 + light
    if (!memo.has(key)) {
      // 실제 규칙을 돌려 성공과 실패 두 결과를 얻는다.
      const after = (clue: Clue) => {
        const g: Game = { floor, light, paths: [clue, clue], pick: 0, last: '', turns: 0 }
        const p = clue === 0 ? WATER : clue === 1 ? WIND : 1
        const good = enter(g, () => 0)
        const bad = enter(g, () => 0.999)
        return p * value(good.floor, good.light) + (1 - p) * value(bad.floor, bad.light)
      }
      memo.set(key, PAIRS.reduce((sum, [x, y]) => sum + pick(after(x), after(y), x, y), 0) / PAIRS.length)
    }
    return memo.get(key)!
  }
  return value(0, START)
}

test('한 가지만 고르는 것보다 상황을 보고 고르는 것이 낫다', () => {
  const best = winRate((a, b) => Math.max(a, b))
  const random = winRate((a, b) => (a + b) / 2)
  const orders: Clue[][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
  const fixed = Math.max(...orders.map((order) => winRate((a, b, x, y) => (order.indexOf(x) < order.indexOf(y) ? a : b))))
  console.log(`잘 고르면 ${(best * 100).toFixed(0)}%, 한 가지만 ${(fixed * 100).toFixed(0)}%, 아무거나 ${(random * 100).toFixed(0)}%`)
  assert.ok(best > 0.6 && best < 0.75)
  assert.ok(best - fixed > 0.07)
  assert.ok(best - random > 0.15)
})

test('한 번 가면 불빛이 1칸 줄고, 결과가 단서대로다', () => {
  const g: Game = { floor: 0, light: START, paths: [1, 0], pick: 0, last: '', turns: 0 }
  assert.deepEqual([enter(g, () => 0).floor, enter(g, () => 0).light], [2, START - 1])
  assert.deepEqual([enter(g, () => 0.99).floor, enter(g, () => 0.99).light], [1, START - 2])
  assert.equal(enter({ ...g, pick: 1, light: 2 }, () => 0.99).light, 0)
  assert.equal(isWon(enter({ ...g, floor: FLOORS - 1 }, () => 0)), true)
  assert.equal(enter({ ...g, pick: 1, light: MAX }, () => 0).light, MAX)
  assert.ok(newGame(seeded()).paths[0] !== newGame(seeded()).paths[1])
  assert.equal(CLUES.length, 3)
})

test('치운 화면의 첫 조작은 다시 보이기만 하고, 저장한 판을 이어 한다', () => {
  let now = 0
  const play = createPlay({ random: seeded(), now: () => now, changed: () => {} })
  play.tap()
  const before = play.game!
  now += HIDE_MS
  assert.equal(glassesView(play.game, play.hidden()).layout.key, 'hidden')
  play.tap()
  assert.deepEqual(play.game, before)
  now += HIDE_MS
  play.swipe(1)
  assert.equal(play.game!.pick, 0)
  play.swipe(1)
  assert.equal(play.game!.pick, 1)
  play.tap()
  assert.equal(play.game!.turns, 1)
  assert.deepEqual(parseGame(JSON.stringify(play.game)), play.game)
  assert.equal(parseGame('{"floor":99}'), null)
  assert.equal(parseGame('null'), null)
})

test('고를 때는 그림이 그대로고, 그림 없이도 길이 보인다', () => {
  const g = newGame(seeded(5))
  const left = glassesView(g, false)
  const right = glassesView({ ...g, pick: 1 }, false)
  assert.deepEqual(left.layout.pics, right.layout.pics)
  assert.equal(left.layout.key, right.layout.key)
  assert.match(right.plain.boxes[2].text, /^> /)
  assert.equal(left.plain.pics, undefined)
  for (const v of [left, glassesView(null, false), glassesView({ ...g, light: 0 }, false), glassesView({ ...g, floor: FLOORS }, false)]) {
    assert.ok(v.layout.boxes.length <= 8 && v.layout.boxes.every((b) => b.y + b.h <= 288))
    assert.ok((v.layout.pics ?? []).every((p) => p.w <= 288 && p.h <= 144 && p.x + p.w <= 576))
  }
})
