import test from 'node:test'
import assert from 'node:assert/strict'
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext'
import { LINE_WIDTH, MAIN_LINES, SUB_LINES } from '../src/device.ts'
import { type Screen, type State, initialState } from '../src/flow.ts'
import { type Card, defaultSettings, groupsOf, mineCard } from '../src/phrases.ts'
import { type GlassesView, glassesView, pagesOf, wrap } from '../src/view.ts'

const state = (screen: Screen, extra: Partial<State> = {}): State => ({
  ...initialState(), groups: groupsOf(defaultSettings()), screen, ...extra,
})
const on = (card: Card, extra: Partial<Extract<Screen, { name: 'card' }>> = {}) =>
  glassesView(state({ name: 'card', card, origin: null, page: 0, sound: 'off', speakId: 0, result: null, ...extra }), card.lang)

function fits(v: GlassesView, label: string) {
  const limits = { head: 1, main: MAIN_LINES, sub: SUB_LINES }
  for (const [key, max] of Object.entries(limits) as ['head' | 'main' | 'sub', number][]) {
    assert.ok(v[key], `${label} ${key} 비어 있음`)
    assert.ok(measureTextWrap(v[key], LINE_WIDTH).lineCount <= max, `${label} ${key}: ${v[key]}`)
    assert.ok(new TextEncoder().encode(v[key]).length <= 999)
  }
}

const water: Card = { lang: 'ja', ko: '물 좀 주세요', text: 'お水をください', pron: '오미즈오 쿠다사이' }

test('일본어는 발음이 밝은 자리에, 일본어와 한국어가 어두운 자리에 나온다', () => {
  const v = on(water)
  assert.equal(v.main, '오미즈오 쿠다사이')
  assert.equal(v.sub, 'お水をください\n물 좀 주세요')
})

test('발음을 모르면 지어내지 않는다', () => {
  const v = on({ ...water, pron: null })
  assert.equal(v.main, '발음 모름')
  assert.match(v.sub, /お水をください/)
})

test('영어는 영어 문장이 밝은 자리에 나온다', () => {
  const v = on({ lang: 'en', ko: '물 좀 주세요', text: 'Some water, please.', pron: null })
  assert.equal(v.main, 'Some water, please.')
  assert.equal(v.sub, '물 좀 주세요')
})

test('모든 기본 문장과 목록이 상자를 넘지 않는다', () => {
  for (const lang of ['ja', 'en'] as const) {
    const groups = groupsOf({ ...defaultSettings(), lang })
    for (let i = 0; i < groups.length; i++) fits(glassesView(state({ name: 'menu', index: i }, { groups }), lang), `menu ${i}`)
    groups.forEach((g, group) => g.phrases.forEach((p, index) => {
      fits(glassesView(state({ name: 'list', group, index }, { groups }), lang), p.id)
      assert.equal(pagesOf(p), 1, p.id)
      for (const sound of ['off', 'arming', 'starting', 'on'] as const) fits(on(p, { sound }), p.id)
      for (const result of ['done', 'untested', 'blocked', 'noVoice', 'failed'] as const) fits(on(p, { result }), p.id)
    }))
  }
})

const ko = '어제 여기에 우산을 두고 갔는데 혹시 보관하고 계신가요? 검은색 긴 우산이고 손잡이에 이름표가 붙어 있어요'
const LONG = {
  ja: {
    ko, text: '昨日ここに傘を忘れたのですが、もしかして保管していますか？黒くて長い傘で、持ち手に名札が付いています。',
    reading: 'きのう ここ|に かさ|を わすれた の|です|が、 もしかして ほかん して いますか？ くろくて ながい かさ|で、 / もちて|に なふだ|が ついて います。',
  },
  en: {
    ko, reading: '',
    text: 'I left my umbrella here yesterday. Do you happen to have it? It is a long black umbrella with a name tag on the handle.',
  },
}

test('긴 문장은 쪽으로 나뉘고, 이어 붙이면 빠진 글자가 없다', () => {
  for (const lang of ['ja', 'en'] as const) {
    const card = mineCard({ lang, ...LONG[lang] })
    const pages = pagesOf(card)
    assert.ok(pages > 1)
    const shown: string[] = []
    for (let page = 0; page < pages; page++) {
      const v = on(card, { page })
      fits(v, `${lang} ${page}`)
      // 소리 안내가 떠도 쪽 번호까지 한 줄에 들어간다.
      for (const result of ['done', 'untested', 'blocked', 'noVoice', 'failed'] as const) fits(on(card, { page, result }), `${lang} ${page} ${result}`)
      assert.match(on(card, { page, result: 'blocked' }).head, new RegExp(`${page + 1}/${pages}쪽$`))
      shown.push(v.main)
    }
    const plain = (t: string) => t.replace(/\s/g, '')
    assert.equal(plain([...new Set(shown)].join('')), plain(lang === 'ja' ? card.pron! : card.text))
  }
})

test('줄바꿈은 폭을 넘지 않고, 일본어 부호로 줄을 시작하지 않는다', () => {
  for (const text of ['あ'.repeat(27) + 'い。' + 'う'.repeat(30), '가'.repeat(100), 'word '.repeat(40)]) {
    const lines = wrap(text)
    assert.ok(lines.length > 1)
    for (const line of lines) {
      assert.ok(getTextWidth(line) <= LINE_WIDTH)
      assert.doesNotMatch(line, /^[、。！？ー]/)
    }
    assert.equal(lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''))
  }
})

test('끊어 읽기 표시로 줄을 시작하지 않는다', () => {
  for (let n = 1; n < 60; n++) {
    for (const line of wrap(`${'가 '.repeat(n)}/ 나다라마바사 / 아자차`)) assert.doesNotMatch(line, /^\//)
  }
})

test('소리 안내는 실제 상태를 말한다', () => {
  assert.match(on(water, { sound: 'starting' }).head, /요청함/)
  assert.match(on(water, { sound: 'on' }).head, /읽는 중/)
  assert.match(on(water, { result: 'done' }).head, /다 읽음.*무음 모드/)
  assert.match(on(water, { result: 'untested' }).head, /소리 시험/)
  assert.match(on(water, { result: 'noVoice' }).head, /음성이 없음/)
})

test('문장이 하나도 없어도 빈 화면이 아니다', () => {
  fits(glassesView(state({ name: 'menu', index: 0 }, { groups: [] }), 'ja'), 'empty')
})
