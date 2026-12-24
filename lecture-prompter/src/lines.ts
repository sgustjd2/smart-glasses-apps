import { getTextWidth } from '@evenrealities/pretext'
import { TEXT_WIDTH } from './device'

export interface Line {
  text: string
  start: number // 원문 위치
  end: number
}

/** 대본을 안경 한 줄에 맞게 나눈다. 빈 줄은 버리고 원문 위치를 함께 남긴다. */
export function wrapLines(script: string): Line[] {
  const out: Line[] = []
  for (const para of script.matchAll(/[^\n]+/g)) {
    let start = -1
    let end = -1
    const flush = () => {
      if (start >= 0) out.push({ text: script.slice(start, end), start, end })
      start = -1
    }
    for (const m of para[0].matchAll(/\S+/g)) {
      const from = para.index + m.index
      const to = from + m[0].length
      if (start >= 0 && getTextWidth(script.slice(start, to)) > TEXT_WIDTH) flush()
      if (start < 0) start = from
      end = to
      // 한 낱말이 한 줄보다 길면 글자 단위로 자른다.
      while (getTextWidth(script.slice(start, end)) > TEXT_WIDTH) {
        let cut = start + 1
        while (getTextWidth(script.slice(start, cut + 1)) <= TEXT_WIDTH) cut++
        out.push({ text: script.slice(start, cut), start, end: cut })
        start = cut
      }
    }
    flush()
  }
  return out
}
