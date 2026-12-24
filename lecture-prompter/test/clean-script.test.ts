import { expect, test } from 'vitest'
import { cleanScript, parseHeading } from '../src/clean-script'

const clean = (raw: string) => cleanScript(raw).text

test.each([
  ['# 도입 (10분)', '도입'],
  ['## 도입 10분', '도입'],
  ['### 실습 - 1시간 30분', '실습'],
  ['## **도입 (10분)**', '도입'],
  ['## **도입** (10분)', '도입'],
  ['  # 접은 제목 5분', '접은 제목'],
  ['> ## 인용 속 제목 (5분)', '인용 속 제목'],
  ['# 제목', '제목'],
  // 확실하지 않은 시간은 둔다
  ['## 질문 10~15분', '질문 10~15분'],
  ['## 시작 3시 30분', '시작 3시 30분'],
  ['## 도입 (약 10분)', '도입 (약 10분)'],
  ['## 10분', '10분'],
])('제목은 이름만 남긴다: %s', (raw, want) => expect(clean(raw)).toBe(want))

test.each([
  ['도입 (10분)', '도입'],
  ['1. 도입（10분）', '1. 도입'],
  ['실습 [1시간 30분]', '실습'],
])('#이 사라진 제목은 줄 끝 괄호에 시간이 있을 때만 정리한다: %s', (raw, want) => expect(clean(raw)).toBe(want))

test.each([
  '쉬는 시간은 10분',
  '쉬는 시간은 10분입니다.',
  '여기서 잠깐 쉬겠습니다. (10분)',
  '(10분)',
  '도입 (10~15분)',
  '도입 (3시 30분)',
  '이번에는 모둠별로 자료를 읽고 서로 다른 점을 찾아 정리한 뒤 한 사람씩 발표해 보겠습니다 (10분)',
  '3 * 4 = 12',
  '3*4*5 = 60',
  '가로*세로*높이',
  '2**3과 4**2를 비교합니다',
  'snake_case와 my_file_name을 씁니다',
  '파이썬의 __init__ 함수',
  '네~~ 좋아요~~',
  '안녕~~하세요~~',
  '#해시태그 하나',
  '-5도입니다',
  '표[1](그림 참고)',
  '1. 첫째\n2. 둘째',
  '첫 줄  \r\n\r\n\r\n  둘째 줄\t\n',
  '',
])('평범한 글은 한 글자도 바꾸지 않는다: %j', raw => {
  expect(cleanScript(raw)).toEqual({ text: raw, removed: [] })
})

test.each([
  ['**굵게** *기울임* ***둘 다*** ~~취소~~', '굵게 기울임 둘 다 취소'],
  ['이것**만**은 _꼭_ 기억하세요', '이것만은 꼭 기억하세요'],
  ['**3 * 4 = 12**', '3 * 4 = 12'],
  ['- 사과\n\t- 배\n* 감\n• 귤', '사과\n배\n감\n귤'],
  ['- [ ] 할 일\n- [x] 한 일', '할 일\n한 일'],
  ['- 실습 (10분)', '실습 (10분)'],
  ['1. **첫째**\n2. 둘째', '1. 첫째\n2. 둘째'],
  ['> 인용', '인용'],
  ['[링크](https://a.b/x_(y)) 참고', '링크 참고'],
  ['[하위](%ED%95%98.md)', '하위'],
  ['앞\n\n![그림](my image.png)\n\n뒤', '앞\n\n뒤'],
  ['앞\n\n---\n\n뒤', '앞\n\n뒤'],
  ['`snake_case`와 `**kwargs`', 'snake_case와 **kwargs'],
  ['3 \\* 4, snake\\_case', '3 * 4, snake_case'],
  ['```python\n# 주석\na = b * c\n```', '# 주석\na = b * c'],
  ['# 제목\r\n\r\n본문', '제목\n\n본문'],
])('기호만 뺀다: %j', (raw, want) => expect(clean(raw)).toBe(want))

test('닫히지 않은 코드 표시 뒤의 글도 정리한다', () => {
  expect(clean('```\n- 사과')).toBe('```\n사과')
})

test('무엇을 뺐는지 겹치지 않게 알린다', () => {
  expect(cleanScript('# 도입 (10분)\n- **가**\n- 나\n# 실습 5분').removed).toEqual(['제목 기호(#)', '제목의 시간', '글머리표', '굵게·기울임 기호'])
})

test('이미 정리한 글을 다시 정리해도 그대로다', () => {
  const once = clean('# 도입 (10분)\n\n- **가** 나\n\n1. 다\n\n## 실습 1시간')
  expect(cleanScript(once)).toEqual({ text: once, removed: [] })
})

test('긴 강의안도 금방 정리한다', () => {
  const start = performance.now()
  clean('*_`[~'.repeat(4000) + '\n' + '# 제목 (10분)\n- **가나다** 라마바\n'.repeat(5000))
  expect(performance.now() - start).toBeLessThan(1000)
})

// lecture-import/test/convert.test.ts와 같은 사례
test('시간 읽기는 강의안 불러오기와 같다', () => {
  for (const [raw, name, minutes] of [['도입 [10 분]', '도입', 10], ['도입: 10분', '도입', 10], ['실습 1.5시간', '실습', 90], ['Part 1 - 10분', 'Part 1', 10], ['1교시 50분', '1교시', 50], ['10분', '10분', 10]] as const) {
    expect(parseHeading(raw)).toEqual({ name, minutes, unclear: false })
  }
  expect(parseHeading('도입 1,200분')).toEqual({ name: '도입 1,200분', minutes: null, unclear: true })
})
