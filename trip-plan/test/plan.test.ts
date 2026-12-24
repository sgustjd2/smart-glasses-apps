import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayText, parsePlan, type Plan } from '../src/plan.ts'
import { clockText, spanText, takeTime } from '../src/time.ts'

const TODAY = { y: 2026, m: 12, d: 24 }
const read = (text: string, start?: Parameters<typeof parsePlan>[2]) => parsePlan(text, TODAY, start)
const days = (p: Plan) => p.days.map((d) => (d.date ? dayText(d.date) : '?') + (d.label && ` ${d.label}`))
const items = (p: Plan) => p.items.map((i) => `${i.day + 1}|${i.span ? spanText(i.span) : ''}|${i.title}${i.details.length ? '|' + i.details.join('/') : ''}`)

test('시각을 여러 방법으로 적어도 읽는다', () => {
  for (const [text, time, rest] of [
    ['15:00 호텔 체크인', '15:00', '호텔 체크인'], ['오후 3시 체크인', '15:00', '체크인'], ['오후3시30분 - 체크인', '15:30', '체크인'], ['저녁 7시 반 식사', '19:30', '식사'],
    ['오전 12시 도착', '00:00', '도착'], ['낮 12시 점심', '12:00', '점심'], ['낮 1시 점심', '13:00', '점심'], ['밤 11시 숙소', '23:00', '숙소'], ['밤 12시 야식', '00:00', '야식'], ['15시 출발', '15:00', '출발'],
    ['10:00~12:30 박물관', '10:00~12:30', '박물관'], ['오후 3시~5시 온천', '15:00~17:00', '온천'], ['오전 11시부터 오후 1시까지 시장', '11:00~13:00', '시장'], ['23:00-01:00 이동', '23:00~01:00', '이동'],
    ['3:30 PM 체크인', '15:30', '체크인'], ['호텔 체크인 15:00', '15:00', '호텔 체크인'], ['저녁 식사 (18:30)', '18:30', '저녁 식사'], ['9시쯤 출발', '09:00', '출발'], ['09:00: 조식', '09:00', '조식'], ['15:00', '15:00', ''],
  ] as const) {
    const got = takeTime(text, null)
    assert.deepEqual(got && [spanText(got.span), got.rest], [time, rest], text)
  }
})
test('시각이 아닌 것은 일정으로 만들지 않는다', () => {
  for (const text of ['3시간 걷기', '버스로 40분', '체크인은 15:00부터 가능합니다', '10시까지 조식', '예약번호 1530', '25시 편의점', '입장료 1,500엔', '15:0 이상']) assert.equal(takeTime(text, null), null, text)
})
test('오전인지 오후인지 없으면 순서로 짐작하고 표시한다', () => {
  const p = read('12/27\n9시 출발\n12시 점심\n3시 체크인\n7시 저녁')
  assert.deepEqual(p.items.map((i) => [clockText(i.span!.start), i.span!.guessed]), [['09:00', false], ['12:00', false], ['15:00', true], ['19:00', true]])
  assert.equal(read('12/27\n5시 저녁').items[0].span!.start, 17 * 60)
  assert.equal(read('12/27\n05:00 공항').items[0].span!.start, 5 * 60)
})

test('흔한 일정: 차례와 날짜, 세부 내용', () => {
  const p = read(`오사카 여행

1일차 (12/27) 오사카 도착
10:30 간사이공항 도착
15:00 호텔 체크인
- 난바역 5번 출구
- 예약번호 A1234
https://example.com/hotel
18:30 저녁 식사

2일차
9시 교토 이동`)
  assert.equal(p.title, '오사카 여행')
  assert.deepEqual(days(p), ['12/27(일) 오사카 도착', '12/28(월)'])
  assert.deepEqual(items(p), ['1|10:30|간사이공항 도착', '1|15:00|호텔 체크인|난바역 5번 출구/예약번호 A1234', '1|18:30|저녁 식사', '2|09:00|교토 이동'])
  assert.deepEqual(p.skipped, ['https://example.com/hotel'])
  assert.equal(p.needsStart, false)
})
test('날짜를 적는 여러 방법', () => {
  for (const line of ['12/27(일)', '12월 27일 일요일', '12월27일', '2026.12.27', '2026-12-27 (일)', '2026년 12월 27일', '12.27 일', '## 12/27', 'Day 1 - 12/27', 'DAY1 12/27(일)', '[1일차] 12/27', '12/27 1일차', '📅 12/27'])
    assert.deepEqual(days(read(`${line}\n10:00 출발`)).map((d) => d.slice(0, 8)), ['12/27(일)'], line)
})
test('해가 바뀌는 여행은 가까운 해로 읽는다', () => {
  const p = read('12/31\n23:00 불꽃놀이\n1/1\n10:00 신사')
  assert.deepEqual(p.days.map((d) => d.date!.y), [2026, 2027])
})
test("'1일차'만 있으면 출발일이 필요하다", () => {
  const text = '1일차\n10:00 출발\n3일차\n12:00 귀국'
  assert.deepEqual([read(text).needsStart, days(read(text))], [true, ['?', '?']])
  assert.deepEqual(days(read(text, { y: 2026, m: 12, d: 30 })), ['12/30(수)', '1/1(금)'])
})
test('제목의 기간을 출발일로 쓴다', () => {
  for (const title of ['12/27~12/29 오사카 여행', '오사카 여행 (12/27~12/29)', '12월 27일~29일 오사카 여행']) {
    const p = read(`${title}\n1일차\n10:00 출발\n2일차\n11:00 관광`)
    assert.deepEqual([days(p), p.needsStart], [['12/27(일)', '12/28(월)'], false], title)
    assert.match(p.title, /오사카 여행/)
  }
})
test('줄마다 날짜를 적거나, 시각만 따로 적거나, 시각이 없는 일정', () => {
  assert.deepEqual(items(read('12/27 10:00 출발\n12/27 15:00 체크인\n12/28 09:00 조식')), ['1|10:00|출발', '1|15:00|체크인', '2|09:00|조식'])
  assert.deepEqual(items(read('12/27\n10:00\n공항 도착\n15:00\n호텔')), ['1|10:00|공항 도착', '1|15:00|호텔'])
  assert.deepEqual(items(read('12/27\n도톤보리 구경\n  - 글리코 간판\n우메다 전망대')), ['1||도톤보리 구경|글리코 간판', '1||우메다 전망대'])
  assert.deepEqual(items(read('1. 12/27\n1) 10:00 출발\n2) 11:00 도착')), ['1|10:00|출발', '1|11:00|도착'])
})
test('일정이 아닌 글', () => {
  for (const text of ['', '오사카 여행', '준비물\n여권\n충전기']) assert.equal(read(text).items.length, 0, text)
})
test('일정 아래의 설명에 적힌 시각은 일정으로 만들지 않는다', () => {
  assert.deepEqual(items(read('12/27\n15:00 체크인\n- 조식은 7시부터 10시까지\n- 프런트 마감 22:00\n조식은 7:00\n18:30 저녁')), ['1|15:00|체크인|조식은 7시부터 10시까지/프런트 마감 22:00/조식은 7:00', '1|18:30|저녁'])
  assert.deepEqual(items(read('12/27\n- 10:00 출발\n- 체크인 15:00')), ['1|10:00|출발', '1|15:00|체크인'])
})
test('날짜나 제목 아래에 들여쓴 일정도 모두 읽는다', () => {
  const want = ['1|10:00|출발', '1|15:00|체크인|5번 출구', '2|09:00|조식', '2|11:00|관광']
  assert.deepEqual(items(read('12/27\n  10:00 출발\n  15:00 체크인\n    5번 출구\n12/28\n  09:00 조식\n  11:00 관광')), want)
  assert.deepEqual(items(read('- 1일차 12/27\n\t- 10:00 출발\n\t- 15:00 체크인\n\t\t- 5번 출구\n- 2일차\n\t- 09:00 조식\n\t- 11:00 관광')), want)
  assert.deepEqual(items(read('12/27\n오전\n  10:00 출발\n  11:00 도착')), ['1||오전', '1|10:00|출발', '1|11:00|도착'])
})
test('괄호로 감싼 날짜와 요일만 있는 날짜', () => {
  for (const [a, b] of [['<1일차> 12/27', '<2일차>'], ['【1일차】12/27', '【2일차】'], ['(12/27)', '(12/28)'], ['[12/27(일)]', '[12/28(월)]'], ['27일 (일)', '28일 (월)'], ['27일 일요일', '28일 월요일']])
    assert.deepEqual([days(read(`${a}\n10:00 출발\n${b}\n9:00 조식`)), items(read(`${a}\n10:00 출발\n${b}\n9:00 조식`))], [['12/27(일)', '12/28(월)'], ['1|10:00|출발', '2|09:00|조식']], a)
  // 요일이 맞는 가장 가까운 달로 읽는다
  assert.deepEqual(read('3일 (일)\n10:00 출발').days[0].date, { y: 2027, m: 1, d: 3 })
  assert.equal(read('2일 동안 쉬기\n12/27\n10:00 출발').days.length, 1)
})
test('화살표와 표로 적은 일정', () => {
  assert.deepEqual(items(read('12/27\n10:00 → 11:30 이동\n14:00 -> 카페')), ['1|10:00~11:30|이동', '1|14:00|카페'])
  assert.deepEqual(items(read('12/27\n| 시간 | 일정 |\n|---|---|\n| 10:00 | 공항 |\n| 11:00 | 호텔 |').items.length ? read('12/27\n| 10:00 | 공항 |\n| 11:00 | 호텔 |') : read('')), ['1|10:00|공항', '1|11:00|호텔'])
})
test('저녁 식사와 한밤중 시각의 짐작', () => {
  const p = read('12/27\n7시 저녁 식사\n11시 야경\n1시 심야버스')
  assert.deepEqual(p.items.map((i) => [i.span!.start / 60, i.span!.guessed]), [[19, true], [23, true], [25, true]])
  assert.equal(read('12/27\n7시 아침 식사').items[0].span!.start, 7 * 60)
})
test('24시간제로 적은 글은 짐작하지 않는다', () => {
  assert.deepEqual(items(read('12/27\n6:30 인천공항\n8:55 출발\n14:00 도착')), ['1|06:30|인천공항', '1|08:55|출발', '1|14:00|도착'])
  assert.deepEqual(items(read('12/27\n6시 기상\n11시 체크아웃 후 저녁 비행기')), ['1|06:00|기상', '1|11:00|체크아웃 후 저녁 비행기'])
})
test('끝나는 시각은 시작 다음에 오는 가장 가까운 시각이다', () => {
  for (const [line, want] of [['22:00~7:00 야간버스', '22:00~07:00'], ['밤 9시~12시 야경', '21:00~00:00'], ['오전 11시~2시 시장', '11:00~14:00'], ['오후 2~4시 시장', '14:00~16:00'], ['10-12시 시장', '10:00~12:00']]) {
    const s = takeTime(line, null)!.span
    assert.equal(spanText(s), want, line)
    assert.ok(s.end! > s.start && s.end! - s.start < 720, line)
  }
})
test('식사만 적은 줄과 한 줄에 적은 여러 일정', () => {
  assert.deepEqual(items(read('12/27\n점심 12시\n저녁 7시\n스시집')), ['1|12:00|점심', '1|19:00|스시집'])
  assert.deepEqual(items(read('12/27\n아사쿠사 10시, 점심 12시')), ['1|10:00|아사쿠사', '1|12:00|점심'])
  assert.deepEqual(items(read('12/27\n10시 우유, 빵 1,500엔')), ['1|10:00|우유, 빵 1,500엔'])
})
test('자정을 넘긴 시각과 건너뛴 날짜', () => {
  assert.deepEqual(read('12/27\n23:00 공항\n00:30 출발\n새벽 2시 경유').items.map((i) => i.span!.start / 60), [23, 24.5, 26])
  assert.deepEqual(read('12/27\n10:00 출발\n12/29\n9:00 귀국').days.map((d) => d.number), [1, 3])
})
test('오후 일정 뒤의 12시는 자정이다', () => {
  assert.deepEqual(read('12/27\n12시 점심\n7시 저녁\n12시 야식').items.map((i) => [i.span!.start / 60, i.span!.guessed]), [[12, false], [19, true], [24, true]])
})
