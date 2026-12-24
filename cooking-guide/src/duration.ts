// 조리 단계의 글에서 타이머로 쓸 시간을 찾는다. 확실하지 않으면 만들지 않는다.
// 오래된 아이폰에서 앱이 멈추므로 정규식 lookbehind를 쓰지 않는다.

/** 범위(10~15분)면 seconds는 짧은 쪽, until은 긴 쪽이다 */
export type Duration = { seconds: number; until: number | null }

const UNIT: Record<string, number> = { 시간: 3600, 분: 60, 초: 1 }
const WORDS: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4 }
const MAX_SECONDS = 24 * 3600

/** 시간처럼 보이지만 아닌 것: 3분의 1컵, 30분 전에, 5분도미, 2 분말, 3 초록 */
const NOT_TIME: Record<string, RegExp> = {
  시간: /^\s*전(?=에|부터|\s|$)/,
  분: /^(\s*의\s*[\d일이삼]|\s*전(?=에|부터|\s|$)|말|쇄|유|홍|리|량|할|식|도\s*(미|쌀))/,
  초: /^(록|장|밥|콜|무침|\s*전(?=에|부터|\s|$))/,
}
const LINK = /^\s*(~|-|에서)\s*$/

type Found = Duration & { start: number; end: number; unit: number }

export function findDurations(text: string): Duration[] {
  const found: Found[] = []
  for (const m of text.matchAll(/(\d+(?:\.\d+)?|한|두|세|네)\s*(시간|분|초)(\s*반(?![가-힣]))?/g)) {
    const [all, amount, name, half] = m
    const end = m.index + all.length
    const before = text.slice(0, m.index)
    const unit = UNIT[name]
    if (NOT_TIME[name].test(text.slice(end))) {
      // 1시간 30분 전에, 30분~1시간 전에: 앞에 이어진 시간도 함께 뺀다.
      const joined = found.at(-1)
      const between = joined && text.slice(joined.end, m.index)
      if (between !== undefined && (!between.trim() || LINK.test(between))) found.pop()
      continue
    }
    if (amount in WORDS && /[가-힣]$/.test(before)) continue // 충분한 시간
    if (/\d\s*시\s*$/.test(before)) continue // 3시 30분
    const seconds = Math.round(((WORDS[amount] ?? Number(amount)) + (half ? 0.5 : 0)) * unit)
    const last = found.at(-1)

    // 1시간 30분처럼 이어진 시간
    if (last && last.unit > unit && !text.slice(last.end, m.index).trim()) {
      if (last.until === null) last.seconds += seconds
      else last.until += seconds
      Object.assign(last, { end, unit })
      continue
    }
    // 10분~15분, 30분에서 1시간
    if (last && last.until === null && LINK.test(text.slice(last.end, m.index))) {
      Object.assign(last, { until: seconds, end, unit })
      continue
    }
    let low: number | null = null
    // 10~15분, 2,3분
    const range = /(\d+(?:\.\d+)?)\s*(~|-|에서|,)\s*$/.exec(before)
    if (range) {
      const from = Number(range[1])
      if (range[2] !== ',') low = from * unit
      else if (from < Number(amount) && Number(amount) < 10) low = from * unit
      else continue // 1,200초
    } else if (/[\d./]\s*$/.test(before)) continue // 1/2시간
    found.push({ start: m.index, end, unit, seconds: low ?? seconds, until: low === null ? null : seconds })
  }
  return found
    .filter((d) => d.seconds >= 1 && (d.until ?? d.seconds) <= MAX_SECONDS && (d.until === null || d.until > d.seconds))
    .map(({ seconds, until }) => ({ seconds, until }))
}

export function durationText(seconds: number): string {
  const parts = [[Math.floor(seconds / 3600), '시간'], [Math.floor(seconds / 60) % 60, '분'], [seconds % 60, '초']] as const
  return parts.filter(([n]) => n).map(([n, unit]) => `${n}${unit}`).join(' ')
}
/** 예: 10분, 10분~15분 */
export const rangeText = (d: Duration) => durationText(d.seconds) + (d.until ? `~${durationText(d.until)}` : '')
