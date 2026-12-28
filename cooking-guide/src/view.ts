// 안경에 띄울 글을 만든다.
import { type AppState, activeTimers, alarms, type Card, readyTimer } from './cook.ts'
import { durationText } from './duration.ts'
import type { Recipe } from './recipe.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

/** 분 단위로만 바꾼다. 초가 계속 움직이면 눈이 끌린다 */
export function leftText(ms: number): string {
  if (ms < 60_000) return '1분 안 남음'
  return `${durationText(Math.ceil(ms / 60_000) * 60)} 남음`
}
const agoText = (ms: number) => (ms < 60_000 ? '방금 끝났습니다' : `${durationText(Math.floor(ms / 60_000) * 60)} 지났습니다`)

export function glassesView(s: AppState, recipe: Recipe | null, cards: Card[], now: number): GlassesView {
  const card = cards[s.card]
  if (!recipe || !card) return { status: '요리 도우미', hint: ' ', hintBright: false, body: '폰에서 레시피를\n붙여넣으세요' }

  const ended = alarms(s, now)
  if (ended.length) {
    const [t] = ended
    return {
      status: oneLine(`${t.step}단계 ${durationText(t.seconds)} 타이머 끝${ended.length > 1 ? ` · 모두 ${ended.length}개` : ''}`),
      body: [oneLine(recipe.steps[t.step - 1]?.text ?? ''), agoText(now - t.endAt), '누르면 닫힙니다'].join('\n'),
      hint: ' ',
      hintBright: true,
      focus: 0,
    }
  }

  const parts = [card.step ? `${card.step}/${recipe.steps.length}` : '재료']
  if (card.pages > 1) parts[0] += ` (${card.page + 1}/${card.pages}장)`
  const running = activeTimers(s)
  if (running.length) {
    const [t] = running
    parts.push(`${t.step === card.step ? '' : `${t.step}단계 `}${leftText(t.endAt - now)}`)
    if (running.length > 1) parts.push(`외 ${running.length - 1}개`)
  }
  // 아직 켜지 않은 타이머는 도는 것으로 읽히지 않게 '누르면'을 붙여 제목에 알린다.
  const ready = readyTimer(s, recipe, card.step)
  if (ready) {
    const { seconds } = recipe.steps[card.step - 1].timers[ready.order]
    parts.push(ready.again ? `누르면 ${durationText(seconds)} 다시` : `누르면 ${durationText(seconds)} 타이머`)
  }
  return { status: oneLine(parts.join(' · ')), hint: ' ', hintBright: running.length > 0 && running[0].endAt - now < 60_000, body: card.body }
}
