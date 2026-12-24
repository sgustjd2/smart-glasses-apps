import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { readUnits, ScriptTracker } from '../src/tracker'

const units = (s: string) => readUnits(s).map(u => u.text).join('')

describe('읽는 소리로 바꾸기', () => {
  test('띄어쓰기와 문장부호를 무시한다', () => {
    expect(units('안녕하세요, 오늘은!')).toBe(units('안녕 하세요 오늘 은'))
  })
  test.each([
    ['3개', '세 개'], ['12명', '열두 명'], ['20살', '스무 살'], ['5시', '다섯 시'],
    ['2024년', '이천이십사 년'], ['15%', '십오 퍼센트'], ['80%', '팔십퍼센트'],
    ['1,000원', '천 원'], ['10000원', '만 원'], ['3.5배', '삼 점 오 배'], ['100', '백'],
    ['AI', '에이아이'],
  ])('%s = %s', (a, b) => expect(units(a)).toBe(units(b)))
  test('원문 위치를 가리킨다', () => {
    const s = '값은 15% 입니다'
    expect(s.slice(0, readUnits(s).filter(u => '십오퍼센트'.includes(u.text)).at(-1)!.end)).toBe('값은 15%')
  })
})

const SCRIPT = `오늘은 데이터 분석의 기본을 배웁니다. 먼저 자료를 3개 모아 보겠습니다.
그다음 Python으로 표를 만들고 평균을 구합니다. 평균은 전체를 더해서 개수로 나눈 값입니다.
세 번째로 그래프를 그려서 추세를 확인합니다. 마지막으로 결론을 한 문장으로 정리합니다.`
const after = (s: string) => SCRIPT.indexOf(s) + s.length
const near = (t: ScriptTracker, s: string, slack = 3) => {
  expect(t.position).toBeGreaterThanOrEqual(after(s) - slack)
  expect(t.position).toBeLessThanOrEqual(after(s) + slack)
}

describe('위치 따라가기', () => {
  test('시작 위치는 0이고 부분 결과를 따라 움직인다', () => {
    const t = new ScriptTracker(SCRIPT)
    expect(t.position).toBe(0)
    t.update('오늘은 데이터')
    near(t, '오늘은 데이터')
    t.update('오늘은 데이터 분석에 기본을 배')
    near(t, '기본을 배')
  })
  test('숫자 표기가 달라도 따라간다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.update('오늘은 데이터 분석의 기본을 배웁니다 먼저 자료를 세 개 모아')
    near(t, '3개 모아')
  })
  test('영어 용어를 다르게 들어도 지나간다', () => {
    for (const heard of ['파이썬으로', '하이 선으로', '']) {
      const t = new ScriptTracker(SCRIPT)
      t.moveTo(SCRIPT.indexOf('그다음'))
      t.update(`그다음 ${heard} 표를 만들고 평균을`)
      near(t, '표를 만들고 평균을')
    }
  })
  test.each([
    '아 여러분 점심은 맛있게 드셨나요 날씨가 정말 춥습니다',
    '제가 어제 시장에 갔는데 사과가 아주 비싸더라고요 그래서 그냥 왔습니다',
    '이건 시험에 꼭 나오니까 별표 치고 넘어가겠습니다',
  ])('애드리브 동안 멈추고 돌아오면 이어 간다: %s', adlib => {
    const t = new ScriptTracker(SCRIPT)
    let heard = '오늘은 데이터 분석의 기본을 배웁니다 '
    t.update(heard)
    const at = t.position
    for (const c of adlib) {
      t.update((heard += c))
      expect(Math.abs(t.position - at)).toBeLessThanOrEqual(8)
    }
    t.update(`${heard} 먼저 자료를 세 개 모아`)
    near(t, '3개 모아')
  })
  test('침묵(같은 결과 반복)에는 움직이지 않는다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.update('오늘은 데이터 분석의')
    const at = t.position
    for (let i = 0; i < 50; i++) t.update('오늘은 데이터 분석의')
    expect(t.position).toBe(at)
  })
  test('흔한 말끝만으로 건너뛰지 않는다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.update('오늘은 데이터')
    const at = t.position
    t.update('오늘은 데이터 그렇습니다 확인합니다 합니다')
    expect(t.position).toBeLessThan(at + 25)
  })
  test('멀리 건너뛰면 다시 찾는다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.update('오늘은 데이터 분석의 기본을 배웁니다 마지막으로 결론을 한 문장으로')
    near(t, '결론을 한 문장으로')
  })
  test('되돌아가면 다시 찾는다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.moveTo(SCRIPT.indexOf('마지막으로'))
    t.update('평균은 전체를 더해서 개수로 나눈 값')
    near(t, '나눈 값')
  })
  test('손으로 옮기면 이전 소리 때문에 되돌아가지 않는다', () => {
    const t = new ScriptTracker(SCRIPT)
    const a = '오늘은 데이터 분석의 기본을 배웁니다 먼저'
    t.update(a)
    const to = SCRIPT.indexOf('세 번째로')
    t.moveTo(to)
    t.update(a + ' 음')
    expect(t.position).toBe(to)
    t.update(a + ' 음 세 번째로 그래프를 그려서')
    near(t, '그래프를 그려서')
  })
  test('인식기가 다시 시작돼 글이 처음부터 와도 이어 간다', () => {
    const t = new ScriptTracker(SCRIPT)
    t.update('오늘은 데이터 분석의 기본을 배웁니다')
    t.update('')
    t.update('먼저 자료를 세 개 모아')
    near(t, '3개 모아')
  })
  test('빈 대본에서도 오류가 없다', () => {
    const t = new ScriptTracker('')
    t.update('안녕하세요')
    expect(t.position).toBe(0)
  })
  test('긴 대본도 빠르다(3만 자, 갱신 평균 20ms 이하)', () => {
    const t = new ScriptTracker(SCRIPT.repeat(200))
    let heard = ''
    const t0 = performance.now()
    for (let i = 0; i < 40; i++) t.update((heard += '데이터'))
    expect((performance.now() - t0) / 40).toBeLessThan(20)
  })
})

// 실제 인식 결과(오인식 포함). 문장이 끝나고 1초 뒤의 위치를 본다.
describe.each(['clean', 'fast', 'noisy', 'adlib', 'skip', 'back', 'check-adlib', 'check-skip'])('실제 인식 결과: %s', name => {
  const f = JSON.parse(readFileSync(new URL(`../lab/fixtures/${name}.json`, import.meta.url), 'utf8'))
  const script: string = f.script.join('\n')
  const starts = f.script.map((_: string, i: number) => f.script.slice(0, i).join('\n').length + (i ? 1 : 0))
  const run = (until: number) => {
    const t = new ScriptTracker(script)
    for (const e of f.events) if (e.t <= until) t.update(e.text)
    return t.position
  }
  let line = 0
  for (const seg of f.segments) {
    const adlib = seg.line === null
    if (!adlib) line = seg.line
    const want = line
    test(`${seg.end}초 ${adlib ? '애드리브 중 ' : ''}${want + 1}번째 문장`, () => {
      const pos = run(seg.end + 1)
      const end = starts[want] + f.script[want].length
      // 문장 끝에서 앞으로 14자, 뒤로 8자까지 허용(한 화면 안에 있는 오차)
      expect(pos).toBeGreaterThanOrEqual(end - 14)
      expect(pos).toBeLessThanOrEqual(end + 8)
    })
  }
})
