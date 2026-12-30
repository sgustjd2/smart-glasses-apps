import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { demoForecast } from '../../rain-alert/local/demo.ts'
import { readForecast } from '../../rain-alert/local/relay.ts'
import { batteryCorner, withBattery, type Brief, emptyBrief, eventLine, glassesView, jobLine, momentKey, momentOf, taskLine } from '../src/brief.ts'
import { createApp, type Sources } from '../local/server.ts'
import { getEvents, getNews, getTasks } from '../src/relay.ts'

const NOW = new Date(2026, 11, 29, 13, 8).getTime()
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const event = (title: string, start: number, end: number, allDay = false) => ({ id: title, title, place: '', memo: '', start, end, allDay })
const task = (title: string, due: number | null) => ({ id: title, title, list: '', due })
const job = (name: string, state: 'waiting' | 'busy' | 'idle') => ({ id: name, name, folder: '', state, reason: '', since: null })

test('일정: 남은 시간은 앞에, 다른 날은 날짜를 붙인다', () => {
  const line = (...events: ReturnType<typeof event>[]) => eventLine({ value: events }, NOW)
  assert.equal(line(event('강의', at(29, 14), at(29, 16))), '14:00 (52분 뒤) 강의')
  assert.equal(line(event('강의', at(29, 15, 8), at(29, 16))), '15:08 (2시간 뒤) 강의')
  assert.equal(line(event('회의', at(29, 13), at(29, 14))), '지금 ~14:00 · 회의')
  assert.equal(line(event('미팅', at(30, 9), at(30, 10))), '내일 09:00 · 미팅')
  assert.equal(line(event('워크숍', new Date(2027, 0, 3, 9).getTime(), new Date(2027, 0, 3, 10).getTime())), '1/3 09:00 · 워크숍')
  assert.equal(line(event('휴가', at(29, 0), at(30, 0), true)), '오늘 종일 · 휴가')
  assert.equal(line(), '다가오는 일정 없음')
  const nextWeek = event('워크숍', new Date(2027, 0, 3, 9).getTime(), new Date(2027, 0, 3, 10).getTime())
  assert.equal(line(event('휴가', at(29, 0), at(30, 0), true), nextWeek), '오늘 종일 · 휴가')
  assert.equal(line(event('회의', at(29, 13), at(29, 14)), event('미팅', at(30, 9), at(30, 10))), '지금 ~14:00 · 회의')
})

test('할 일: 지난 것, 오늘 것, 기한 없는 것을 센다', () => {
  const value = [task('지난 것', at(28, 0)), task('오늘 것', at(29, 23)), task('내일 것', at(30, 0)), task('말로 적은 것', null)]
  assert.equal(taskLine({ value }, NOW), '할 일 3 · 지난 것')
  assert.equal(taskLine({ value: [task('내일 것', at(30, 9))] }, NOW), '오늘 할 일 없음')
})

test('안 쓰는 것은 빼고, 확인하지 못한 것은 없다고 하지 않는다', () => {
  assert.equal(taskLine({ off: true }, NOW), '')
  assert.equal(eventLine({ off: true }, NOW), '')
  assert.equal(jobLine({ off: true }), '')
  assert.match(taskLine({ error: 'permission' }, NOW), /접근을 허용/)
  assert.equal(taskLine({ error: 'upstream' }, NOW), '할 일 확인 못 함')
  assert.equal(jobLine({ error: 'offline' }), 'AI 작업 확인 못 함')
  assert.equal(jobLine({ value: [job('정리', 'busy'), job('홈페이지', 'waiting')] }), 'AI 답 필요 1 · 홈페이지')
})

test('화면: 모두 없어도 비지 않고, 이전 내용은 알린다', () => {
  const off: Brief = { weather: {}, events: { off: true }, tasks: { off: true }, jobs: { off: true }, news: {} }
  assert.equal(glassesView(off, NOW, false).body, "'다음 일정' 앱에 캘린더를 연결하면\n일정이 나옵니다")
  assert.match(glassesView(emptyBrief(), NOW, false).body, /확인 중/)
  const stale = glassesView({ ...off, tasks: { value: [task('우유', null)], at: NOW, error: 'offline' }, jobs: {}, events: {} }, NOW, false)
  assert.match(stale.hint, /^일부는 이전 내용 · \d\d:\d\d 기준$/)
  assert.equal(stale.hintBright, true)
  assert.equal(glassesView({ ...off, weather: { value: { temp: 3.4, wet: true, snow: false, hours: [] }, at: NOW } }, NOW, false).status, '12/29 (화) · 3도 · 지금 비가 옵니다')
  assert.equal(glassesView({ ...off, weather: { error: 'location' } }, NOW, false).status, '12/29 (화) · 위치 못 받음')
  const forecast = readForecast(JSON.stringify(demoForecast(NOW)))
  assert.equal(glassesView({ ...off, weather: { value: forecast, at: NOW } }, NOW, false).status, '12/29 (화) · 3도 · 15시쯤부터 비')
})

test('받기: 쓰지 않는 까닭이면 빼고, 실패하면 이전 값을 남긴다', async (t) => {
  let reply: () => Response = () => Response.json({ error: 'platform' }, { status: 502 })
  t.mock.method(globalThis, 'fetch', async () => reply())
  assert.deepEqual(await getTasks({}), { off: true })
  reply = () => { throw new Error('끊김') }
  assert.deepEqual(await getTasks({ value: [task('우유', null)], at: 1 }), { value: [task('우유', null)], at: 1, error: 'offline' })
  reply = () => Response.json({ connected: false, at: 0, events: [], error: '' })
  assert.deepEqual(await getEvents({ value: [], at: 1 }, false), { off: true })
  reply = () => Response.json({ connected: true, at: 0, events: [], error: '캘린더를 읽지 못했습니다' })
  assert.equal((await getEvents({}, false)).value, undefined)
})

test('서버: 읽기만 열고, 한 곳이 실패해도 나머지는 답한다', async (t) => {
  const calls: string[] = []
  const ok = (name: string): Sources['tasks'] => (req, res) => { calls.push(`${name} ${req.method} ${req.url}`); res.end('{}') }
  const server = createApp({
    forecast: async (r) => { calls.push(new URL(r.url).pathname); return new Response('{}') },
    events: () => { throw new Error('깨진 주소 파일') },
    tasks: ok('tasks'), jobs: ok('jobs'), news: () => ({ at: 0, old: false, items: [] }),
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  t.mock.method(console, 'error', () => {})
  const { port } = server.address() as AddressInfo
  const call = (path: string, method = 'GET', headers: Record<string, string> = {}) => new Promise<number>((done) => {
    request({ host: '127.0.0.1', port, path, method, headers }, (res) => { res.resume(); done(res.statusCode!) }).end()
  })
  assert.equal(await call('/api/events'), 502)
  assert.equal(await call('/api/tasks'), 200)
  assert.equal(await call('/api/jobs'), 200)
  assert.equal(await call('/relay/forecast?lat=1&lon=2'), 200)
  assert.equal(await call('/api/news'), 200)
  for (const [path, method] of [['/api/add', 'POST'], ['/api/complete', 'POST'], ['/api/calendar', 'PUT'], ['/api/calendar', 'DELETE'], ['/api/tasks', 'POST'], ['/api/hear', 'POST'], ['/api/nothing', 'GET']]) assert.equal(await call(path, method), 404)
  assert.equal(await call('/api/tasks', 'GET', { host: 'evil.example' }), 403)
  assert.equal(await call('/api/tasks', 'GET', { origin: 'https://evil.example' }), 403)
  assert.deepEqual(calls, ['tasks GET /api/tasks', 'jobs GET /api/jobs', '/forecast'])
})

test('뉴스는 첫 제목 한 줄, 못 받으면 빼고, 먼지는 나쁠 때만 적는다', async (t) => {
  const news = { value: [{ id: 'a', title: '아주 긴 뉴스 제목 '.repeat(10), press: '가상일보', at: NOW }], at: NOW }
  const off: Brief = { weather: {}, events: { off: true }, tasks: { off: true }, jobs: { off: true }, news }
  const view = glassesView(off, NOW, false)
  assert.match(view.body, /^뉴스 · 아주 긴 뉴스 제목.*…$/)
  const newsRow = (v: typeof view) => v.phone!.rows.find(([label]) => label === '뉴스')?.[1]
  assert.equal(newsRow(view), news.value[0].title)
  assert.equal(newsRow(glassesView({ ...off, news: { ...news, error: 'offline' } }, NOW, false)), undefined)
  const event1 = { value: [event('강의', at(29, 15), at(29, 16))], at: NOW }
  const boxes = glassesView({ ...off, events: event1 }, NOW, false).layout!.boxes
  assert.ok(boxes.length <= 8 && boxes.every((b) => b.y + b.h <= 288))
  assert.ok(boxes.at(-1)!.text.startsWith('뉴스 · '))
  const forecast = readForecast(JSON.stringify(demoForecast(NOW)))
  const status = (air: { pm10: number; pm25: number }) => glassesView({ ...off, weather: { value: { ...forecast, air }, at: NOW } }, NOW, false).status
  assert.match(status({ pm10: 100, pm25: 10 }), /· 먼지 나쁨$/)
  assert.doesNotMatch(status({ pm10: 40, pm25: 10 }), /먼지/)
  let reply = () => Response.json({ at: NOW, old: true, items: news.value })
  t.mock.method(globalThis, 'fetch', async () => reply())
  assert.equal((await getNews({})).value, undefined)
  reply = () => Response.json({ at: NOW, old: false, items: news.value })
  assert.equal((await getNews({})).value!.length, 1)
})

test('일정 시각에 따라 일정 중, 시작 한 시간 전, 그 밖으로 나뉜다', () => {
  const lecture = { ...event('강의', at(29, 13), at(29, 14, 30)), place: '3층' }
  const meeting = event('팀 회의', at(29, 17), at(29, 18))
  const holiday = event('휴가', at(29, 0), at(30, 0), true)
  const value = [holiday, meeting, lecture]
  const moment = (now: number) => momentOf({ value }, now)
  assert.equal(moment(at(29, 11, 59)).mode, 'normal')
  assert.equal(moment(at(29, 12)).mode, 'before')
  assert.equal(moment(at(29, 13)).mode, 'during')
  assert.equal(moment(at(29, 14, 30)).mode, 'normal')
  assert.equal(momentOf({ value: [holiday] }, NOW).mode, 'normal')
  assert.equal(momentOf({ off: true }, NOW).mode, 'normal')

  const brief: Brief = { weather: { value: readForecast(JSON.stringify(demoForecast(NOW))), at: NOW }, events: { value, at: NOW }, tasks: { off: true }, jobs: { off: true }, news: { value: [{ id: 'a', title: '뉴스', press: '', at: NOW }], at: NOW } }
  const during = glassesView(brief, NOW, false)
  assert.equal(during.status, '13:08 기준')
  assert.deepEqual([during.phone!.next!.big, during.phone!.next!.when, during.phone!.next!.note], ['1시간 22분', '남음 · ~14:30', '다음 · 17:00 · 팀 회의'])
  assert.deepEqual(during.phone!.rows, [])
  const before = glassesView(brief, at(29, 12, 20), false)
  assert.deepEqual([before.phone!.next!.big, before.phone!.next!.note], ['40분', '3층 · 우산 챙기세요'])
  for (const v of [during, before]) assert.ok(v.layout!.boxes.every((b) => b.y + b.h <= 288) && v.layout!.boxes.length <= 8)
})

test('밀면 할 일을 한 건씩, 범위를 벗어나면 브리핑', () => {
  const tasks = { value: [task('지난 것', at(28, 0)), task('아주 긴 장보기 항목 '.repeat(20), null), task('내일 것', at(30, 9))], at: NOW }
  const brief: Brief = { weather: {}, events: { off: true }, tasks, jobs: { off: true }, news: {} }
  const first = glassesView(brief, NOW, false, 1).layout!
  assert.equal(first.key, 'task')
  assert.match(first.boxes[0].text, /^할 일 1\/2 · 13:08 기준$/)
  assert.equal(first.boxes[2].text, '기한 지남')
  const second = glassesView(brief, NOW, false, 2).layout!
  assert.equal(second.boxes[1].text.split('\n').length, 3)
  assert.equal(glassesView(brief, NOW, false, 3).layout, undefined)
})

test('일정 중에는 멈춤이라 하지 않고, 상황이 바뀌면 키가 달라진다', () => {
  const value = [event('강의', at(29, 13), at(29, 15))]
  const events = { value, at: NOW }
  const brief: Brief = { weather: {}, events, tasks: { off: true }, jobs: { off: true }, news: { value: [{ id: 'a', title: 'AI 기본법 시행', press: '', at: NOW }], at: NOW } }
  assert.equal(glassesView(brief, NOW, true).layout!.boxes[0].text, '일정 13:08 기준')
  assert.equal(glassesView(brief, at(29, 12, 30), true).layout!.boxes[0].text, '일정 13:08 기준')
  assert.deepEqual(glassesView(brief, at(29, 10), false).phone!.rows.at(-1), ['뉴스', 'AI 기본법 시행'])
  const keys = [at(29, 10), at(29, 12, 30), NOW].map((now) => momentKey(events, now))
  assert.deepEqual(new Set(keys).size, 3)
  assert.match(glassesView({ ...brief, events: { off: true } }, NOW, false).phone!.rows[0][1], /캘린더를 연결하면/)
})

test('배터리는 알 때만 오른쪽 위에 붙이고, 겹치는 윗줄은 좁힌다', () => {
  const brief: Brief = { weather: {}, events: { value: [event('강의', at(29, 15), at(29, 16))], at: NOW }, tasks: { off: true }, jobs: { off: true }, news: {} }
  const view = glassesView(brief, NOW, false)
  assert.equal(withBattery(view, undefined), view)
  assert.equal(batteryCorner(view.layout!, undefined), view.layout)
  const low = withBattery(view, 86)
  assert.equal(low.phone!.asOf, '13:08 기준 · 안경 86%')
  const layout = batteryCorner(low.layout!, low.battery)
  assert.equal(layout.boxes.at(-1)!.text, '배터리 86%')
  assert.ok(layout.boxes[0].x + layout.boxes[0].w <= layout.boxes.at(-1)!.x)
  assert.ok(layout.boxes.length <= 8)
})
