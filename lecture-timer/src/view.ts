// 안경에 띄울 글을 만든다. 초 단위로 바뀌지 않게 모든 시간은 분으로 쓴다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Big } from './big.ts'
import { LINE_WIDTH } from './device.ts'
import { type AppState, currentIndex, deltaMs, remainingMs } from './timer.ts'

const MINUTE = 60_000

/** big은 main 대신 크게 보여 줄 남은 시간 */
export type GlassesView = { main: string; sub: string; subBright: boolean; big?: Big }

export function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h}시간`, (m || !h) && `${m}분`].filter(Boolean).join(' ')
}

export function totalText(ms: number): string {
  if (ms > 0) return `${minutesText(Math.ceil(ms / MINUTE))} 남음`
  const over = Math.floor(-ms / MINUTE)
  return over ? `${minutesText(over)} 초과` : '시간 종료'
}

export function paceText(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / MINUTE)
  return minutes ? `${minutesText(minutes)} ${ms > 0 ? '늦음' : '빠름'}` : '제시간'
}

function fit(text: string, width: number): string {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(chars.join('') + '…') > width) chars.pop()
  return chars.join('') + '…'
}

export function glassesView(s: AppState, now: number): GlassesView {
  if (s.sections.length === 0) {
    return { main: '강의 구간이 없습니다', sub: '폰에서 구간을 추가하세요', subBright: false }
  }
  const i = currentIndex(s)
  const name = s.sections[i].name.replace(/\s+/g, ' ').trim() || `구간 ${i + 1}`
  const head = `${i + 1}/${s.sections.length} `
  if (s.status === 'idle') {
    const total = minutesText(remainingMs(s, now) / MINUTE)
    return { main: `누르면 시작 · ${total}`, sub: head + fit(name, LINE_WIDTH - getTextWidth(head)), subBright: false }
  }
  const pace = paceText(deltaMs(s, now))
  const tail = ` · ${pace}`
  const total = totalText(remainingMs(s, now))
  return {
    main: s.status === 'paused' ? `일시정지 · ${total}` : total,
    sub: head + fit(name, LINE_WIDTH - getTextWidth(head) - getTextWidth(tail)) + tail,
    subBright: pace !== '제시간',
    big: { value: total, notes: s.status === 'paused' ? ['일시정지'] : [] },
  }
}
