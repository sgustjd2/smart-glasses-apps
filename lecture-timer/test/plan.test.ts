import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHeading, parsePlan } from '../src/plan.ts'

/** '이름=시간' 목록으로 줄여 비교한다. 시간이 없으면 ?, 확실하지 않으면 ?? */
const brief = (text: string) =>
  parsePlan(text).sections.map((s) => `${s.name}=${s.minutes ?? (s.unclear ? '??' : '?')}`)

test('제목 끝의 시간을 읽는다', () => {
  for (const [raw, name, minutes] of [
    ['도입 (10분)', '도입', 10], ['도입（10분）', '도입', 10], ['도입 [10분]', '도입', 10], ['도입 - 10분', '도입', 10],
    ['실습 (1시간 20분)', '실습', 80], ['실습 1.5시간', '실습', 90], ['3장 정리 (2시간)', '3장 정리', 120],
  ] as const) assert.deepEqual(parseHeading(raw), { name, minutes, unclear: false }, raw)
})

test('확실하지 않은 시간은 추측하지 않는다', () => {
  for (const raw of ['도입 (10~15분)', '도입 10-15분', '도입 (약 10분)', '시작 3시 30분', '도입 1,200분', '도입 (0분)', '도입 (601분)']) {
    assert.deepEqual(parseHeading(raw), { name: raw, minutes: null, unclear: true }, raw)
  }
  assert.deepEqual(parseHeading('도입'), { name: '도입', minutes: null, unclear: false })
})

test('# 제목으로 나누고 본문은 버린다', () => {
  assert.deepEqual(brief('# 도입 (10분)\n인사\n쉬는 시간 (5분)\n# 실습\n- 따라 하기'), ['도입=10', '실습=?'])
})

test('하나뿐인 큰 제목은 강의 제목으로 보고 구간 단계를 고른다', () => {
  const { sections, notices } = parsePlan('# 파이썬 기초\n## 도입 (10분)\n### 인사 (3분)\n## 실습 (20분)')
  assert.deepEqual(sections.map((s) => s.name), ['도입', '실습'])
  assert.ok(notices.some((n) => n.includes('파이썬 기초')))
  assert.ok(notices.some((n) => n.includes('인사 (3분)')))
})

test('시간이 두 번 이상 적힌 단계를 먼저, 없으면 두 번 이상 나온 단계를 고른다', () => {
  assert.deepEqual(brief('# 1부\n## 가 (5분)\n## 나 (5분)\n# 2부'), ['가=5', '나=5'])
  assert.deepEqual(brief('# 제목\n## 가\n## 나'), ['가=?', '나=?'])
  assert.deepEqual(brief('# 하나'), ['하나=?'])
})

test('코드 블록 안의 #은 제목이 아니다', () => {
  assert.deepEqual(brief('# 가 (5분)\n```python\n# 주석 (9분)\n~~~\n# 주석\n```\n# 나 (5분)'), ['가=5', '나=5'])
  assert.deepEqual(brief('# 가 (5분)\n\t~~~~\n\t# 주석\n\t~~~\n\t# 주석\n\t~~~~\n# 나 (5분)'), ['가=5', '나=5'])
  assert.deepEqual(brief('```\n주석 (9분)\n```\n가 (5분)'), ['가=5'])
})

test('닫히지 않은 코드 블록이 있으면 알린다', () => {
  const { sections, notices } = parsePlan('# 가 (5분)\n```\n# 나 (5분)')
  assert.equal(sections.length, 1)
  assert.ok(notices.some((n) => n.includes('코드')))
})

test('띄어쓰기 없는 #태그와 빈 제목은 제목이 아니다', () => {
  assert.deepEqual(brief('#태그\n#\n##  \n# 가 (5분)'), ['가=5'])
})

test('#이 없으면 줄 끝 괄호에 시간이 있는 짧은 줄만 제목으로 본다', () => {
  const text = '파이썬 기초\n도입 (10분)\n쉬는 시간은 10분\n이어서 5분\n설명을 듣습니다. (3분)\n실습 [1시간]\n' + '가'.repeat(41) + ' (5분)'
  assert.deepEqual(brief(text), ['도입=10', '실습=60'])
  assert.ok(parsePlan(text).notices.length > 0)
})

test('#이 없어도 확실하지 않은 시간은 비워서 보여 준다', () => {
  assert.deepEqual(brief('도입 (10~15분)\n실습 (20분)\n정리 (10분 내외)'), ['도입 (10~15분)=??', '실습=20', '정리 (10분 내외)=??'])
})

test('#이 없을 때 글머리 목록은 다른 제목 줄이 없을 때만 구간으로 본다', () => {
  const mixed = parsePlan('도입 (10분)\n- 인사 (3분)\n실습 (20분)')
  assert.deepEqual(mixed.sections.map((s) => s.name), ['도입', '실습'])
  assert.ok(mixed.notices.some((n) => n.includes('목록')))
  assert.deepEqual(brief('- 도입 (10분)\n• 실습 (20분)'), ['도입=10', '실습=20'])
  assert.deepEqual(brief('1. 도입 (10분)\n- 인사 (3분)\n2. 실습 (20분)'), ['1. 도입=10', '2. 실습=20'])
})

test('#이 없을 때 번호 붙은 제목과 번호 없는 제목을 함께 쓴다', () => {
  assert.deepEqual(brief('1. 도입 (10분)\n2. 이론 (30분)\n쉬는 시간 (10분)\n3. 실습 (20분)'),
    ['1. 도입=10', '2. 이론=30', '쉬는 시간=10', '3. 실습=20'])
})

test('# 제목에 시간이 없고 시간이 적힌 다른 줄이 있으면 알린다', () => {
  const lost = parsePlan('# 주석\n도입 (10분)\n실습 (20분)')
  assert.deepEqual(lost.sections.map((s) => s.name), ['주석'])
  assert.ok(lost.notices.some((n) => n.includes('줄 2개')))
  assert.deepEqual(parsePlan('# 가 (5분)\n도입 (10분)').notices, [])
})

test('찾은 구간이 없으면 만들지 않는다', () => {
  for (const text of ['', '  \n\n', '그냥 본문입니다.\n쉬는 시간은 10분', '| 도입 (10분) |']) assert.deepEqual(brief(text), [], text)
})

test('마크다운 기호를 뺀다', () => {
  for (const [raw, expected] of [
    ['# **도입** (10분)', '도입=10'], ['# **도입 (10분)**', '도입=10'], ['# ***도입*** `(10분)`', '도입=10'],
    ['# __도입__ ~~옛 이름~~ (10분) ##', '도입 옛 이름=10'], ['# [도입](https://a.b/c_(d)) (10분)', '도입=10'],
    ['# [실습](10분)', '[실습]=10'], ['# <u>도입</u> \\(10분\\)', '도입=10'], ['# 도입 (10\\~15분)', '도입 (10~15분)=??'],
    ['# snake_case_name 2 * 3 * 4 (10분)', 'snake_case_name 2 * 3 * 4=10'], ['# C# 기초 (10분)', 'C# 기초=10'],
    ['**도입 (10분)**', '도입=10'], ['# \\*별표\\* _가_ _나_ (10분)', '*별표* 가 나=10'],
  ]) assert.deepEqual(brief(raw), [expected], raw)
})

test('줄바꿈 종류, 특수 공백, 풀어 쓴 한글을 처리한다', () => {
  const expected = ['도입=10', '실습=20']
  assert.deepEqual(brief('# 도입 (10분)\r\n# 실습 (20분)'), expected)
  assert.deepEqual(brief('# 도입 (10분)\r# 실습 (20분)'), expected)
  assert.deepEqual(brief('# 도입 (10분)\u2028# 실습 (20분)'), expected)
  assert.deepEqual(brief('\uFEFF#\u00A0도입\u3000(10\u00A0분)\u200B\n\u200B#\u2003실습 (20분) '), expected)
  assert.deepEqual(brief('# 도입 (10분)\n# 실습 (20분)'.normalize('NFD')), expected)
})
