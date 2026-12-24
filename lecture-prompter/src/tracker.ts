// 인식된 말로 대본에서 지금 읽는 위치를 찾는다. SDK와 무관한 순수 모듈.
//
// 방법: 지금까지 들은 말과 대본의 부분 정렬 점수를 음절마다 갱신한다(Smith-Waterman의 한 줄씩 계산).
// score[j]는 "방금 들은 말이 대본 j번째 음절에서 끝난다"는 근거의 크기다.
// 가까운 앞쪽은 적은 근거로, 멀리 건너뛰거나 되돌아가는 것은 큰 근거로만 옮긴다.

export interface Unit {
  text: string // 한글 음절 하나 또는 영어 낱말 하나
  end: number // 원문에서 이 단위가 끝나는 위치
  latin: boolean
  common: boolean // "-겠습니다"처럼 어디에나 나오는 말끝
}

const DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구']
const ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']
const COUNTERS = /^\s?(개(?!월)|명|살|시(?!리)|시간|가지|마리|권|잔|곳|달)/
const LETTERS: Record<string, string> = {
  A: '에이', B: '비', C: '씨', D: '디', E: '이', F: '에프', G: '지', H: '에이치', I: '아이', J: '제이', K: '케이',
  L: '엘', M: '엠', N: '엔', O: '오', P: '피', Q: '큐', R: '알', S: '에스', T: '티', U: '유', V: '브이',
  W: '더블유', X: '엑스', Y: '와이', Z: '지',
}

function sino(n: number): string {
  if (n === 0) return '영'
  let out = ''
  for (const [size, name] of [[1e12, '조'], [1e8, '억'], [1e4, '만'], [1, '']] as const) {
    const part = Math.floor(n / size) % 10000
    if (!part) continue
    let s = ''
    for (const [unit, label] of [[1000, '천'], [100, '백'], [10, '십'], [1, '']] as const) {
      const d = Math.floor(part / unit) % 10
      if (d) s += (d === 1 && label ? '' : DIGITS[d]) + label
    }
    out += (s === '일' && name === '만' ? '' : s) + name
  }
  return out
}

function readNumber(raw: string, rest: string): string {
  const [whole, fraction] = raw.replace(/,/g, '').split('.')
  const n = Number(whole)
  if (fraction) return sino(n) + '점' + Array.from(fraction, d => DIGITS[+d] || '영').join('')
  if (n > 0 && n < 100 && COUNTERS.test(rest)) {
    return n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]
  }
  return sino(n)
}

/** 글을 소리 나는 단위로 바꾼다. 띄어쓰기와 문장부호는 버린다. */
export function readUnits(text: string): Unit[] {
  const out: Unit[] = []
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?|[A-Za-z]+|[가-힣]|%/g)) {
    const end = m.index + m[0].length
    const add = (s: string) => { for (const c of s) out.push({ text: c, end, latin: false, common: false }) }
    if (/^\d/.test(m[0])) add(readNumber(m[0], text.slice(end, end + 4)))
    else if (m[0] === '%') add('퍼센트')
    else if (/^[A-Z]{1,5}$/.test(m[0])) add(Array.from(m[0], c => LETTERS[c]).join(''))
    else if (/^[A-Za-z]/.test(m[0])) out.push({ text: m[0].toLowerCase(), end, latin: true, common: false })
    else add(m[0])
  }
  for (const m of out.map(u => (u.latin ? 'a' : u.text)).join('').matchAll(/겠?습니다|[합입됩]니다/g)) {
    for (let i = m.index; i < m.index + m[0].length; i++) out[i].common = true
  }
  return out
}

/** 닮은 정도 -1.1~1. 받침이나 첫소리만 틀린 오인식은 조금만 깎는다. */
function similarity(a: Unit, b: Unit): number {
  if (a.text === b.text) return 1
  if (a.latin || b.latin) return -1.1
  const x = a.text.charCodeAt(0) - 0xac00
  const y = b.text.charCodeAt(0) - 0xac00
  const first = Math.floor(x / 588) === Math.floor(y / 588) ? 0.4 : 0
  const vowel = Math.floor((x % 588) / 28) === Math.floor((y % 588) / 28) ? 0.4 : 0
  const last = x % 28 === y % 28 ? 0.2 : 0
  return 2 * (first + vowel + last) - 1.1
}

const EXTRA = 0.5 // 대본에 없는 음절을 들었을 때
const MISSED = 1 // 대본의 음절을 못 들었을 때. 작으면 음절 하나만 맞아도 앞으로 튄다
const LATIN_GAP = 0.1 // 영어 낱말은 어떻게 들릴지 모르므로 싸게 지나간다
const COMMON = 0.4 // 흔한 말끝이 맞았을 때의 무게
const MAX_SCORE = 9 // 오래된 근거를 빨리 잊는다. 크면 애드리브 동안 앞으로 밀린다
const STEP = 3 // 이보다 멀리 가려면 연속 두 음절이 맞아야 한다
const NEAR = 60 // 앞쪽으로 이만큼은 가까운 곳으로 본다(음절)
const JUMP = 8 // 멀리 옮길 때 필요한 근거
const JUMP_MARGIN = 3 // 가까운 후보보다 이만큼 더 확실해야 한다

export class ScriptTracker {
  private units: Unit[]
  private at = -1 // 마지막으로 읽은 단위
  private manual: number | null = 0
  private score: Float32Array
  private previous: Unit | null = null // 바로 전에 들은 단위(확정분)
  private done = '' // score에 이미 반영한 글(낱말 단위로 확정)

  constructor(script: string) {
    this.units = readUnits(script)
    this.score = new Float32Array(this.units.length)
  }

  /** 원문에서 여기까지 읽었다. */
  get position(): number {
    return this.manual ?? this.units[this.at].end
  }

  /** 손으로 넘겼을 때. 그전에 들은 말은 근거에서 뺀다. */
  moveTo(position: number) {
    this.manual = position
    this.at = this.units.filter(u => u.end <= position).length - 1
    this.score.fill(0)
  }

  /** 인식기가 켜진 뒤 지금까지의 전체 글을 넣는다. 뒤에 덧붙거나, 새로 시작한 글이어야 한다. */
  update(heard: string) {
    if (!heard.startsWith(this.done)) {
      this.done = ''
      this.previous = null
    }
    // 마지막 낱말은 아직 바뀔 수 있어("20" → "2024") 임시로만 계산한다.
    const cut = heard.lastIndexOf(' ') + 1
    if (cut > this.done.length) {
      for (const u of readUnits(heard.slice(this.done.length, cut))) {
        this.hear(u, this.previous, this.score)
        this.previous = u
      }
      this.done = heard.slice(0, cut)
    }
    const tail = readUnits(heard.slice(this.done.length))
    if (tail.length) {
      const temp = this.score.slice()
      let previous = this.previous
      for (const u of tail) {
        this.hear(u, previous, temp)
        previous = u
      }
    }
  }

  private hear(u: Unit, previous: Unit | null, score: Float32Array) {
    const { units } = this
    let diagonal = 0 // 이전 음절까지의 score[j-1]
    let left = 0 // 이번 음절의 score[j-1]
    let near = -1, nearScore = 0
    let far = -1, farScore = 0
    for (let j = 0; j < units.length; j++) {
      const old = score[j]
      const s = similarity(units[j], u)
      const matched = diagonal + (s > 0 && units[j].common ? s * COMMON : s)
      const { latin } = units[j]
      const extra = old - (latin ? LATIN_GAP : EXTRA)
      const missed = left - (latin ? LATIN_GAP : MISSED)
      const best = Math.min(MAX_SCORE, Math.max(0, matched, extra, missed))
      // 방금 들은 음절이 실제로 맞은 곳만 후보로 삼는다. 안 그러면 애드리브 중에도 움직인다.
      if (s > 0.3 && best === Math.min(MAX_SCORE, matched)) {
        const d = j - this.at
        const pair = j > 0 && previous !== null && similarity(units[j - 1], previous) > 0.3
        if (d > STEP && !pair) {
          // 음절 하나만 맞은 먼 곳은 우연으로 본다
        } else if (d >= 0 && d <= NEAR) {
          if (best >= 4 + d * 0.1 && best > nearScore) { near = j; nearScore = best }
        } else if (best >= JUMP && best > farScore) { far = j; farScore = best }
      }
      diagonal = old
      left = score[j] = best
    }
    const to = far >= 0 && farScore >= nearScore + JUMP_MARGIN ? far : near
    if (to >= 0) {
      this.at = to
      this.manual = null
    }
  }
}
