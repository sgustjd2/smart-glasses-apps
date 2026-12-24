// 붙여넣은 강의안에서 구간 이름과 예정 시간을 찾는다. 화면과 저장을 모른다.
import { MAX_MINUTES } from './timer.ts'

export type PlanSection = { name: string; minutes: number | null; unclear: boolean }
export type Plan = { sections: PlanSection[]; notices: string[] }

type Heading = { level: number; text: string }

// 여기부터 parseHeading까지는 ../lecture-import/src/convert.ts와 같다. 고치면 함께 고친다.
const TIME = String.raw`(?:(\d+(?:\.\d+)?)\s*시간\s*)?(?:(\d+)\s*분)?`
const PATTERNS = [
  new RegExp(String.raw`^(.*?)[(（\[]\s*${TIME}\s*[)）\]]$`),
  new RegExp(String.raw`^(.*?)${TIME}$`),
]
// 시간 바로 앞이 이렇게 끝나면 범위(10~15분), 시각(3시 30분), 잘린 숫자(1,200분)일 수 있다.
const UNSURE = /[~∼〜+]\s*$|\d[.,:/\-–—]$|(분|시간)\s*[-–—]\s*$|\d\s*시\s*$/

/** 제목 끝의 시간을 떼어 낸다. 확실하지 않으면 추측하지 않고 unclear로 알린다. */
export function parseHeading(raw: string): { name: string; minutes: number | null; unclear: boolean } {
  for (const pattern of PATTERNS) {
    const [, before, hours, mins] = raw.match(pattern) ?? []
    if (hours === undefined && mins === undefined) continue
    const minutes = Number(hours ?? 0) * 60 + Number(mins ?? 0)
    if (UNSURE.test(before) || !Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) break
    return { name: before.replace(/[\s\-–—:·|,]+$/, '') || raw, minutes, unclear: false }
  }
  return { name: raw, minutes: null, unclear: /\d\s*(시간|분)/.test(raw) }
}

/** 구간으로 삼을 단계. 하나뿐인 단계는 강의 제목일 수 있어 두 번 이상 나온 단계를 먼저 고른다. */
function sectionLevel(headings: Heading[]): number {
  const repeated = (levels: number[]) => levels.filter((level, i) => levels.indexOf(level) !== i)
  const levels = headings.map((h) => h.level)
  const timed = headings.filter((h) => parseHeading(h.text).minutes !== null).map((h) => h.level)
  return Math.min(...([repeated(timed), timed, repeated(levels), levels].find((x) => x.length) ?? []))
}

/** 줄로 나누면서 줄바꿈 종류, 특수 공백, 보이지 않는 글자, 풀어 쓴 한글을 정리한다. */
const toLines = (text: string) =>
  text.normalize('NFC').replace(/[\u200B\u2060\uFEFF]/g, '').split(/\r\n|[\n\r\u2028\u2029]/)
    .map((line) => line.replace(/\s/g, ' ').trim())

const ESCAPED = 0xe000

/** 굵게, 링크 같은 마크다운 기호를 뺀다. 오래된 아이폰에서 앱이 멈추므로 정규식 lookbehind를 쓰지 않는다. */
function stripMarkdown(text: string): string {
  return text
    // \* 처럼 글자로 쓴 기호는 잠시 다른 글자로 바꿔 두었다가 마지막에 되돌린다.
    .replace(/\\([!-/:-@[-`{-~])/g, (_, c: string) => String.fromCharCode(ESCAPED + c.charCodeAt(0)))
    .replace(/!?\[([^\]]*)\]\((?:[a-z][a-z0-9+.-]*:|\/|#|www\.)(?:[^()]|\([^()]*\))*\)/gi, '$1')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/(\*{1,3}|~~|`+)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/(^|[^\p{L}\p{N}_])(_{1,3})(?=\S)(.*?\S)\2(?![\p{L}\p{N}_])/gu, '$1$3')
    .replace(/[\ue021-\ue07e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - ESCAPED))
    .replace(/\s+/g, ' ')
    .trim()
}

/** 코드 블록을 뺀 줄 */
function withoutCode(lines: string[]): { lines: string[]; unclosed: boolean } {
  let fence = ''
  const kept = lines.filter((line) => {
    const mark = line.match(/^(`{3,}|~{3,})(.*)$/)
    if (!fence) {
      if (!mark) return true
      fence = mark[1]
    } else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
      fence = ''
    }
    return false
  })
  return { lines: kept, unclosed: fence !== '' }
}

const MAX_PLAIN_NAME = 40
const TIME_IN_BRACKETS = /^(.*\S)\s*[(（[][^()（）[\]]*\d\s*(?:시간|분)\s*[가-힣]{0,2}[)）\]]$/

/** 복사하면서 #이 사라진 글. 줄 끝 괄호에 시간이 있는 짧은 줄만 고르고, 글머리 목록은 다른 줄이 없을 때만 쓴다. */
function plainHeadings(lines: string[]): Heading[] {
  return lines.flatMap((line) => {
    if (/^[>|]/.test(line)) return []
    const bullet = line.match(/^[-*+•◦▪‣]\s+(.*)$/)
    const text = stripMarkdown(bullet ? bullet[1] : line)
    const before = text.match(TIME_IN_BRACKETS)?.[1]
    if (!before || before.length > MAX_PLAIN_NAME || /[.。]$/.test(before)) return []
    return [{ level: bullet ? 2 : 1, text }]
  })
}

export function parsePlan(text: string): Plan {
  const { lines, unclosed } = withoutCode(toLines(text))
  const notices = unclosed ? ['끝나지 않은 코드 블록이 있어 그 뒤의 글은 읽지 않았습니다.'] : []
  const marked = lines.flatMap((line) => {
    const [, marks, rest] = line.match(/^(#{1,6})\s+(.*)$/) ?? []
    const name = marks && stripMarkdown(rest.replace(/(^|\s+)#+$/, ''))
    return name ? [{ level: marks.length, text: name }] : []
  })

  if (marked.length) {
    const level = sectionLevel(marked)
    for (const h of marked) {
      if (h.level < level) notices.push(`'${h.text}'은(는) 큰 제목이라 구간으로 만들지 않았습니다.`)
      if (h.level > level && parseHeading(h.text).minutes !== null) {
        notices.push(`'${h.text}'은(는) 작은 제목이라 시간을 더하지 않았습니다.`)
      }
    }
    const missed = marked.some((h) => parseHeading(h.text).minutes !== null) ? 0 : plainHeadings(lines).length
    if (missed) notices.push(`시간이 적힌 줄 ${missed}개는 제목 표시(#)가 없어 넣지 않았습니다.`)
    return { sections: marked.filter((h) => h.level === level).map((h) => parseHeading(h.text)), notices }
  }

  const plain = plainHeadings(lines)
  if (plain.length) {
    const level = Math.min(...plain.map((h) => h.level))
    notices.push("제목 표시가 없어 '도입 (10분)'처럼 끝에 시간이 적힌 줄만 구간으로 만들었습니다.")
    const skipped = plain.filter((h) => h.level > level).length
    if (skipped) notices.push(`목록에 적힌 시간 ${skipped}개는 더하지 않았습니다.`)
    return { sections: plain.filter((h) => h.level === level).map((h) => parseHeading(h.text)), notices }
  }
  return { sections: [], notices }
}
