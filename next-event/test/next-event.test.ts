import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApi } from '../local/api.ts'
import { cleanMemo, eventsIn } from '../local/calendar.ts'
import { demoIcs } from '../local/demo.ts'
import { createApp } from '../local/server.ts'
import { BAD_URL, CANNOT_READ, createSource } from '../local/source.ts'
import { type Agenda, nextOf, upcoming } from '../src/events.ts'
import { glassesView, press, type State } from '../src/view.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const NOW = Date.UTC(2026, 11, 28, 3, 0) // 서울 12/28 12:00
const calendar = (...events: string[][]) => ['BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'END:STANDARD', 'END:VTIMEZONE',
  ...events.flatMap((lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const seoul = (day: string, time: string) => Date.parse(`${day}T${time}:00+09:00`)
const read = (ics: string) => eventsIn(ics, NOW, NOW + 8 * 24 * HOUR)
const WEEKLY = ['UID:w', 'SUMMARY:주간 강의', 'DTSTART;TZID=Asia/Seoul:20260105T140000', 'DTEND;TZID=Asia/Seoul:20260105T160000', 'RRULE:FREQ=WEEKLY;BYDAY=MO']

test('반복, 뺀 날, 취소, 다른 날로 옮긴 회차', () => {
  assert.deepEqual(read(calendar(WEEKLY)).map((e) => e.start), [seoul('2026-12-28', '14:00'), seoul('2027-01-04', '14:00')])
  assert.deepEqual(read(calendar([...WEEKLY, 'EXDATE;TZID=Asia/Seoul:20261228T140000'])).map((e) => e.start), [seoul('2027-01-04', '14:00')])
  const cancelled = ['UID:w', 'RECURRENCE-ID;TZID=Asia/Seoul:20261228T140000', 'DTSTART;TZID=Asia/Seoul:20261228T140000', 'STATUS:CANCELLED']
  assert.equal(read(calendar(WEEKLY, cancelled)).length, 1)
  // 2주 뒤 회차를 오늘로 옮긴 것
  const moved = ['UID:w', 'SUMMARY:당겨 온 강의', 'RECURRENCE-ID;TZID=Asia/Seoul:20270111T140000', 'DTSTART;TZID=Asia/Seoul:20261228T170000', 'DTEND;TZID=Asia/Seoul:20261228T180000']
  assert.deepEqual(read(calendar(WEEKLY, moved)).map((e) => e.title), ['주간 강의', '당겨 온 강의', '주간 강의'])
  const daily = ['UID:d', 'DTSTART:20000101T050000Z', 'DURATION:PT1H', 'RRULE:FREQ=DAILY']
  assert.equal(read(calendar(daily))[0].start, Date.UTC(2026, 11, 28, 5, 0))
})

test('시간대, 종일, 자정을 넘는 일정, 지난 일정', () => {
  const list = read(calendar(
    ['UID:z', 'SUMMARY:UTC', 'DTSTART:20261228T050000Z', 'DTEND:20261228T060000Z'],
    ['UID:s', 'SUMMARY:서울', 'DTSTART;TZID=Asia/Seoul:20261228T150000', 'DTEND;TZID=Asia/Seoul:20261228T160000'],
    ['UID:a', 'SUMMARY:워크숍', 'DTSTART;VALUE=DATE:20261227', 'DTEND;VALUE=DATE:20261230'],
    ['UID:n', 'SUMMARY:야간', 'DTSTART:20261227T230000Z', 'DTEND:20261228T040000Z'],
    ['UID:p', 'SUMMARY:지남', 'DTSTART:20261228T000000Z', 'DTEND:20261228T010000Z'],
  ))
  assert.deepEqual(list.map((e) => e.title), ['워크숍', '야간', 'UTC', '서울'])
  assert.equal(list[2].start, seoul('2026-12-28', '14:00'))
  assert.equal(list[3].start, seoul('2026-12-28', '15:00'))
  assert.equal(list[0].allDay, true)
  assert.throws(() => eventsIn('<html>로그인</html>', 0, 1))
})

test('메모에서 태그와 화상 회의 안내를 뺀다', () => {
  assert.equal(cleanMemo('<p>어댑터 &amp; 젠더</p><br>출석부\n\n-::~:~::~:~-\n회의 링크 https://meet.example\n-::~:~::-'), '어댑터 & 젠더\n출석부')
})

const agendaNow = (now: number): Agenda => ({ connected: true, at: now, error: '', events: eventsIn(demoIcs(now), now, now + 8 * 24 * HOUR) })

test('다음 일정을 고르고, 메모를 넘기고, 시간이 지나면 다음으로 옮긴다', () => {
  const agenda = agendaNow(NOW)
  const start: State = { shown: null, page: null, touched: NOW }
  const list = upcoming(agenda.events, NOW)
  assert.equal(nextOf(list, NOW)?.title, '생성형 AI 실무 강의')
  const first = glassesView(agenda, start, '', NOW)
  assert.equal(first.status, '2/3 · 40분 뒤')
  assert.match(first.body, /^생성형 AI 실무 강의\n.+\n3층 302호$/)
  const memo = press(start, 'tap', agenda.events, NOW)
  assert.match(glassesView(agenda, memo, '', NOW).body, /^노트북 어댑터/)
  assert.equal(press(memo, 'tap', agenda.events, NOW).page, null)
  assert.match(glassesView(agenda, press(start, 'prev', agenda.events, NOW), '', NOW).status, /^1\/3 · 진행 중 · 30분 남음$/)
  // 고르지 않았으면 강의가 시작한 뒤 그다음 일정으로 넘어간다
  const later = NOW + 50 * MIN
  assert.match(glassesView(agenda, { ...start, touched: later }, '', later).body, /^담당자 미팅/)
})

test('조작이 없으면 비우고, 첫 조작은 켜기만 한다. 문제는 안내에 띄운다', () => {
  const agenda = agendaNow(NOW)
  const idle: State = { shown: 'x', page: 2, touched: NOW }
  assert.equal(glassesView(agenda, idle, '', NOW + MIN).body, ' ')
  assert.deepEqual(press(idle, 'next', agenda.events, NOW + MIN), { shown: null, page: null, touched: NOW + MIN })
  const on: State = { shown: null, page: null, touched: NOW }
  assert.match(glassesView({ connected: false, at: 0, events: [], error: '' }, on, '', NOW).body, /연결한 캘린더가 없습니다/)
  assert.equal(glassesView({ ...agenda, events: [] }, on, '', NOW).body, '일주일 안에 일정이 없습니다')
  assert.match(glassesView({ ...agenda, error: CANNOT_READ }, on, '', NOW).hint, /^2\/3 · \d\d:\d\d 정보 · .*읽지 못했습니다/)
  assert.equal(glassesView(null, on, '연결 안 됨', NOW).body, '연결 안 됨')
})

test('서버: 주소를 저장하되 내보내지 않고, 다른 사이트를 막는다', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'next-')), 'sub', 'url.txt')
  const SECRET = 'https://calendar.example/private-SECRET/basic.ics'
  let now = NOW
  let broken = false
  const asked: string[] = []
  const fake = async (url: string) => { asked.push(url); if (broken || url.includes('bad')) throw new Error(url); return demoIcs(NOW) }
  const server = createApp(createApi(createSource({ file, read: fake, now: () => now })))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  const ask = (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => new Promise<{ status: number; text: string }>((ok, no) => {
    const req = request({ port, host: '127.0.0.1', path, method: init.method, headers: init.headers }, async (res) => { let text = ''; for await (const c of res) text += c; ok({ status: res.statusCode!, text }) })
    req.on('error', no).end(init.body)
  })
  const put = (body: string) => ask('/api/calendar', { method: 'PUT', body })
  assert.match((await put('http://plain.example/a.ics')).text, new RegExp(BAD_URL))
  assert.match((await put('https://bad.example/SECRET')).text, new RegExp(CANNOT_READ))
  assert.equal(existsSync(file), false)
  assert.equal((await put(SECRET.replace('https:', 'webcal:'))).status, 200)
  assert.equal(readFileSync(file, 'utf8'), SECRET)
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)

  broken = true
  now += 6 * MIN
  const { text } = await ask('/api/events')
  const agenda = JSON.parse(text) as Agenda
  assert.deepEqual([agenda.connected, agenda.error, agenda.events.length > 0], [true, CANNOT_READ, true])
  assert.doesNotMatch(text, /SECRET|calendar\.example/)

  assert.equal((await ask('/api/events', { headers: { origin: 'https://evil.example' } })).status, 403)
  assert.equal((await ask('/api/events', { headers: { host: 'evil.example' } })).status, 403)
  assert.equal((await put('x'.repeat(10_000))).status, 413)
  assert.equal((await ask('/..%2fpackage.json')).status, 404)
  assert.equal((await ask('/api/calendar', { method: 'DELETE' })).status, 200)
  assert.equal(existsSync(file), false)
  assert.equal(JSON.parse((await ask('/api/events')).text).connected, false)
  server.close()
})

test('긴 메모는 쪽으로 넘기고, 보던 일정이 끝나면 닫는다', () => {
  const event = { id: 'm', title: '긴 메모', place: '', memo: `${'줄\n'.repeat(5)}${'가'.repeat(100)}`, start: NOW + HOUR, end: NOW + 2 * HOUR, allDay: false }
  const agenda: Agenda = { connected: true, at: NOW, error: '', events: [event] }
  const open = press({ shown: null, page: null, touched: NOW }, 'tap', agenda.events, NOW)
  assert.match(glassesView(agenda, open, '', NOW).status, /^1\/3 · 긴 메모/)
  const last = press(open, 'prev', agenda.events, NOW)
  assert.equal(last.page, 2)
  assert.equal(press(last, 'next', agenda.events, NOW).page, 0)
  assert.equal(press({ ...open, touched: NOW + 2 * HOUR }, 'next', agenda.events, NOW + 2 * HOUR).page, null)
})
