import test from 'node:test'
import assert from 'node:assert/strict'
import { measureTextWrap } from '@evenrealities/pretext'
import { QUESTION_MAX } from '../shared/protocol.ts'
import { LINE_WIDTH, QUESTION_LINES } from '../src/device.ts'
import { HOME } from '../src/nav.ts'
import { type Board, fitsLine, glassesView, questionText } from '../src/view.ts'

/** 그림 배치를 뺀 글 */
const words = ({ scene: _, ...text }: ReturnType<typeof glassesView>) => text
const board = (extra: Partial<Board> = {}): Board => ({
  code: 'B7KM2X', link: 'online', counts: { ok: 12, hard: 7, round: 1 },
  questions: [
    { id: 1, text: '하나', done: false, hidden: false },
    { id: 2, text: '가린 것', done: false, hidden: true },
    { id: 3, text: '셋', done: false, hidden: false },
  ],
  ...extra,
})

test('요약은 어려워요와 질문 수를 밝게, 이해했어요는 어둡게', () => {
  assert.deepEqual(words(glassesView(board(), HOME)), { layout: 'home', main: '어려워요 7 · 질문 2', sub: '이해했어요 12', subBright: false })
})

test('끊기면 마지막 값과 끊긴 사실을 함께 보여 준다', () => {
  const b = board({ link: 'lost' })
  assert.deepEqual(words(glassesView(b, HOME)), { layout: 'home', main: '어려워요 7 · 질문 2', sub: '연결 끊김 · 마지막 값입니다', subBright: true })
  assert.deepEqual(glassesView(b, { at: 'question', id: 1 }), { layout: 'question', main: '하나', sub: '질문 1/2 · 연결 끊김', subBright: true })
})

test('질문, 완료 확인, 폰에서 치운 질문', () => {
  assert.deepEqual(glassesView(board(), { at: 'question', id: 3 }), { layout: 'question', main: '셋', sub: '질문 2/2', subBright: false })
  assert.deepEqual(glassesView(board(), { at: 'confirm', id: 3, since: 0 }), { layout: 'question', main: '셋', sub: '답변 완료? 한 번 더 누르기', subBright: true })
  const gone = glassesView(board(), { at: 'question', id: 2 })
  assert.ok(!gone.main.includes('가린 것'))
})

test('어떤 상태에서도 빈 화면이 아니고 한 줄에 들어간다', () => {
  const big = { ok: 300, hard: 300, round: 1 }
  for (const b of [board({ code: null }), board({ link: 'ended' }), board({ link: 'connecting', counts: null }), board({ counts: big }), board({ link: 'lost', counts: big })]) {
    const v = glassesView(b, HOME)
    assert.ok(v.main && v.sub && fitsLine(v.main) && fitsLine(v.sub), JSON.stringify(v))
  }
})

test('이모지는 빼고, 글꼴에 없는 글자는 ?로 바꾼다', () => {
  assert.equal(questionText('정말요?👍🏽 👨‍👩‍👧 1️⃣번 🇰🇷'), '정말요? 1번')
  assert.equal(questionText('a < b & c > d'), 'a < b & c > d')
  assert.equal(questionText('`i++`와 a ≠ b'), "'i++'와 a ≠ b")
  assert.match(questionText('😀😀'), /폰에서 확인/)
  assert.match(questionText('ก'), /폰에서 확인/)
  assert.equal(questionText('a ก b'), 'a ? b', '빠진 글자가 있다는 것을 알린다')
})

test('최대 길이의 질문도 네 줄과 999바이트를 넘지 않는다', () => {
  const words = ['가', '반복문은', 'supercalifragilistic', 'W', '漢字', ' ', '-', '"', '왜?', 'i', '1,000']
  const cases = ['가'.repeat(QUESTION_MAX), 'W'.repeat(QUESTION_MAX), '漢'.repeat(QUESTION_MAX), 'W'.repeat(33) + ' ' + 'W'.repeat(33) + ' ' + 'W'.repeat(32)]
  let seed = 7
  const next = () => (seed = (seed * 48271) % 2147483647)
  for (let i = 0; i < 300; i++) {
    let s = ''
    while (s.length < QUESTION_MAX) s += words[next() % words.length]
    cases.push(s.slice(0, QUESTION_MAX))
  }
  for (const c of cases) {
    const text = questionText(c)
    assert.ok(measureTextWrap(text, LINE_WIDTH).lineCount <= QUESTION_LINES, text)
    assert.ok(new TextEncoder().encode(text).length <= 999)
  }
  assert.equal(questionText('가'.repeat(QUESTION_MAX)), '가'.repeat(QUESTION_MAX), '한글 100자는 줄이지 않는다')
  assert.match(questionText('漢'.repeat(150)), /^漢+…$/)
})
