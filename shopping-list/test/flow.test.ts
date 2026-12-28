import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addItem, clearItems, editItem, EMPTY, learnName, parseCart, removeItem, total } from '../src/cart.ts'
import { createFlow, type Flow, heard, HOME } from '../src/flow.ts'
import type { Action } from '../src/input.ts'
import { createListener } from '../src/listener.ts'
import { glassesView, pagesOf } from '../src/view.ts'

const milk = { name: '우유', price: 3200, count: 1 }
const wrong = { name: '우유', price: 3900, count: 1 }
function shop(voice: Flow['voice'] = 'ready') {
  const act = createFlow()
  let now = 10_000
  let f: Flow = { cart: EMPTY, phase: HOME, voice }
  return {
    get f() { return f },
    set f(v) { f = v },
    do(a: Action, wait = 2000) { now += wait; f = act(f, a, pagesOf(f.cart), now); return f },
    hear(...e: (typeof milk)[]) { f = heard(f, e, now) },
  }
}

test('말한 것은 확인하고 눌러야 합계에 들어간다', () => {
  const s = shop()
  s.do('tap'); assert.equal(s.f.phase.at, 'listen')
  s.do('tap'); assert.equal(s.f.phase.at, 'think')
  s.hear(wrong, milk)
  assert.equal(total(s.f.cart), 0)
  s.do('next')
  assert.match(glassesView(s.f, false).status, /합계 0원 → 3,200원/)
  s.do('tap')
  assert.deepEqual([total(s.f.cart), s.f.phase.at], [3200, 'list'])
})

test("'담지 않기'를 고르면 더하지 않는다", () => {
  const s = shop()
  s.do('tap'); s.do('tap'); s.hear(milk)
  s.do('next'); s.do('next'); s.do('tap')
  assert.deepEqual([total(s.f.cart), s.f.phase.at], [0, 'list'])
})

test('종료할 때 앞서 온 누르기로 담긴 것은 되돌린다', () => {
  const s = shop()
  s.do('tap'); s.do('tap'); s.hear(milk)
  s.do('tap'); s.do('tap', 100); s.do('exit', 100)
  assert.equal(total(s.f.cart), 0)
  const t = shop()
  t.do('tap'); t.do('tap'); t.hear(milk); t.do('tap'); t.do('exit')
  assert.equal(total(t.f.cart), 3200)
})

test('못 알아듣거나 음성 인식이 꺼져 있으면 이유를 보여 준다', () => {
  const s = shop()
  s.do('tap'); s.do('tap'); s.hear()
  assert.match(glassesView(s.f, false).body, /알아듣지 못했습니다/)
  s.do('tap'); assert.equal(s.f.phase.at, 'listen')
  const off = shop('none')
  off.do('tap'); assert.match(glassesView(off.f, false).body, /폰에서/)
})

test('듣기를 그만둔 뒤 늦게 온 결과는 버린다', () => {
  const s = shop()
  s.do('tap'); s.do('tap'); s.do('exit'); s.hear(milk)
  assert.equal(s.f.phase.at, 'list')
})

test('목록은 세 개씩 최근 것부터 보이고, 끝에서 멈춘다', () => {
  const s = shop()
  let cart = EMPTY
  for (let i = 1; i <= 5; i++) cart = addItem(cart, { name: `상품${i}`, price: 1000, count: 2 })
  s.f = { ...s.f, cart }
  assert.match(glassesView(s.f, false).body, /^상품5 1,000원 x 2 = 2,000원\n/)
  s.do('next'); s.do('next')
  assert.match(glassesView(s.f, false).body, /^상품2 [^\n]*\n상품1 /)
  assert.match(glassesView(s.f, false).status, /합계 10,000원 · 5가지/)
})

test('고치기, 빼기, 비우기, 저장', () => {
  let c = addItem(addItem(EMPTY, milk), { name: ' ', price: 500, count: 3 })
  assert.equal(total(c), 4700)
  c = editItem(c, 1, { ...milk, price: 3500 })
  assert.equal(total(c), 5000)
  c = learnName(learnName(c, '그래놀라'), '그래놀라')
  assert.deepEqual(parseCart(JSON.stringify(c)), c)
  assert.equal(c.names.length, 1)
  assert.equal(total(removeItem(c, 2)), 3500)
  assert.deepEqual([clearItems(c).items.length, clearItems(c).names.length], [0, 1])
  assert.throws(() => parseCart('{}'))
})

const sound = (ms: number, level: number) => {
  const v = new Int16Array(16 * ms).map((_, i) => (i % 2 ? level : -level) * 32767)
  return new Uint8Array(v.buffer)
}
test('말이 끝나고 조용해지면 듣기를 끝낸다', () => {
  const l = createListener()
  assert.equal(l.samples(), null)
  assert.equal(l.push(sound(2000, 0.001)), false)
  assert.equal(l.push(sound(1500, 0.2)), false)
  assert.equal(l.push(sound(500, 0.001)), false)
  assert.equal(l.push(sound(500, 0.001)), true)
})
test('시끄러운 곳에서도 말소리를 가르고, 끝을 못 찾으면 7초에 끊는다', () => {
  const l = createListener()
  l.push(sound(500, 0.05)); l.push(sound(1500, 0.3))
  assert.equal(l.push(sound(1000, 0.05)), true)
  const loud = createListener()
  assert.equal(loud.push(sound(6900, 0.3)), false)
  assert.equal(loud.push(sound(200, 0.3)), true)
})

test('후보가 막 떴을 때 들어온 누르기로는 담기지 않는다', () => {
  const s = shop()
  s.do('tap'); s.do('tap'); s.hear(milk)
  s.do('tap', 600)
  assert.equal(total(s.f.cart), 0)
  s.do('tap', 600)
  assert.equal(total(s.f.cart), 3200)
})
test('앱이 닫히면 듣기를 끝낸다', () => {
  const s = shop()
  s.do('tap'); s.do('closed')
  assert.equal(s.f.phase.at, 'list')
})
