import { test } from 'node:test'
import assert from 'node:assert/strict'
import { measureTextWrap } from '@evenrealities/pretext'
import { createControl } from '../src/control.ts'
import { type AppState, activeTimers, cardsOf, deleteRecipe, emptyState, parseState, saveRecipe } from '../src/cook.ts'
import { BODY_LINES, LINE_WIDTH } from '../src/device.ts'
import type { Action } from '../src/input.ts'
import { parseRecipe } from '../src/recipe.ts'
import { pagesOf, plain } from '../src/text.ts'
import { glassesView, leftText } from '../src/view.ts'

const TEXT = '볶음\n재료\n양파 1개\n만드는 법\n1. 양파를 4분 볶고 1분 뜸 들인다\n2. 고기를 넣고 10~15분 익힌다\n3. 담는다'
const recipe = parseRecipe(TEXT)
const cards = cardsOf(recipe)
const MIN = 60_000

function kitchen(now = 1_000_000) {
  const control = createControl()
  let s: AppState = saveRecipe(emptyState(), null, '볶음', TEXT)
  return {
    do(action: Action, wait = 5000) { now += wait; s = control(s, recipe, cards, action, now); return this.view() },
    wait(ms: number) { now += ms; return this.view() },
    view: () => glassesView(s, recipe, cards, now),
    get state() { return s },
    get now() { return now },
  }
}

test('재료에서 시작해 밀 때마다 한 장씩 가고, 끝에서는 멈춘다', () => {
  const k = kitchen()
  assert.deepEqual(k.view(), { status: '재료', statusBright: false, body: '양파 1개', next: '다음: 양파를 4분 볶고 1분 뜸 들인다' })
  k.do('prev')
  assert.equal(k.do('next').status, '1/3')
  assert.equal(k.view().next, '누르면 4분 타이머 · 다음: 고기를 넣고 10~15분 익힌다')
  k.do('next'); k.do('next'); k.do('next')
  assert.deepEqual([k.view().status, k.view().next], ['3/3', '마지막 단계'])
  assert.equal(k.do('prev').status, '2/3')
  assert.match(k.view().next, /^누르면 10분 타이머 \(10분~15분\)/)
})

test('타이머 여러 개: 순서대로 켜고, 도는 타이머는 눌러도 그대로다', () => {
  const k = kitchen()
  k.do('tap')
  assert.equal(k.state.timers.length, 0, '재료에는 타이머가 없다')
  k.do('next'); k.do('tap')
  const { endAt } = k.state.timers[0]
  assert.equal(k.view().status, '1/3 · 4분 남음')
  k.do('tap')
  const before = k.state
  k.do('tap')
  assert.equal(k.state, before, '모두 켜져 있으면 아무 일도 없다')
  assert.equal(k.state.timers[0].endAt, endAt)
  k.do('next')
  assert.match(k.view().status, /^2\/3 · 1단계 1분( 안)? 남음 · 외 1개$/)
})

test('알림: 어느 단계에서든 뜨고, 닫으면 보던 단계로 돌아온다', () => {
  const k = kitchen()
  k.do('next'); k.do('tap'); k.do('next')
  k.wait(4 * MIN)
  assert.deepEqual([k.view().status, k.view().statusBright], ['타이머 끝', true])
  assert.match(k.view().body, /^1단계 4분 타이머가 끝났습니다\n방금/)
  k.do('tap')
  assert.equal(k.view().status, '2/3')
  assert.equal(activeTimers(k.state).length, 0, '알림을 닫는 누르기는 새 타이머를 켜지 않는다')
  k.do('prev')
  assert.match(k.view().next, /^누르면 1분 타이머/)
  k.do('tap'); k.wait(3 * MIN)
  assert.match(k.view().body, /2분 지났습니다/)
  k.do('next')
  assert.equal(k.view().status, '1/3', '알림을 닫는 밀기는 장을 넘기지 않는다')
  assert.match(k.view().next, /^누르면 4분 다시/)
  k.do('tap')
  assert.deepEqual(k.state.timers.map((t) => [t.order, t.seen]), [[0, false]])
})

test('뜨자마자 온 조작은 알림을 닫지 않고, 한 번에 하나만 닫는다', () => {
  const k = kitchen()
  k.do('next'); k.do('tap'); k.do('tap')
  k.wait(MIN - 5000 + 5000 - 200)
  k.do('tap', 400)
  assert.equal(k.view().status, '타이머 끝')
  k.wait(4 * MIN)
  assert.equal(k.view().status, '타이머 끝 · 모두 2개')
  k.do('tap'); k.do('tap', 300)
  assert.equal(k.view().status, '타이머 끝')
})

test('두 번 누르기: 앞에 온 한 번 누르기로 켜진 타이머를 되돌린다', () => {
  const k = kitchen()
  k.do('next'); k.do('tap'); k.do('exit', 200)
  assert.equal(k.state.timers.length, 0)
  k.do('tap'); k.do('exit', 2000)
  assert.equal(k.state.timers.length, 1)
})

test('다시 열기: 타이머와 보던 장이 이어지고, 오래 지나면 처음부터 연다', () => {
  const k = kitchen()
  k.do('next'); k.do('tap')
  const saved = JSON.stringify(k.state)
  assert.deepEqual(parseState(saved, k.now + 10 * MIN), k.state)
  assert.match(glassesView(parseState(saved, k.now + 10 * MIN), recipe, cards, k.now + 10 * MIN).body, /6분 지났습니다/)
  const later = parseState(saved, k.now + 7 * 60 * MIN)
  assert.deepEqual([later.card, later.timers, later.recipes.length], [0, [], 1])
  assert.deepEqual(parseState('', 0), emptyState())
  assert.throws(() => parseState('{', 0))
  assert.throws(() => parseState('{}', 0))
})

test('레시피 저장과 삭제', () => {
  const k = kitchen()
  let s = saveRecipe(k.state, null, '국', '1. 끓인다')
  assert.equal(s.current, 2)
  s = deleteRecipe(s, 2)
  assert.equal(s.current, 1)
  assert.equal(deleteRecipe(s, 1).current, null)
  k.do('next'); k.do('tap')
  s = saveRecipe(k.state, null, '국', '1. 끓인다')
  assert.deepEqual([s.current, s.timers.length, s.recipes.length], [1, 1, 2], '타이머가 돌면 보던 레시피를 바꾸지 않는다')
  assert.match(glassesView(emptyState(), null, [], 0).body, /붙여넣으세요/)
})

test('긴 단계는 네 줄 안에서 나누고 글을 빠뜨리지 않는다', () => {
  const long = '양파와 대파를 함께 넣고 천천히 저어 가며 볶는다. '.repeat(20)
  const r = parseRecipe(`1. ${long}\n2. 끝`)
  const all = cardsOf(r).filter((c) => c.step === 1)
  assert.ok(all.length > 1)
  for (const c of all) assert.ok(measureTextWrap(c.body, LINE_WIDTH).lineCount <= BODY_LINES)
  assert.equal(all.map((c) => c.body).join('').replace(/\s/g, ''), long.replace(/\s/g, ''))
  assert.equal(glassesView({ ...emptyState(), card: 0 }, r, cardsOf(r), 0).next, '아래로 밀면 이어집니다')
})

test('분량과 온도의 특수 문자가 안경에서 깨지지 않는다', () => {
  assert.equal(plain('물 1½컵, ⅔큰술, ½개'), '물 1 1/2컵, 2/3큰술, 1/2개')
  assert.equal(plain('180℃, 350°F, 200 °C, 180°'), '180도, 화씨 350도, 200도, 180도')
  assert.equal(plain('200㎖ 10〜15분 5×5㎝ ❶과 ②'), '200ml 10~15분 5x5cm (1)과 (2)')
  assert.doesNotMatch(pagesOf(plain('½ ⅓ ⅔ ¼ ¾ ⅛ ℃ ㎖ ㎏ ㎝ ㏄ ① ❷ 〜 × ※ ★ 😀')).join(''), /\?/)
})

test('남은 시간은 분 단위로만 바뀐다', () => {
  assert.deepEqual([1, 59_999, 60_000, 60_001, 90 * MIN].map(leftText), ['1분 안 남음', '1분 안 남음', '1분 남음', '2분 남음', '1시간 30분 남음'])
})

test('겹쳐 온 누르기는 한 번으로 치고, 이어서 두 번 누르기가 와도 되돌린다', () => {
  const k = kitchen()
  k.do('next'); k.do('tap'); k.do('tap', 200)
  assert.equal(k.state.timers.length, 1)
  k.do('exit', 200)
  assert.equal(k.state.timers.length, 0)
})
