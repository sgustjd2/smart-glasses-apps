// 안경에 띄울 글을 만든다. 듣는 동안은 비워 두고, 알릴 것이 있을 때만 띄운다.
import { FAST } from './device.ts'
import { isFast, type Kind, type Session } from './coach.ts'

export type GlassesView = { body: string; hint: string }
export type Mode = 'idle' | 'on' | 'paused'
export type Scene = {
  mode: Mode
  resumable: boolean
  /** 마이크가 끊겼는지, 켜 있는데 말소리가 안 들리는지 */
  mic: 'ok' | 'lost' | 'silent'
  alert: Kind | null
  /** 시작한 직후 */
  fresh: boolean
  /** 밀어서 지금 상태를 보는 중 */
  peek: boolean
  ratio: number | null
  hasUsual: boolean
  run: number
}

export const paceOf = (ratio: number | null) => (ratio === null ? '' : ratio >= FAST ? '평소보다 빠름' : ratio <= 1 / FAST ? '평소보다 느림' : '평소와 비슷함')
const minutes = (sec: number) => `${Math.floor(sec / 60)}분`

export function glassesView(s: Scene): GlassesView {
  if (s.mode === 'idle') return { body: `말하기 코치\n${s.resumable ? '누르면 이어서 듣기' : '누르면 듣기 시작'}`, hint: '두 번 누르면 종료' }
  if (s.mode === 'paused') return { body: '듣기를 멈췄습니다\n누르면 이어서 듣기', hint: '두 번 누르면 종료' }
  if (s.mic === 'lost') return { body: '마이크가 끊겼습니다\n다시 켜는 중입니다', hint: ' ' }
  if (s.alert === 'fast') return { body: '조금 천천히\n평소보다 빠릅니다', hint: ' ' }
  if (s.alert === 'long') return { body: `${minutes(s.run)}째 쉬지 않음\n잠깐 쉬어 가세요`, hint: ' ' }
  if (s.mic === 'silent') return { body: '목소리가 들리지 않습니다\n마이크를 확인하세요', hint: ' ' }
  if (s.peek) {
    const run = s.run < 60 ? '1분 안에 쉬었음' : `${minutes(s.run)}째 쉬지 않음`
    return { body: `${s.hasUsual ? paceOf(s.ratio) || '빠르기를 재는 중' : '평소 빠르기를 재는 중'}\n${run}`, hint: '누르면 멈춤' }
  }
  if (s.fresh) return { body: `듣는 중\n${s.hasUsual ? '알릴 것이 있을 때만 나옵니다' : '처음 몇 분은 평소 빠르기를 잽니다'}`, hint: '누르면 멈춤' }
  return { body: ' ', hint: ' ' }
}

/** [3, 7, 8] → '3분, 7~8분' */
export function spans(list: number[]): string {
  const out: [number, number][] = []
  for (const m of [...new Set(list)].sort((a, b) => a - b)) {
    const last = out.at(-1)
    if (last && m === last[1] + 1) last[1] = m
    else out.push([m, m])
  }
  return out.map(([a, b]) => (a === b ? `${a}분` : `${a}~${b}분`)).join(', ')
}

/** 강의가 끝난 뒤 폰에 보여 줄 줄 */
export function reportOf(s: Session, usual: number | null): string[] {
  const fast = spans(s.minutes.flatMap((m, i) => (isFast(m, usual) ? [i + 1] : [])))
  const long = spans(s.alerts.filter((a) => a[1] === 'long').map((a) => a[0] + 1))
  return [
    `말한 시간 ${Math.round(s.minutes.reduce((a, m) => a + m[1], 0) / 60)}분`,
    ...(usual === null ? [] : [fast ? `빨랐던 때: ${fast}` : '평소보다 빨랐던 때가 없습니다']),
    long ? `오래 이어 말한 때: ${long}` : '3분 넘게 이어 말한 때가 없습니다',
  ]
}
