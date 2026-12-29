import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { demoRecap } from '../local/demo.ts'
import { createLine } from '../local/line.ts'
import { createApp, createReader } from '../local/server.ts'
import { calendarSource, DONE } from '../local/sources.ts'
import { toLayout } from '../src/glasses.ts'
import { act, glassesView, pagesOf, type Recap, sectionsOf, START } from '../src/recap.ts'

const NOW = new Date(2026, 11, 29, 18, 20).getTime()
const off: Recap = { at: NOW, events: { off: true }, done: { off: true }, left: { off: true }, meetings: { off: true }, spent: { off: true } }

test('전체 화면은 요약 아래에 항목을 카드 두 칸으로 보인다', () => {
  const view = glassesView(demoRecap(NOW), START, NOW, '')
  assert.equal(view.status, '12월 29일 정리 · 18:20 기준')
  assert.equal(view.summary?.on, true)
  assert.deepEqual(view.cards?.map((c) => `${c.head} / ${c.sub}`), ['일정 3 / 마지막 16:00 강의', '끝낸 일 3 / 남은 일 2', '회의 1 / 과정 개편 논의', '쓴 돈 2건 / 14,500원'])
  const { boxes } = toLayout(view)
  assert.equal(boxes.length, 6)
  assert.ok(boxes.every((b) => b.x + b.w <= 576 && b.y + b.h <= 288), '화면 밖')
  const alone = toLayout(glassesView({ ...off, done: { value: ['a'] }, left: { value: [] } }, START, NOW, ''))
  assert.deepEqual(alone.boxes.map((b) => b.w), [560, 560])
})
test('요약이 늦게 도착해도 고른 것은 그대로다', () => {
  const recap = { ...demoRecap(NOW), line: '' }
  const state = act(START, 'next', sectionsOf(recap))
  assert.equal(state.focus, 'tasks')
  assert.equal(glassesView({ ...recap, line: '요약' }, state, NOW, '').cards?.find((c) => c.on)?.head, '끝낸 일 3')
})
test('회의 요약은 제목 붙은 한 줄씩으로 바꾼다', () => {
  const [meet] = sectionsOf({ ...off, meetings: { value: [{ title: '', at: NOW, summary: '[정한 것]\n없음\n\n[할 일]\n- 목차 쓰기', busy: false }] } })
  assert.equal(meet.sub, '제목 없음')
  assert.deepEqual(meet.detail, ['18:20 제목 없음', '할 일 · 목차 쓰기'])
})
test('캘린더는 오늘 이미 시작한 일정만, 반복 일정도 뽑는다', async () => {
  const vevent = (title: string, start: string, end: string, more = '') => `BEGIN:VEVENT\nUID:${title}\nSUMMARY:${title}\nDTSTART:${start}\nDTEND:${end}\n${more}END:VEVENT\n`
  const ics = `BEGIN:VCALENDAR\nVERSION:2.0\n${vevent('아침', '20261229T090000', '20261229T100000')}${vevent('어제', '20261228T090000', '20261228T100000')}${vevent('밤', '20261229T220000', '20261229T230000')}${vevent('매일', '20261201T130000', '20261201T140000', 'RRULE:FREQ=DAILY\n')}END:VCALENDAR\n`
  const data = mkdtempSync(join(tmpdir(), 'recap-'))
  const part = await calendarSource(join(data, 'none.txt'), 'webcal://demo.invalid/a.ics', async () => ics)(NOW)
  rmSync(data, { recursive: true, force: true })
  assert.deepEqual(part.value?.map((e) => e.title), ['아침', '매일'])
})
test('누르면 자세히, 밀면 장을 넘기고, 다시 누르면 처음', () => {
  const sections = sectionsOf({ ...off, events: { value: Array.from({ length: 7 }, (_, i) => ({ title: `일정${i}`, start: NOW, allDay: false })) } })
  assert.equal(pagesOf(sections[0]).length, 2)
  let state = act(START, 'tap', sections)
  assert.equal(state.open, 'events')
  state = act(act(state, 'next', sections), 'next', sections)
  assert.equal(state.page, 1)
  assert.equal(act(state, 'tap', sections).open, null)
})
test('내 컴퓨터의 파일에서 오늘 것만 모은다', async () => {
  const data = mkdtempSync(join(tmpdir(), 'recap-'))
  const meeting = (id: string, title: string) => {
    mkdirSync(join(data, 'meetings', id), { recursive: true })
    writeFileSync(join(data, 'meetings', id, 'meeting.json'), JSON.stringify({ id, title, summary: '', stage: 'done' }))
  }
  meeting('20261229-090000', '오늘 회의')
  meeting('20261228-090000', '어제 회의')
  writeFileSync(join(data, 'payments.json'), JSON.stringify([{ total: 3000, shop: '카페', at: NOW - 1000 }, { total: 9000, shop: '어제', at: NOW - 86_400_000 }]))
  const run = async (script: string) => JSON.stringify(script === DONE ? ['끝낸 것'] : [{ id: 'a', title: '남은 것', list: '', due: null }, { id: 'b', title: '모레', list: '', due: NOW + 2 * 86_400_000 }])
  const recap = await createReader({ data, run, now: () => NOW, line: createLine(async () => '') })()
  rmSync(data, { recursive: true, force: true })
  assert.deepEqual(recap.events, { off: true })
  assert.deepEqual(recap.done.value, ['끝낸 것'])
  assert.deepEqual(recap.left.value, ['남은 것'])
  assert.deepEqual(recap.meetings.value?.map((m) => m.title), ['오늘 회의'])
  assert.deepEqual(recap.spent.value?.map((p) => p.shop), ['카페'])
})
test('요약은 기다리지 않고, 내용이 바뀌어도 10분 안에는 다시 부르지 않는다', async () => {
  let asked = 0
  const line = createLine(async () => `요약 ${++asked}`)
  const recap = demoRecap(NOW)
  assert.equal(line.of(recap), '')
  await line.idle()
  assert.equal(line.of({ ...recap, at: NOW + 60_000, done: { value: [] } }), '요약 1')
  assert.equal(asked, 1)
  line.of({ ...recap, at: NOW + 11 * 60_000, done: { value: [] } })
  await line.idle()
  assert.equal(asked, 2)
})
test('요약에 실패하면 내용이 같아도 10분 뒤에 다시 한다', async () => {
  let asked = 0
  const line = createLine(async () => { if (++asked === 1) throw new Error('꺼짐'); return '됨' })
  const recap = demoRecap(NOW)
  line.of(recap)
  await line.idle()
  line.of({ ...recap, at: recap.at + 11 * 60_000 })
  await line.idle()
  assert.equal(line.of({ ...recap, at: recap.at + 12 * 60_000 }), '됨')
})
test('다른 웹사이트는 읽을 수 없다', async () => {
  const server = createApp(() => demoRecap(NOW))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal((await fetch(`${base}/api/recap`)).status, 200)
  assert.equal((await fetch(`${base}/api/recap`, { headers: { origin: 'https://evil.example' } })).status, 403)
  server.close()
})
