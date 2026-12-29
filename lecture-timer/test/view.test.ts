import test from 'node:test'
import assert from 'node:assert/strict'
import { type AppState, emptyState, nextSection, togglePlay } from '../src/timer.ts'
import { glassesView, paceText, totalText } from '../src/view.ts'

const MIN = 60_000
/** 안경 배치는 빼고 글만 견준다 */
const words = ({ layout: _, ...rest }: ReturnType<typeof glassesView>) => rest
const at = (minutes: number) => 1_800_000_000_000 + minutes * MIN
const plan = (...names: string[]): AppState => ({
  ...emptyState(), sections: names.map((name) => ({ name, minutes: 10 })),
})

test('남은 시간은 올림, 초과 시간은 내림', () => {
  assert.equal(totalText(23 * MIN), '23분 남음')
  assert.equal(totalText(22 * MIN + 1), '23분 남음')
  assert.equal(totalText(1), '1분 남음')
  assert.equal(totalText(0), '시간 종료')
  assert.equal(totalText(-59_999), '시간 종료')
  assert.equal(totalText(-MIN), '1분 초과')
  assert.equal(totalText(60 * MIN), '1시간 남음')
  assert.equal(totalText(80 * MIN), '1시간 20분 남음')
})

test('1분이 안 되는 차이는 제시간', () => {
  assert.equal(paceText(59_999), '제시간')
  assert.equal(paceText(-59_999), '제시간')
  assert.equal(paceText(4.9 * MIN), '4분 늦음')
  assert.equal(paceText(-4.9 * MIN), '4분 빠름')
})

test('상태마다 화면에 글이 있다', () => {
  assert.deepEqual(glassesView(emptyState(), at(0)), {
    title: '강의 타이머', main: '강의 구간이 없습니다', sub: '폰에서 구간을 추가하세요', subBright: false,
  })
  const idle = plan('도입', '실습')
  assert.deepEqual(glassesView(idle, at(0)), { title: '1/2 도입', main: '누르면 시작', sub: '모두 20분', subBright: false })
  const run = togglePlay(idle, at(0))
  assert.deepEqual(words(glassesView(run, at(3))), { title: '1/2 도입', main: '17분 남음', sub: '제시간', subBright: false, big: { value: '17분 남음', notes: [] } })
  assert.deepEqual(words(glassesView(nextSection(run, at(14)), at(14))), {
    title: '2/2 실습', main: '6분 남음', sub: '4분 늦음', subBright: true, big: { value: '6분 남음', notes: [] },
  })
  assert.equal(glassesView(togglePlay(run, at(3)), at(9)).main, '일시정지 · 17분 남음')
  assert.deepEqual(glassesView(togglePlay(run, at(3)), at(9)).big, { value: '17분 남음', notes: ['일시정지'] })
})

test('긴 이름은 …로 줄이고 늦음 표시는 남긴다', () => {
  const run = togglePlay(plan('가'.repeat(200)), at(0))
  const { title, sub } = glassesView(run, at(14))
  assert.match(title, /^1\/1 가+…$/)
  assert.equal(sub, '4분 늦음')
  assert.ok(new TextEncoder().encode(title).length <= 999)
})

test('이름의 줄바꿈은 한 줄로 바꾸고 빈 이름은 번호만 쓴다', () => {
  assert.equal(glassesView(plan('가\n나'), at(0)).title, '1/1 가 나')
  assert.equal(glassesView(plan('  '), at(0)).title, '1/1 구간 1')
})
