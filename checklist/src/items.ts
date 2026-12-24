// 붙여넣은 글을 챙길 것으로 나눈다.
import { priceOf } from './price.ts'
import { circledNumber } from './text.ts'

export type Item = { group: string; text: string }
export type Parsed = { title: string; items: Item[] }

/** 묶음 이름에 자주 붙는 큰 표시 */
const BIG = /^[■□◆◇▶►●○]/
const NUMBER = /^\d{1,2}[.)](?!\d)/
const BULLET = /^(?:[-*•·▪◦○●■□◆◇▶►→ㄴ└☐☑☒✓✔✅❌]|\[[ xXvV]?\]|\(\s\)|\d{1,2}[.)](?!\d))\s*/u
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]/gu
const TITLE = /(?:준비물|체크리스트|목록|리스트|(?:챙길|살|장볼)\s*(?:것|거)|장보기)(?:\s*\([^)]*\))?$/

/** 쉼표로 나눈다. 1,500원의 쉼표와 괄호 안의 쉼표는 그대로 둔다 */
function commas(text: string): string[] {
  const out = ['']
  let depth = 0
  for (const [i, c] of [...text].entries()) {
    if (c === '(') depth++
    if (c === ')') depth = Math.max(0, depth - 1)
    const chars = [...text]
    if (/[,，、]/.test(c) && !depth && !(/\d/.test(chars[i - 1] ?? '') && /\d/.test(chars[i + 1] ?? ''))) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((s) => s.trim()).filter(Boolean)
}

type Kind = 'plain' | 'number' | 'big' | 'small'
type Line = { text: string; indent: number; kind: Kind; gap: boolean; heading: boolean }

function linesOf(raw: string): Line[] {
  const out: Line[] = []
  let gap = true
  // '• 우유 • 계란'은 줄로 나눈다.
  for (const source of raw.replace(/\r\n?/g, '\n').replace(/(\S)[ \t]+•[ \t]+/g, '$1\n• ').split('\n')) {
    let text = source.replace(/(\d)\ufe0f?\u20e3/g, '$1. ').trim()
    const c = circledNumber(text)
    if (c !== null) text = `${c}. ${text.slice(1).trim()}`
    const heading = /^#{1,6}\s/.test(text)
    text = text.replace(/^#{1,6}\s+/, '').replace(/\*\*|__|~~/g, '')
    const kind = NUMBER.test(text) ? 'number' : BIG.test(text) ? 'big' : BULLET.test(text) ? 'small' : 'plain'
    // '- [ ] 여권'처럼 표시가 겹칠 수 있다.
    for (let m = text.match(BULLET); m; m = text.match(BULLET)) text = text.slice(m[0].length)
    text = text.replace(EMOJI, '').replace(/\s+/g, ' ').trim()
    if (!text || /^[-=_*~─━]+$/.test(text)) { gap = true; continue }
    out.push({ text, indent: source.match(/^\s*/)![0].replace(/\t/g, '    ').length, kind, gap, heading })
    gap = false
  }
  return out
}

/** 바로 아래에 딸린 줄이 있으면 묶음 이름으로 본다 */
function leads(line: Line, before: Line | undefined, after: Line | undefined): boolean {
  if (!after || after.gap || /[,，]/.test(line.text) || priceOf(line.text)) return false
  if (after.indent > line.indent + 1) return true
  if (after.indent !== line.indent || after.kind === line.kind) return false
  // 같은 표시가 바로 위에 있으면 묶음 이름이 아니라 나란한 줄이다.
  const alone = line.gap || !before || before.kind !== line.kind
  return alone && line.kind !== 'small' && (line.kind === 'big' || after.kind === 'small')
}

export function parseItems(raw: string): Parsed {
  const out: Parsed = { title: '', items: [] }
  const lines = linesOf(raw)
  let group = ''
  /** 들여쓴 묶음의 이름이 있는 자리. 그만큼 돌아오면 묶음이 끝난다 */
  let groupIndent: number | null = null
  for (const [n, line] of lines.entries()) {
    const boxed = line.text.match(/^[[<【](.+)[\]>】]$/)
    const text = boxed ? boxed[1].trim() : line.text
    const name = text.replace(/\s*[:：]$/, '')
    if (n === 0 && line.kind === 'plain' && !boxed && TITLE.test(name)) { out.title = name; continue }
    const next = lines[n + 1]
    if (line.heading || boxed || name !== text || leads(line, lines[n - 1], next)) {
      group = name
      groupIndent = next && next.indent > line.indent + 1 ? line.indent : null
      continue
    }
    if (groupIndent !== null && line.indent <= groupIndent) { group = ''; groupIndent = null }
    // '옷: 속옷, 양말'은 묶음 이름과 챙길 것이다. '숙소: 난바역'은 그대로 둔다.
    const inline = text.match(/^([^:：,]{1,20}?)(?:\s*[:：]|\s-\s)\s*(.+)$/)
    const parts = inline ? commas(inline[2]) : []
    if (inline && parts.length > 1) out.items.push(...parts.map((t) => ({ group: inline[1].trim(), text: t })))
    else out.items.push(...commas(text).map((t) => ({ group, text: t })))
  }
  return out
}
