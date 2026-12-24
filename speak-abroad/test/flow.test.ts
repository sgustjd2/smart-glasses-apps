import test from 'node:test'
import assert from 'node:assert/strict'
import { ARM_MS, SCREEN_GUARD_MS, SOUND_GUARD_MS, SWIPE_GAP_MS } from '../src/device.ts'
import { type Effect, type Event, type Screen, type State, initialState, step } from '../src/flow.ts'
import type { Card, Group } from '../src/phrases.ts'

const card = (ko: string): Card => ({ lang: 'ja', ko, text: `${ko}ja`, pron: `${ko}발음` })
const groups: Group[] = ['식당', '교통'].map((name) => ({
  name, phrases: ['가', '나', '다'].map((k) => ({ id: name + k, ...card(name + k) })),
}))

function app() {
  let state: State = initialState()
  let at = 10_000
  let effects: Effect[] = []
  const send = (event: Event, after = 2000) => {
    at += after
    const next = step(state, event, at)
    state = next.state
    effects = next.effects.filter((e) => e.type !== 'idleTimer')
    return effects.map((e) => e.type)
  }
  send({ type: 'library', groups })
  return {
    send,
    press: (after?: number) => send({ type: 'press' }, after),
    double: (after?: number) => send({ type: 'doublePress' }, after),
    swipe: (direction: 'next' | 'prev' = 'next', after?: number, pages = 1) => send({ type: 'swipe', direction, pages }, after),
    get state() { return state },
    get screen() { return state.screen as Screen & Record<string, any> },
    get effects() { return effects as (Effect & Record<string, any>)[] },
    openCard() {
      this.press()
      this.press()
      assert.equal(this.screen.name, 'card')
    },
    startSpeaking() {
      this.openCard()
      this.press()
      assert.deepEqual(this.send({ type: 'armed', speakId: this.screen.speakId }, ARM_MS), ['speak'])
    },
  }
}

test('첫 화면에서 두 번 누르면 종료한다', () => {
  assert.deepEqual(app().double(), ['exit'])
})

test('묶음 → 문장 → 뒤로 돌아가면 보던 자리다', () => {
  const a = app()
  a.swipe(); a.press(); a.swipe(); a.press()
  assert.equal(a.screen.card.ko, '교통나')
  a.double()
  assert.deepEqual(a.screen, { name: 'list', group: 1, index: 1 })
  a.double()
  assert.deepEqual(a.screen, { name: 'menu', index: 1 })
})

test('목록 끝에서 더 밀어도 넘어가지 않는다', () => {
  const a = app()
  a.swipe('prev')
  assert.equal(a.screen.index, 0)
  for (let i = 0; i < 9; i++) a.swipe()
  assert.equal(a.screen.index, 1)
})

test('누르고 잠깐 뒤에 소리가 난다. 읽는 중에 누르면 멈춘다', () => {
  const a = app()
  a.openCard()
  assert.deepEqual(a.press(), ['armTimer'])
  assert.deepEqual(a.send({ type: 'armed', speakId: a.screen.speakId }, ARM_MS), ['speak'])
  assert.equal(a.effects[0].card.ko, '식당가')
  assert.deepEqual(a.press(), ['stopSpeak'])
  assert.equal(a.screen.sound, 'off')
})

for (const cancel of ['double', 'swipe', 'background'] as const) {
  test(`소리가 나기 전에 ${cancel}이 오면 소리를 내지 않는다`, () => {
    const a = app()
    a.openCard()
    a.press()
    const { speakId } = a.screen
    if (cancel === 'background') a.send({ type: 'background' }, 100)
    else a[cancel](...((cancel === 'swipe' ? ['next', 100] : [100]) as [never]))
    assert.deepEqual(a.send({ type: 'armed', speakId }, ARM_MS), [])
  })
}

test('문장이 막 떴을 때의 누르기로는 소리가 나지 않는다', () => {
  const a = app()
  a.openCard()
  assert.deepEqual(a.press(SCREEN_GUARD_MS - 1), [])
})

test('밀기 뒤에 잘못 들어온 누르기로는 소리가 나지 않고, 이어지면 막는 시간도 이어진다', () => {
  const a = app()
  a.openCard()
  a.swipe()
  assert.deepEqual(a.press(SOUND_GUARD_MS - 1), [])
  assert.deepEqual(a.press(SOUND_GUARD_MS - 1), [])
  assert.deepEqual(a.press(SOUND_GUARD_MS), ['armTimer'])
})

test('목록에서 민 직후의 누르기가 문장을 열어도, 이어진 누르기로 소리가 나지 않는다', () => {
  const a = app()
  a.swipe(); a.press(); a.swipe()
  a.press(SWIPE_GAP_MS)
  assert.equal(a.screen.name, 'card')
  assert.deepEqual(a.press(SCREEN_GUARD_MS), [])
})

test('겹친 밀기는 한 번만 움직인다', () => {
  const a = app()
  a.swipe()
  a.swipe('next', 100)
  assert.equal(a.screen.index, 1)
})

test('긴 문장은 밀어서 넘기고, 읽는 중에도 넘길 수 있다', () => {
  const a = app()
  a.startSpeaking()
  assert.deepEqual(a.swipe('next', 1000, 3), [])
  assert.equal(a.screen.page, 1)
  assert.equal(a.screen.sound, 'starting')
  a.swipe('next', 1000, 3); a.swipe('next', 1000, 3)
  assert.equal(a.screen.page, 2)
})

test('폰이 시작했다고 알려야 읽는 중이 되고, 끝나면 결과를 보여 준다. 지난 신호는 무시한다', () => {
  for (const result of ['done', 'untested', 'blocked', 'noVoice', 'failed'] as const) {
    const a = app()
    a.startSpeaking()
    const { speakId } = a.screen
    assert.equal(a.screen.sound, 'starting')
    a.send({ type: 'speakStarted', speakId: speakId - 1 })
    a.send({ type: 'spoken', speakId: speakId - 1, result: 'failed' })
    assert.equal(a.screen.sound, 'starting')
    if (result === 'done') {
      a.send({ type: 'speakStarted', speakId })
      assert.equal(a.screen.sound, 'on')
    }
    a.send({ type: 'spoken', speakId, result })
    assert.deepEqual([a.screen.sound, a.screen.result], ['off', result])
    a.send({ type: 'speakStarted', speakId })
    assert.equal(a.screen.sound, 'off', '끝난 뒤의 시작 신호')
    a.press()
    assert.equal(a.screen.result, null)
  }
})

test('폰이 아직 시작하지 않았을 때 눌러도 멈춘다', () => {
  const a = app()
  a.startSpeaking()
  const { speakId } = a.screen
  assert.deepEqual(a.press(), ['stopSpeak'])
  a.send({ type: 'speakStarted', speakId })
  assert.equal(a.screen.sound, 'off')
})

test('읽는 중에 뒤로 가거나 앱이 가려지면 멈춘다', () => {
  const a = app()
  a.startSpeaking()
  assert.deepEqual(a.send({ type: 'background' }), ['stopSpeak'])
  const b = app()
  b.startSpeaking()
  assert.deepEqual(b.double(), ['stopSpeak'])
  assert.equal(b.screen.name, 'list')
})

test('숨은 화면에서는 어떤 조작도 깨우기만 한다', () => {
  for (const wake of ['press', 'double', 'swipe'] as const) {
    const a = app()
    a.openCard()
    a.send({ type: 'idle', turn: a.state.turn })
    assert.ok(a.state.hidden)
    assert.deepEqual(a[wake](), [])
    assert.ok(!a.state.hidden)
    assert.equal(a.screen.name, 'card')
  }
})

test('첫 화면과 읽는 중에는 숨기지 않고, 지난 숨김 신호는 무시한다', () => {
  const a = app()
  a.send({ type: 'idle', turn: a.state.turn })
  assert.ok(!a.state.hidden)
  a.openCard()
  const { turn } = a.state
  a.press()
  a.send({ type: 'armed', speakId: a.screen.speakId })
  a.send({ type: 'idle', turn })
  assert.ok(!a.state.hidden)
})

test('폰에서 문장을 지우거나 언어를 바꿔도 없는 자리를 가리키지 않는다', () => {
  const a = app()
  a.swipe(); a.press(); a.swipe()
  a.send({ type: 'library', groups: [] })
  assert.deepEqual(a.screen, { name: 'menu', index: 0 })
  a.swipe()
  assert.deepEqual(a.press(), [])
  const b = app()
  b.openCard()
  b.send({ type: 'library', groups: [] })
  assert.equal(b.screen.name, 'card')
  b.double()
  assert.equal(b.screen.name, 'menu')
})

test('읽는 중에 민 직후라도 누르면 바로 멈춘다', () => {
  const a = app()
  a.startSpeaking()
  a.swipe('next', 1000, 3)
  assert.deepEqual(a.press(600), ['stopSpeak'])
})
