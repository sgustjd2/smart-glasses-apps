import test from 'node:test'
import assert from 'node:assert/strict'
import type { Appliance } from '../src/protocol.ts'
import {
  type AppState, type Effect, back, canHide, controlled, enter, GUARD_MS, hide, initialState, listed, press, PRESS_AFTER_SWIPE_MS, startRefresh, swipe,
} from '../src/state.ts'
import { glassesView } from '../src/view.ts'

const T = 1_000_000
const item = (over: Partial<Appliance> = {}): Appliance => ({
  id: 'a', name: '거실 에어컨', link: 'ok', power: 'on', summary: '냉방 24°', ageMs: 0, actions: ['off'], ...over,
})
const loaded = (...appliances: Appliance[]) =>
  listed(startRefresh(initialState(true)), { ok: true, value: { appliances, problem: null } }, T)
const run = (s: AppState, now: number): [AppState, Effect | null] => { const r = press(s, now); return [r.state, r.effect] }
const text = (s: AppState, now = T) => { const v = glassesView(s, now); return `${v.title}\n${v.body}` }
const ready = T + 10_000

test('누르기 → 확인(기본 취소) → 밀어서 고르고 → 누르면 한 번 실행', () => {
  let [s, effect] = run(loaded(item()), ready)
  assert.equal(effect, null)
  assert.equal(text(s, ready), '지금 켜짐 · 냉방 24°\n거실 에어컨 · 끌까요?\n> 취소\n   끄기')
  s = swipe(s, 1, ready + GUARD_MS)
  assert.match(text(s, ready), /\n {3}취소\n> 끄기$/)
  ;[s, effect] = run(s, ready + GUARD_MS + PRESS_AFTER_SWIPE_MS)
  assert.deepEqual(effect, { type: 'control', id: 'a', action: 'off' })
  assert.match(text(s, ready), /끄는 중/)
  assert.equal(run(s, ready + 9_000)[1], null)
})

test('확인 화면이 뜬 직후의 누르기와 밀기는 무시한다', () => {
  const [s] = run(loaded(item()), ready)
  assert.equal(run(s, ready + GUARD_MS - 1)[0], s)
  assert.deepEqual(swipe(s, 1, ready + GUARD_MS - 1).screen, s.screen)
})

test('기본값으로 누르거나 두 번 누르면 실행하지 않고 목록으로', () => {
  const [s] = run(loaded(item()), ready)
  const [cancelled, effect] = run(s, ready + GUARD_MS)
  assert.deepEqual([cancelled.screen.name, effect], ['list', null])
  assert.equal(back(s).state.screen.name, 'list')
  assert.equal(back(s).effect, null)
})

test('목록과 처리 중 화면에서 두 번 누르면 종료 창', () => {
  assert.deepEqual(back(loaded(item())).effect, { type: 'exit' })
  assert.deepEqual(back(initialState(false)).effect, { type: 'exit' })
  let [s] = run(loaded(item()), ready)
  ;[s] = run(swipe(s, 1, ready + 1000), ready + 1000 + PRESS_AFTER_SWIPE_MS)
  assert.deepEqual(back(s).effect, { type: 'exit' })
})

test('결과: 확인됨, 실패, 모름을 다르게 쓴다', () => {
  let [s] = run(loaded(item()), ready)
  ;[s] = run(swipe(s, 1, ready + 1000), ready + 1000 + PRESS_AFTER_SWIPE_MS)
  const off = item({ power: 'off', summary: '', actions: ['on'] })
  const ok = controlled(s, { result: 'confirmed', reason: '', appliance: off }, T)
  assert.equal(text(ok), '거실 에어컨\n꺼짐 확인')
  assert.equal(ok.appliances![0].power, 'off')
  assert.equal(text(controlled(s, { result: 'failed', reason: '가전에 오류가 있습니다', appliance: null }, T)),
    '거실 에어컨\n끄지 못했습니다\n가전에 오류가 있습니다')
  const unknown = controlled(s, { result: 'unknown', reason: '가전을 직접 확인하세요', appliance: null }, T)
  assert.equal(text(unknown), '거실 에어컨\n꺼졌는지 모릅니다\n가전을 직접 확인하세요')
  assert.equal(unknown.appliances![0].link, 'error')
  assert.deepEqual([canHide(ok), canHide(unknown), canHide(s)], [true, false, false])
  assert.deepEqual(run(unknown, ready + 9_000)[1], { type: 'refresh' })
})

test('제어할 수 없는 가전은 상태만', () => {
  const [s, effect] = run(loaded(item({ name: '인덕션', power: null, summary: '모두 꺼짐', actions: [] })), ready)
  assert.equal(text(s, ready), '인덕션\n모두 꺼짐\n상태만 볼 수 있습니다')
  assert.equal(effect, null)
  assert.equal(run(s, ready + 1000)[0].screen.name, 'list')
})

test('오래된 값으로는 제어하지 않고 새로 읽는다', () => {
  const late = T + 3 * 60_000
  const [s, effect] = run(loaded(item()), late)
  assert.equal(s.screen.name, 'detail')
  assert.deepEqual(effect, { type: 'refresh' })
  assert.equal(text(s, late), '거실 에어컨\n켜짐 · 냉방 24° · 3분 전\n새 값을 읽지 못해 제어할 수 없습니다')
})

test('확인 화면을 띄워 둔 사이 값이 오래되면 실행하지 않는다', () => {
  let [s] = run(loaded(item()), ready)
  s = swipe(s, 1, ready + 1000)
  const [after, effect] = run(s, ready + 5 * 60_000)
  assert.equal(after.screen.name, 'detail')
  assert.deepEqual(effect, { type: 'refresh' })
})

test('끊긴 가전, 못 읽은 가전, 오래된 값을 구분한다', () => {
  const s = loaded(
    item({ link: 'offline', actions: [] }),
    item({ id: 'b', name: '환기', link: 'error', summary: '', ageMs: 0, actions: [] }),
    item({ id: 'c', name: '제습기', link: 'error', power: null, summary: '', ageMs: null, actions: [] }),
  )
  assert.equal(text(s), '가전 1/3\n> 거실 에어컨 · 연결 끊김\n   환기 · 켜짐 · 방금 전 값\n   제습기 · 상태 모름')
})

test('서버 문제는 원인별로 알리고, 값이 있으면 남겨 둔다', () => {
  const fail = (problem: any) => listed(startRefresh(initialState(true)), { ok: false, problem }, T)
  assert.match(text(fail('unreachable')), /서버에 연결할 수 없습니다/)
  assert.match(text(fail('app-key')), /비밀값이 맞지 않습니다/)
  assert.deepEqual(press(fail('unreachable'), T).effect, { type: 'refresh' })
  const kept = listed(startRefresh(loaded(item())), { ok: false, problem: 'unreachable' }, T + 60_000)
  assert.equal(text(kept, T + 60_000), '가전 1/1 · 서버 연결 안 됨\n> 거실 에어컨 · 켜짐 · 1분 전 값\n   새로고침')
  assert.equal(press(kept, T + 60_000).state.screen.name, 'detail')
  const lg = listed(startRefresh(initialState(true)), { ok: true, value: { appliances: null, problem: 'lg-auth' } }, T)
  assert.match(text(lg), /LG 토큰/)
})

test('설정 전, 읽는 중, 가전 없음에도 글이 있다', () => {
  assert.match(text(initialState(false)), /폰에서 서버 주소와/)
  assert.match(text(startRefresh(initialState(true))), /읽는 중/)
  assert.match(text(loaded()), /등록된 가전이 없습니다/)
})

test('목록: 세 줄씩 보이고 끝에 새로고침, 끝에서 멈춘다', () => {
  let s = loaded(...['a', 'b', 'c', 'd'].map((id) => item({ id, name: id })))
  for (let i = 0; i < 9; i++) s = swipe(s, 1, ready + i * 1000)
  assert.equal(text(s), '가전 4개\n   c · 켜짐 · 냉방 24°\n   d · 켜짐 · 냉방 24°\n> 새로고침')
  assert.deepEqual(press(s, ready + 15_000).effect, { type: 'refresh' })
  for (let i = 0; i < 9; i++) s = swipe(s, -1, ready + 20_000 + i * 1000)
  assert.match(text(s), /^가전 1\/4\n> a/)
})

test('새로 읽어 순서가 바뀌어도 고른 가전을 따라간다', () => {
  let s = loaded(item(), item({ id: 'b', name: 'b' }))
  s = swipe(s, 1, ready)
  s = listed(startRefresh(s), { ok: true, value: { appliances: [item({ id: 'b', name: 'b' }), item()], problem: null } }, T)
  assert.match(text(s), /> b/)
})

test('숨긴 화면을 깨우는 조작은 아무것도 실행하지 않는다', () => {
  const [confirm] = run(loaded(item()), ready)
  const hidden = hide(confirm)
  assert.deepEqual(glassesView(hidden, ready), { title: ' ', body: ' ' })
  const [woken, effect] = run(hidden, ready + 60_000)
  assert.deepEqual([woken.hidden, woken.screen.name, effect], [false, 'list', { type: 'refresh' }])
  assert.equal(swipe(hidden, 1, ready + 60_000).selected, hidden.selected)
  assert.deepEqual(back(hidden).effect, { type: 'exit' })
  assert.equal(canHide(initialState(false)), false)
})

test('긴 이름은 줄이되 상태는 남긴다', () => {
  const s = loaded(item({ name: '가'.repeat(80) }))
  assert.match(text(s).split('\n')[1], /… · 켜짐 · 냉방 24°$/)
})

test('앱으로 돌아오면 숨긴 화면이 다시 보이고, 직후 누르기는 무시한다', () => {
  const s = enter(hide(loaded(item())), ready)
  assert.match(text(s, ready), /거실 에어컨/)
  assert.equal(run(s, ready + GUARD_MS - 1)[0], s)
})

test('밀기 → 바로 누르기: 가전을 고르지도 제어를 실행하지도 않는다', () => {
  const list = swipe(loaded(item(), item({ id: 'b' })), 1, ready)
  const [stay, none] = run(list, ready + PRESS_AFTER_SWIPE_MS - 1)
  assert.deepEqual([stay.screen.name, none], ['list', null])

  const [confirm] = run(loaded(item()), ready)
  const picked = swipe(confirm, 1, ready + 1000)
  const [still, effect] = run(picked, ready + 1000 + PRESS_AFTER_SWIPE_MS - 1)
  assert.deepEqual([still.screen, effect], [picked.screen, null])
})

test('잘못된 누르기가 이어지면 무시 시간도 이어지고, 충분히 지나면 정상으로 받는다', () => {
  const [confirm] = run(loaded(item()), ready)
  let s = swipe(confirm, 1, ready + 1000)
  let now = ready + 1000
  for (let i = 0; i < 5; i++) {
    now += PRESS_AFTER_SWIPE_MS - 100
    const [next, effect] = run(s, now)
    assert.deepEqual([next.screen.name, effect], ['confirm', null])
    s = next
  }
  assert.deepEqual(run(s, now + PRESS_AFTER_SWIPE_MS)[1], { type: 'control', id: 'a', action: 'off' })
})

test('여러 번 밀기 사이의 누르기: 겹쳐서 버린 밀기도 무시 시간을 늘린다', () => {
  let s = loaded(...['a', 'b', 'c', 'd'].map((id) => item({ id, name: id })))
  let now = ready
  for (let i = 0; i < 3; i++) {
    s = swipe(s, 1, now)
    s = swipe(s, 1, now + GUARD_MS - 1)
    const [next, effect] = run(s, now + PRESS_AFTER_SWIPE_MS + 100)
    assert.deepEqual([next.screen.name, effect], ['list', null])
    s = next
    now += PRESS_AFTER_SWIPE_MS + 200
  }
  assert.equal(s.selected, 'd')
  assert.equal(run(s, now + PRESS_AFTER_SWIPE_MS)[0].screen.name, 'confirm')
})

test('밀어서 깨운 직후와 끝에서 더 민 직후의 누르기도 무시한다', () => {
  const woken = swipe(hide(loaded(item())), 1, ready)
  assert.equal(run(woken, ready + PRESS_AFTER_SWIPE_MS - 1)[0].screen.name, 'list')
  const top = swipe(loaded(item()), -1, ready)
  assert.equal(run(top, ready + PRESS_AFTER_SWIPE_MS - 1)[0].screen.name, 'list')
})
