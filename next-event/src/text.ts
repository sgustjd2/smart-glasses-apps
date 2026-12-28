// 안경에 그릴 수 있는 글로 다듬는다.
import { getAdvW, getTextWidth } from '@evenrealities/pretext'
import { LINE_WIDTH } from './device.ts'

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu
const EMOJI_PART = /[\p{Emoji_Modifier}\u200d\u20e3\ufe0e\ufe0f]/gu

/** 이모지는 안경에서 빠질 수 있어 모두 뺀다. 그 밖에 글꼴에 없는 글자는 ?로 바꾼다 */
function drawable(line: string): string {
  return [...line.normalize('NFC').replace(EMOJI_PART, '').replace(EMOJI, ' ').replace(/[\p{Cf}\p{M}]/gu, '').replace(/[`´]/g, "'").replace(/[∼˜]/g, '~')]
    .map((c) => (/\s/.test(c) ? ' ' : getAdvW(c.codePointAt(0)!) > 0 ? c : '?'))
    .join('').replace(/\s+/g, ' ').trim()
}

const fits = (text: string) => getTextWidth(text) <= LINE_WIDTH

export function oneLine(raw: string): string {
  const text = drawable(raw)
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}

/** 긴 글을 화면 너비에 맞춰 여러 줄로 나눈다. 띄어 쓴 곳에서 먼저 끊는다 */
export function wrap(raw: string): string[] {
  const lines: string[] = []
  for (const paragraph of raw.split('\n')) {
    let line = ''
    for (const word of drawable(paragraph).split(' ').filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word
      if (fits(joined)) { line = joined; continue }
      if (line) lines.push(line)
      line = ''
      for (const c of word) {
        if (!fits(line + c)) { lines.push(line); line = '' }
        line += c
      }
    }
    if (line) lines.push(line)
  }
  return lines
}
