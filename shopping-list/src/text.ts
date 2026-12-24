// 안경에 그릴 수 있는 한 줄로 다듬는다.
import { getAdvW, getTextWidth } from '@evenrealities/pretext'
import { LINE_WIDTH } from './device.ts'

const fits = (text: string) => getTextWidth(text) <= LINE_WIDTH

export function oneLine(raw: string): string {
  const text = [...raw.normalize('NFC')].map((c) => (/\s/.test(c) ? ' ' : getAdvW(c.codePointAt(0)!) > 0 ? c : '')).join('').trimEnd()
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}
