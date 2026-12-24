// 안경에 그릴 수 있는 글로 다듬고 줄을 나눈다.
import { getAdvW, getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES, LINE_WIDTH } from './device.ts'

const FRACTIONS: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5',
  '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
}

/** ①, ❶ 같은 숫자의 값. 아니면 null */
export function circledNumber(c: string): number | null {
  const code = c.codePointAt(0) ?? 0
  for (const [first, last] of [[0x2460, 0x2473], [0x2776, 0x277f], [0x2780, 0x2789], [0x278a, 0x2793]]) {
    if (code >= first && code <= last) return code - first + 1
  }
  return null
}

/** 분량, 온도, 단위에 쓰는 특수 문자를 흔한 글자로 바꾼다. 안경 글꼴에 없어서 빠지면 뜻이 달라진다 */
export function plain(raw: string): string {
  return raw
    // 1½을 그냥 풀면 11/2이 된다. 앞 숫자와 띄운다.
    .replace(/(\d)?\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, whole: string | undefined, c: string) => (whole ? `${whole} ` : ' ') + FRACTIONS[c])
    .replace(/[①-⑳❶-➓]/g, (c) => { const n = circledNumber(c); return n ? `(${n})` : c })
    // 한글 자모(ㅋㅋ)는 풀면 깨지므로 뺀다.
    .replace(/[^\u3130-\u318f]+/g, (s) => s.normalize('NFKC'))
    .replace(/\u2044/g, '/')
    .replace(/[∼〜˜]/g, '~').replace(/[‐‑‒–—―−]/g, '-').replace(/[×✕✖]/g, 'x')
    .replace(/(\d+)\s*°\s*F/gi, '화씨 $1도').replace(/\s*°\s*C?/gi, '도')
    .replace(/[\u200B\u2060\uFEFF]/g, '')
}

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu
const EMOJI_PART = /[\p{Emoji_Modifier}\u200d\u20e3\ufe0e\ufe0f]/gu

/** 이모지는 안경에서 빠질 수 있어 모두 뺀다. 그 밖에 글꼴에 없는 글자는 ?로 바꾼다 */
function drawable(line: string): string {
  return [...line.normalize('NFC').replace(EMOJI_PART, '').replace(EMOJI, ' ').replace(/[\p{Cf}\p{M}]/gu, '').replaceAll('`', "'")]
    .map((c) => (/\s/.test(c) ? ' ' : getAdvW(c.codePointAt(0)!) > 0 ? c : '?'))
    .join('').replace(/\s+/g, ' ').trim()
}

const fits = (text: string) => getTextWidth(text) <= LINE_WIDTH

function wrap(line: string): string[] {
  const out: string[] = []
  let now = ''
  for (const word of line.split(' ')) {
    const joined = now ? `${now} ${word}` : word
    if (fits(joined)) { now = joined; continue }
    if (now) out.push(now)
    now = ''
    // 한 낱말이 한 줄보다 길면 글자 단위로 자른다.
    for (const c of word) {
      if (now && !fits(now + c)) { out.push(now); now = '' }
      now += c
    }
  }
  if (now) out.push(now)
  return out
}

/** 상자를 넘으면 안경이 글을 스크롤해 밀기 조작과 섞인다. 반드시 줄 수 안에서 나눈다 */
export function pagesOf(text: string): string[] {
  const lines = text.split('\n').flatMap((line) => wrap(drawable(line)))
  const pages: string[] = []
  for (let i = 0; i < lines.length; i += BODY_LINES) pages.push(lines.slice(i, i + BODY_LINES).join('\n'))
  return pages
}

export function oneLine(raw: string): string {
  const text = drawable(raw)
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}
