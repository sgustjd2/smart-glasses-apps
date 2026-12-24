// 말이나 글로 적은 가격을 한 글자씩 읽는다. 삼천이백, 3천2백, 3200을 같은 값으로 본다.
const DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 }
const UNIT: Record<string, number> = { 만: 10000, 천: 1000, 백: 100, 십: 10 }

/** sum 쌓인 값, max 다음 단위의 상한, digits 단위를 기다리는 수, spoken 그 수가 한글인지, end '원'까지 읽었는지 */
export type Price = { sum: number; max: number; digits: string; spoken: boolean; end: boolean }
export const NO_PRICE: Price = { sum: 0, max: 1_000_000, digits: '', spoken: false, end: false }

/** 10원 단위의 값. 아직 가격이 아니면 0 */
export function priceValue(p: Price): number {
  if (!p.digits) return p.sum
  const n = Number(p.digits)
  return !p.spoken && n >= 10 && n < p.max && n % 10 === 0 ? p.sum + n : 0
}

/** 한 글자를 더 읽는다. 가격이 될 수 없으면 null */
export function readPrice(p: Price, c: string): Price | null {
  if (p.end) return null
  if (DIGIT[c]) return p.digits ? null : { ...p, digits: String(DIGIT[c]), spoken: true }
  if (/[0-9]/.test(c)) {
    if (p.spoken && p.digits) return null
    if ((!p.digits && c === '0') || p.digits.length > 5) return null
    return { ...p, digits: p.digits + c, spoken: false }
  }
  // 십이만, 삼십만: 만 앞의 십 자리
  if (c === '만' && p.max === 10 && p.sum < 100 && p.digits.length < 2) return { sum: (p.sum + Number(p.digits)) * 10000, max: 10000, digits: '', spoken: false, end: false }
  if (UNIT[c]) {
    const n = p.digits ? Number(p.digits) : 1
    if (UNIT[c] >= p.max || n > (c === '만' ? 99 : 9)) return null
    return { sum: p.sum + n * UNIT[c], max: UNIT[c], digits: '', spoken: false, end: false }
  }
  if (c !== '원') return null
  const sum = priceValue(p)
  return sum ? { ...p, sum, digits: '', end: true } : null
}

const COUNTS: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 }
export const COUNTERS = ['개', '판', '박스', '봉지', '봉', '병', '팩', '단', '마리', '캔', '통', '근', '모', '포기', '묶음', '줄']
/** 두개 → 2, 3병 → 3 */
export const COUNT_WORDS = new Map<string, number>()
for (const [word, n] of Object.entries(COUNTS)) for (const unit of COUNTERS) {
  COUNT_WORDS.set(word + unit, n)
  COUNT_WORDS.set(n + unit, n)
}

export type Entry = { name: string; price: number; count: number }
export const NAME_MAX = 20

/** '우유 3,200원', '대파 천구백팔십 원 두 개'처럼 적은 글을 읽는다. 가격이 없으면 null */
export function parseEntry(raw: string): Entry | null {
  let text = raw.normalize('NFC').replace(/[.!?。]+\s*$/, '').replace(/\s+/g, ' ').trim()
  let count = 1
  const tail = text.match(/^(.*(?:원| ))\s*(\S{1,2} ?\S{1,2})$/)
  const word = tail?.[2].replace(' ', '') ?? ''
  const typed = word.match(/^([1-9]\d?)(\D+)$/)
  const n = typed && COUNTERS.includes(typed[2]) ? Number(typed[1]) : COUNT_WORDS.get(word)
  if (tail && n) { text = tail[1].trim(); count = n }
  const priceAt = (start: number) => {
    let p: Price | null = NO_PRICE
    for (const c of text.slice(start)) if (c !== ' ' && c !== ',' && !(p = readPrice(p, c))) return 0
    return p ? priceValue(p) : 0
  }
  // 띄어 쓴 자리부터 찾고, 없으면 붙여 쓴 글에서 찾는다.
  const starts = [...text].map((_, i) => i)
  for (const i of [...starts.filter((i) => i === 0 || text[i - 1] === ' '), ...starts]) {
    const price = priceAt(i)
    // '우유 천만 원'을 '우유 천'과 만 원으로 가르지 않는다.
    if (price && / [0-9일이삼사오육칠팔구십백천만]+$/.test(text.slice(0, i))) return null
    if (price) return { name: text.slice(0, i).trim().slice(0, NAME_MAX) || '상품', price, count }
  }
  return null
}

export const won = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ',')}원`
