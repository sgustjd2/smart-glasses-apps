import { getTextWidth } from '@evenrealities/pretext'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { BODY_LINES, TAP_AFTER_SWIPE_MS, TEXT_MAX_BYTES, TEXT_WIDTH } from '../src/device'
import { wrapLines } from '../src/lines'
import { Prompter } from '../src/prompter'
import { nextUpdate, pageTop, rowsOf } from '../src/rows'

const LONG = Array.from({ length: 12 }, (_, i) => `${i + 1}번째 문단입니다. 오늘 배울 내용은 자료를 모으고 정리하고 해석하는 방법입니다.`).join('\n\n')

describe('줄 나누기', () => {
  test('모든 줄이 폭 안에 들고 원문을 가리킨다', () => {
    const lines = wrapLines(LONG + '\n' + '가'.repeat(100))
    for (const l of lines) {
      expect(getTextWidth(l.text)).toBeLessThanOrEqual(TEXT_WIDTH)
      expect((LONG + '\n' + '가'.repeat(100)).slice(l.start, l.end)).toBe(l.text)
    }
    expect(lines.map(l => l.text).join('').replace(/\s/g, '')).toBe((LONG + '가'.repeat(100)).replace(/\s/g, ''))
  })
  test('한 화면이 글 상자 한도를 넘지 않는다', () => {
    const lines = wrapLines('뷁'.repeat(500))
    expect(new TextEncoder().encode(lines.slice(0, BODY_LINES).map(l => l.text).join('\n')).length).toBeLessThanOrEqual(TEXT_MAX_BYTES)
  })
})

const texts = (p: Prompter) => p.view(0).rows.map(r => r.text)
const brightOf = (p: Prompter) => p.view(0).rows.filter(r => r.bright).map(r => r.text)

describe('프롬프터', () => {
  const make = (follow = true, position = 0) => new Prompter(LONG, position, { follow, charsPerMinute: 300 })

  test('대본이 없으면 안내를 보인다', () => {
    const p = new Prompter('', 0, { follow: true, charsPerMinute: 300 })
    p.toggle(0); p.swipe(1, 0); p.tick(1000)
    expect(p.view(0).rows[0]).toEqual({ text: '폰에서 대본을 넣어 주세요', bright: true })
  })
  test('멈춘 상태에서는 저절로 넘어가지 않는다', () => {
    const p = make()
    for (let t = 0; t < 60000; t += 500) p.tick(t)
    expect(p.position).toBe(0)
  })
  test('고정 속도는 분당 글자 수를 지킨다', () => {
    const p = make(false)
    p.toggle(0)
    for (let t = 500; t <= 60000; t += 500) p.tick(t)
    expect(p.position).toBeCloseTo(300, 0)
  })
  test('폰이 5분 잠들어도 한꺼번에 넘어가지 않는다', () => {
    const p = make(false)
    p.toggle(0); p.tick(500); p.tick(300000)
    expect(p.position).toBeLessThan(10)
  })
  test('음성이 준비되면 말로만 움직인다', () => {
    const p = make()
    p.voiceReady = true
    p.toggle(0)
    for (let t = 500; t <= 10000; t += 500) { p.sound(t); p.tick(t) }
    expect(p.position).toBe(0)
    p.heard('첫 번째 문단입니다 오늘 배울 내용은', 10000)
    expect(p.position).toBeGreaterThan(10)
  })
  test('인식기가 준비되지 않았거나 소리가 끊기면 고정 속도로 넘긴다', () => {
    const p = make()
    p.toggle(0)
    p.tick(1000)
    expect(p.position).toBeGreaterThan(0)
    p.voiceReady = true
    p.sound(1000)
    expect(p.following(2000)).toBe(true)
    const before = p.position
    for (let t = 1500; t <= 10000; t += 500) p.tick(t)
    expect(p.view(10000).status).toContain('고정 속도')
    expect(p.position).toBeGreaterThan(before)
  })
  describe('소리는 오지만 인식이 안 될 때', () => {
    const start = () => { const p = make(); p.voiceReady = true; p.toggle(0); return p }
    const play = (p: Prompter, from: number, to: number, speech: number, text?: (t: number) => string) => {
      for (let t = from; t <= to; t += 500) { p.sound(t, speech); if (text) p.heard(text(t), t); p.tick(t) }
    }
    test('말소리만 있고 글이 없으면 고정 속도로 넘긴다', () => {
      const p = start()
      play(p, 500, 20000, 500, () => '')
      expect(p.view(20000).status).toContain('고정 속도')
      expect(p.position).toBeGreaterThan(20)
    })
    test('오래 침묵하면 그대로 멈춰 있다', () => {
      const p = start()
      play(p, 500, 120000, 0)
      expect(p.position).toBe(0)
      expect(p.view(120000).status).toContain('음성')
    })
    test('애드리브는 글이 나오므로 멈춰 있다', () => {
      const p = start()
      play(p, 500, 30000, 500, t => '어제 저녁에 먹은 국수가 참 맛있었어요 '.repeat(Math.ceil(t / 3000)))
      expect(p.view(30000).status).toContain('음성')
      expect(p.position).toBeLessThan(15)
    })
    test('글이 다시 나오면 음성으로 돌아온다', () => {
      const p = start()
      play(p, 500, 12000, 500)
      expect(p.following(12000)).toBe(false)
      p.heard('자료를 모으고 정리하고 해석하는', 12000)
      expect(p.following(12000)).toBe(true)
    })
  })
  test.each([true, false])('밀기는 멈춤·재생과 상관없이 된다(재생 %s)', run => {
    const p = make()
    if (run) p.toggle(0)
    const first = texts(p)
    p.swipe(1, 0)
    expect(p.view(0).rows[0].text).toBe(first[BODY_LINES - 1])
    p.swipe(-1, 1000)
    expect(texts(p)).toEqual(first)
  })
  test('한 번 밀 때 겹쳐 온 이벤트는 무시한다', () => {
    const p = make()
    p.swipe(1, 0)
    const at = p.position
    p.swipe(1, 100); p.swipe(1, 390)
    expect(p.position).toBe(at)
    p.swipe(1, 500)
    expect(p.position).toBeGreaterThan(at)
  })
  test('저장한 위치에서 이어 간다', () => {
    const p = make(true, 200)
    expect(p.position).toBe(200)
    expect(p.view(0).rows).toEqual(new Prompter(LONG, 200, p.settings).view(0).rows)
    expect(p.running).toBe(false)
  })
  test('끝까지 가면 멈춰 있고, 다시 누르면 처음부터 시작한다', () => {
    const p = make(false, LONG.length)
    expect(p.view(0).rows.some(r => r.bright && r.text.trim())).toBe(true)
    p.toggle(0)
    expect(p.position).toBe(0)
  })

  test('연속으로 민 직후의 누르기는 무시하고, 충분히 지난 누르기는 받는다', () => {
    const p = make(false)
    p.toggle(0)
    p.swipe(1, 5000)
    p.swipe(1, 5200) // 겹쳐서 무시된 밀기도 밀기로 친다
    p.toggle(5200 + TAP_AFTER_SWIPE_MS - 1)
    expect(p.running).toBe(true)
    p.toggle(5200 + TAP_AFTER_SWIPE_MS)
    expect(p.running).toBe(false)
  })
})

describe('밝은 줄', () => {
  const SHORT = Array.from({ length: 9 }, (_, i) => `${'가나다라마바사아자'[i].repeat(6)}`).join('\n')
  const lines = SHORT.split('\n')
  const at = (i: number) => SHORT.indexOf(lines[i])
  const make = (follow = false) => new Prompter(SHORT, 0, { follow, charsPerMinute: 420 })

  test('고정 속도: 밝은 줄이 차례로 내려가고, 글은 세 줄마다 바뀐다', () => {
    const p = make()
    p.toggle(0)
    const seen: string[] = [], pages: string[] = []
    for (let t = 0; t < 15000; t += 250) {
      p.tick(t)
      const [b] = brightOf(p)
      expect(brightOf(p)).toHaveLength(1)
      if (seen.at(-1) !== b) seen.push(b)
      if (pages.at(-1) !== texts(p)[0]) pages.push(texts(p)[0])
    }
    expect(seen).toEqual(lines)
    expect(pages).toEqual([lines[0], lines[3], lines[6]])
  })
  test('마지막 줄이 아니면 다음 줄이 늘 어둡게 미리 보인다', () => {
    for (let i = 0, top = 0; i < 8; i++) {
      top = pageTop(i, top, 9)
      const rows = rowsOf(lines, i, top)
      const b = rows.findIndex(r => r.bright)
      expect(rows[b].text).toBe(lines[i])
      expect(rows[b + 1]).toEqual({ text: lines[i + 1], bright: false })
    }
  })
  test('밀기, 되돌리기, 건너뛰기 뒤에도 읽을 줄이 밝다', () => {
    const p = make()
    p.swipe(1, 0)
    expect(brightOf(p)).toEqual([lines[3]])
    p.swipe(-1, 1000)
    expect(brightOf(p)).toEqual([lines[0]])
    expect(brightOf(new Prompter(SHORT, at(7), p.settings))).toEqual([lines[7]])
  })
  test('상자 갱신 순서: 읽을 줄을 먼저 밝히고 겹친 줄을 바로 지운다', () => {
    const shown = rowsOf(lines, 2, 0), wanted = rowsOf(lines, 3, 3)
    const order: number[] = []
    for (let i; (i = nextUpdate(shown, wanted)) >= 0; ) { order.push(i); shown[i] = wanted[i] }
    expect(order).toEqual([0, 3, 1, 2])
    expect(shown).toEqual(wanted)
    expect(nextUpdate(rowsOf(lines, 0, 0), rowsOf(lines, 1, 0))).toBe(1) // 글이 그대로면 밝기만 두 번 바꾼다
  })

  test.each(['adlib', 'check-adlib'])('실제 인식 결과(%s): 애드리브 동안 밝은 줄이 그대로다', name => {
    const f = JSON.parse(readFileSync(new URL(`../lab/fixtures/${name}.json`, import.meta.url), 'utf8'))
    const p = new Prompter(f.script.join('\n'), 0, { follow: true, charsPerMinute: 300 })
    p.voiceReady = true
    p.toggle(0)
    const adlibs = f.segments.filter((s: any) => s.line === null)
    const during: string[][] = adlibs.map(() => [])
    for (let t = 0; t < 70; t += 0.1) {
      p.sound(t * 1000)
      for (const e of f.events) if (Math.abs(e.t - t) < 0.05) p.heard(e.text, t * 1000)
      p.tick(t * 1000)
      adlibs.forEach((s: any, i: number) => { if (t > s.start + 1 && t < s.end + 0.3) during[i].push(brightOf(p)[0]) })
    }
    for (const d of during) expect(new Set(d).size).toBe(1)
  })
})
