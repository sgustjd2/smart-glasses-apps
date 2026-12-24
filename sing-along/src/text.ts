// 안경에 그릴 수 있는 글로 다듬고 줄을 나눈다.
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

export function oneLine(raw: string): string {
  const text = drawable(raw)
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}

/** 안경 폭에 맞춰 나눈 줄. 그릴 수 없는 글자뿐이면 비어 있다 */
export const rowsOf = (text: string): string[] => wrap(drawable(text)).filter(Boolean)
/** 안경 글꼴에 없어서 ?로 나올 글자가 있는지 */
export const hasMissing = (text: string) => drawable(text.replaceAll('?', '')).includes('?')
