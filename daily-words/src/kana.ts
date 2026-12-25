// 가나를 한글 발음으로 바꾼다. 확실히 읽을 수 없으면 null을 돌려준다.
//
// 읽는 법은 낱말마다 띄어 쓴다: 'これ は いくら です か'
// '|'는 띄지 않고 끊는다. 끊은 곳에서는 소리를 길게 잇지 않고(おも|う), 홀로 남은 は·へ는 조사로 읽는다(こんにち|は).
// '/'는 숨을 쉬듯 끊어 읽을 곳이다. 앞뒤를 띄어 쓴다.
// 긴 소리는 '-'로 적는다.

type Sound = { hangul: string; vowel: Vowel }
type Vowel = 'a' | 'i' | 'u' | 'e' | 'o'

const VOWELS: Vowel[] = ['a', 'i', 'u', 'e', 'o']
const LONE_VOWEL: Record<Vowel, string> = { a: '아', i: '이', u: '우', e: '에', o: '오' }

const SOUNDS = new Map<string, Sound>()
/** 다섯 글자씩 あいうえお 순서. 없는 자리는 '.' */
function row(kana: string, hangul: string) {
  ;[...kana].forEach((k, i) => {
    if (k !== '.') SOUNDS.set(k, { hangul: [...hangul][i], vowel: VOWELS[i] })
  })
}
row('あいうえお', '아이우에오')
row('かきくけこ', '카키쿠케코')
row('がぎぐげご', '가기구게고')
row('さしすせそ', '사시스세소')
row('ざじずぜぞ', '자지즈제조')
row('たちつてと', '타치츠테토')
row('だぢづでど', '다지즈데도')
row('なにぬねの', '나니누네노')
row('はひふへほ', '하히후헤호')
row('ばびぶべぼ', '바비부베보')
row('ぱぴぷぺぽ', '파피푸페포')
row('まみむめも', '마미무메모')
row('や.ゆ.よ', '야.유.요')
row('らりるれろ', '라리루레로')
row('わ...を', '와...오')
row('..ゔ..', '..부..')

/** 뒤에 작은 글자가 붙는 소리 */
function combo(base: string, small: string, hangul: string) {
  ;[...small].forEach((s, i) => {
    const vowel = ({ ゃ: 'a', ゅ: 'u', ょ: 'o', ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' } as const)[s]!
    SOUNDS.set(base + s, { hangul: [...hangul][i], vowel })
  })
}
for (const [base, hangul] of Object.entries({
  き: '캬큐쿄', ぎ: '갸규교', し: '샤슈쇼', じ: '자주조', ち: '차추초', ぢ: '자주조', に: '냐뉴뇨',
  ひ: '햐휴효', び: '뱌뷰뵤', ぴ: '퍄퓨표', み: '먀뮤묘', り: '랴류료',
})) combo(base, 'ゃゅょ', hangul)
combo('ふ', 'ぁぃぇぉ', '화휘훼훠')
combo('ゔ', 'ぁぃぇぉ', '바비베보')
combo('う', 'ぃぇぉ', '위웨워')
combo('し', 'ぇ', '셰')
combo('じ', 'ぇ', '제')
combo('ち', 'ぇ', '체')
combo('て', 'ぃ', '티')
combo('で', 'ぃゅ', '디듀')
combo('と', 'ぅ', '투')
combo('ど', 'ぅ', '두')
combo('つ', 'ぁぇぉ', '차체초')

/** 이 모음 뒤에 이 글자가 오면 앞 소리를 길게 낸다 */
const LONG: Record<Vowel, string> = { a: 'あ', i: 'い', u: 'う', e: 'えい', o: 'おう' }

const PUNCTUATION: Record<string, string> = {
  '/': '/', '、': ',', '，': ',', ',': ',', '。': '.', '．': '.', '.': '.', '？': '?', '?': '?', '！': '!', '!': '!',
}

/** 띄어 쓴 낱말 전체가 이것이면 조사로 읽는다 */
const PARTICLES: Record<string, string> = {
  は: '와', へ: '에', では: '데와', には: '니와', とは: '토와', こんにちは: '콘니치와', こんばんは: '콤방와',
}

const FINAL = { ㄴ: 4, ㅁ: 16, ㅅ: 19, ㅇ: 21 }
const withFinal = (syllable: string, final: keyof typeof FINAL) =>
  String.fromCharCode(syllable.charCodeAt(0) + FINAL[final])

const toHiragana = (text: string) =>
  text.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))

/** 가나 낱말 하나. 읽을 수 없으면 null. after는 띄지 않고 바로 이어지는 소리 */
function readWord(word: string, after = ''): string | null {
  if (word in PARTICLES) return PARTICLES[word]
  const out: string[] = []
  let last = null as Vowel | null
  /** 방금 낸 소리를 더 늘일 수 있는지 */
  let canStretch = false

  const close = (final: keyof typeof FINAL): boolean => {
    const syllable = out.pop()
    if (!syllable || !last) return false
    out.push(withFinal(syllable === '-' ? LONE_VOWEL[last] : syllable, final))
    last = null
    return true
  }

  for (let i = 0; i < word.length; i++) {
    const c = word[i]
    if (c === 'ー' || (canStretch && last && LONG[last].includes(c))) {
      if (!last || !canStretch) return null
      out.push('-')
      canStretch = false
      continue
    }
    if (c === 'っ') {
      if (!close('ㅅ')) return null
      continue
    }
    if (c === 'ん') {
      const next = word[i + 1] ?? after
      const final = 'まみむめもばびぶべぼぱぴぷぺぽ'.includes(next) && next ? 'ㅁ'
        // 모음이나 や행 앞에서 ㄴ으로 적으면 뒤로 이어 읽게 된다
        : 'かきくけこがぎぐげごあいうえおやゆよわを'.includes(next) && next ? 'ㅇ' : 'ㄴ'
      if (!close(final)) return null
      continue
    }
    const pair: Sound | undefined = SOUNDS.get(word.slice(i, i + 2))
    const sound: Sound | undefined = pair ?? SOUNDS.get(c)
    if (!sound) return null
    if (pair) i++
    out.push(sound.hangul)
    last = sound.vowel
    canStretch = true
  }
  return out.join('')
}

/** 띄어 쓴 가나 → 한글. 한자, 숫자, 로마자처럼 읽는 법을 모르는 글자가 있으면 null */
export function kanaToHangul(kana: string): string | null {
  const words: string[] = []
  for (const token of toHiragana(kana).trim().split(/\s+/)) {
    let word = ''
    // 부호와 '|'에서 끊는다
    const parts = token.split(/([|、，,。．.？?！!])/).filter(Boolean)
    for (const [i, part] of parts.entries()) {
      if (part === '|') continue
      // 'でん|は'의 ん은 뒤에 오는 소리(와)에 따라 달라진다
      const joined = parts[i + 1] === '|' ? (parts[i + 2] ?? '') : ''
      const text = PUNCTUATION[part] ?? readWord(part, joined === 'は' ? 'わ' : joined === 'へ' ? 'え' : joined[0])
      if (text === null) return null
      word += text
    }
    words.push(word)
  }
  const text = words.join(' ')
  return /[가-힣]/.test(text) ? text : null
}

/** は가 중간에 있어도 조사가 아닌 것이 분명한 낱말 */
const CLEAR_WORDS = ['ごはん', 'おはよう']

/** 띄어 쓰지 않아 は·へ가 조사인지 낱말의 일부인지 알 수 없는 말마디 */
const unclearParticle = (token: string) => {
  const word = token.replace(/[、，,。．.？?！!]/g, '')
  return /.[はへ]/.test(word) && !word.includes('|') && !(word in PARTICLES) && !CLEAR_WORDS.includes(word)
}

/**
 * 문장의 한글 발음. reading은 사람이 적은 읽는 법(띄어 쓴 가나 또는 한글)이다.
 * 읽는 법이 없으면 가나로만 된 문장만 읽는다. 조사일 수 있는 は·へ가 있으면 정하지 않는다.
 */
export function pronounce(text: string, reading = ''): string | null {
  const given = reading.trim()
  if (/^[가-힣\s\-~.,?!/]+$/.test(given) && /[가-힣]/.test(given)) return given.replace(/\s+/g, ' ')
  if (given) return given.split(/\s+/).some(unclearParticle) ? null : kanaToHangul(given)
  return /[はへ]/.test(text) ? null : kanaToHangul(text)
}
