// 안경에 그릴 수 있는 글로 다듬고 줄을 나눈다.
import { getAdvW, getTextWidth } from '@evenrealities/pretext'
import { LINE_WIDTH } from './device.ts'

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu
const EMOJI_PART = /[\p{Emoji_Modifier}\u200d\u20e3\ufe0e\ufe0f]/gu

/** 이모지는 안경에서 빠질 수 있어 모두 뺀다. 그 밖에 글꼴에 없는 글자는 ?로 바꾼다 */
export function drawable(raw: string): string {
  return [...raw.normalize('NFC').replace(EMOJI_PART, '').replace(EMOJI, ' ').replace(/[\p{Cf}\p{M}]/gu, '').replace(/[`´]/g, "'").replace(/[∼˜]/g, '~')]
    .map((c) => (/\s/.test(c) ? ' ' : getAdvW(c.codePointAt(0)!) > 0 ? c : '?'))
    .join('').replace(/\s+/g, ' ').trim()
}

const fits = (text: string) => getTextWidth(text) <= LINE_WIDTH

function cut(text: string): string {
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}
export function oneLine(raw: string): string {
  const text = drawable(raw)
  return fits(text) ? text : cut(text)
}

/** 줄 수를 넘는 글은 마지막 줄을 …로 끝낸다 */
export function wrap(raw: string, max: number): string[] {
  const out: string[] = []
  let now = ''
  for (const word of drawable(raw).split(' ')) {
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
  return out.length <= max ? out : [...out.slice(0, max - 1), cut(out.slice(max - 1).join(' '))]
}
