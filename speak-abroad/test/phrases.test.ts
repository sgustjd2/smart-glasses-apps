import test from 'node:test'
import assert from 'node:assert/strict'
import { getAdvW } from '@evenrealities/pretext'
import { kanaToHangul } from '../src/kana.ts'
import { BUILT_IN, MINE_GROUP, defaultSettings, groupsOf, parseSettings } from '../src/phrases.ts'

const all = BUILT_IN.flatMap(([, phrases]) => phrases)

test('기본 문장은 30개가 넘고 번호가 겹치지 않는다', () => {
  assert.ok(all.length >= 30)
  assert.equal(new Set(all.map(([id]) => id)).size, all.length)
})

test('기본 일본어 문장은 모두 발음이 있고, 읽는 법의 가나가 원문의 가나와 어긋나지 않는다', () => {
  for (const [id, , ja, reading] of all) {
    assert.ok(kanaToHangul(reading), id)
    const plain = reading.replace(/[\s|/]/g, '')
    // 한자와 로마자 자리는 아무 가나로 보고 맞춰 본다
    const pattern = ja.replace(/[A-Za-z-]+|[一-龯々]+/g, '.+')
    assert.match(plain, new RegExp(`^${pattern}$`), id)
  }
})

// 2026-12-24에 장음, 촉음, ん, 조사, 숫자 읽기를 하나씩 확인한 값이다. 원어민 검수는 아니다.
const PRONUNCIATION: Record<string, string> = {
  f1: '후타리데스', f2: '메뉴-오 쿠다사이', f3: '코레오 쿠다사이', f4: '오스스메와 난데스카?', f5: '카라쿠 시나이데 쿠다사이',
  f6: '오미즈오 쿠다사이', f7: '오카이케-오 / 오네가이 시마스',
  t1: '코노 덴샤와 / 신주쿠니 이키마스카?', t2: '킷푸와 도코데 카에마스카?', t3: '도코데 노리카에마스카?',
  t4: '코노 주-쇼마데 / 오네가이 시마스', t5: '코코데 오로시테 쿠다사이', t6: '슈-뎅와 난지데스카?',
  h1: '쳇쿠잉오 오네가이 시마스', h2: '요야쿠 시테 이마스', h3: '니모츠오 / 아즈캇테 모라에마스카?',
  h4: '와이화이노 파스와-도와 / 난데스카?', h5: '타오루오 / 모- 스코시 쿠다사이', h6: '쳇쿠아우토와 / 난지마데데스카?',
  s1: '코레와 이쿠라데스카?', s2: '시차쿠 시테모 이-데스카?', s3: '못토 오-키- 사이즈와 / 아리마스카?', s4: '카-도와 츠카에마스카?',
  s5: '멘제- 데키마스카?', s6: '미테 이루 다케데스',
  d1: '스미마센', d2: '에키와 도코데스카?', d3: '토이레와 도코데스카?', d4: '아루이테 / 도노 쿠라이 카카리마스카?',
  d5: '치즈데 오시에테 쿠다사이', d6: '코노 치카쿠니 / 콤비니와 아리마스카?',
  e1: '테츠닷테 쿠다사이', e2: '미치니 마요이마시타', e3: '사이후오 나쿠시마시타', e4: '캉코쿠고가 하나세루 히토와 / 이마스카?',
  e5: '윳쿠리 하나시테 쿠다사이', e6: '니홍고가 하나세마센', e7: '아리가토- 고자이마스', e8: '타스케테 쿠다사이!',
}

test('기본 문장의 한글 발음이 확인한 값과 같고, 긴 문장에는 끊어 읽을 곳이 있다', () => {
  for (const [id, , , reading] of all) {
    const pron = kanaToHangul(reading)!
    assert.equal(pron, PRONUNCIATION[id], id)
    if (pron.match(/[가-힣-]/g)!.length > 12) assert.match(pron, / \/ /, id)
  }
  assert.equal(Object.keys(PRONUNCIATION).length, all.length)
})

test('기본 문장의 글자는 모두 안경 글꼴에 있다', () => {
  assert.equal(getAdvW('\u{20BB7}'.codePointAt(0)!), getAdvW(0x10ffff), '없는 글자를 가려내는 값')
  for (const [id, ko, ja, reading, en] of all) {
    for (const c of ko + ja + kanaToHangul(reading) + en) {
      assert.notEqual(getAdvW(c.codePointAt(0)!), getAdvW(0x10ffff), `${id} ${c}`)
    }
  }
})

test('추가한 문장은 고른 언어에서만 맨 앞 묶음으로 나온다', () => {
  const s = { ...defaultSettings(), mine: [{ id: 'm1', lang: 'ja' as const, ko: '물', text: '水', reading: '' }] }
  assert.deepEqual(groupsOf(s)[0], {
    name: MINE_GROUP, phrases: [{ id: 'm1', lang: 'ja', ko: '물', text: '水', pron: null }],
  })
  assert.notEqual(groupsOf({ ...s, lang: 'en' })[0].name, MINE_GROUP)
})

test('지운 기본 문장은 나오지 않고, 다 지운 묶음은 사라진다', () => {
  const [name, phrases] = BUILT_IN[0]
  const s = { ...defaultSettings(), removed: phrases.map(([id]) => id) }
  assert.ok(!groupsOf(s).some((g) => g.name === name))
  assert.deepEqual(groupsOf({ ...s, removed: all.map(([id]) => id) }), [])
})

test('저장값이 깨져도 기본값으로 연다', () => {
  for (const raw of ['', 'x', 'null', '3', '[]']) assert.deepEqual(parseSettings(raw), defaultSettings())
  const s = parseSettings(JSON.stringify({ lang: 'en', rate: 9, mine: [{ id: 'a' }, null], removed: ['f1', 2] }))
  assert.deepEqual(s, { lang: 'en', rate: 0.8, mine: [], removed: ['f1'] })
})

test('저장했다가 다시 열어도 그대로다', () => {
  const s = {
    lang: 'en' as const, rate: 1, removed: ['f1'],
    mine: [{ id: 'm1', lang: 'ja' as const, ko: '물', text: '水', reading: 'みず' }],
  }
  assert.deepEqual(parseSettings(JSON.stringify(s)), s)
})
