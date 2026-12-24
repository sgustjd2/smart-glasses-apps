// 안경에 띄울 글을 만든다.
import { type AppState, activeTimers, alarms, type Card, readyTimer } from './cook.ts'
import { durationText, rangeText } from './duration.ts'
import type { Recipe } from './recipe.ts'
import { oneLine } from './text.ts'

/** 위에서부터 상태, 본문, 안내. 본문은 항상 밝다 */
export type GlassesView = { status: string; statusBright: boolean; body: string; next: string }

/** 분 단위로만 바꾼다. 초가 계속 움직이면 눈이 끌린다 */
export function leftText(ms: number): string {
  if (ms < 60_000) return '1분 안 남음'
  return `${durationText(Math.ceil(ms / 60_000) * 60)} 남음`
}
const agoText = (ms: number) => (ms < 60_000 ? '방금 끝났습니다' : `${durationText(Math.floor(ms / 60_000) * 60)} 지났습니다`)

export function glassesView(s: AppState, recipe: Recipe | null, cards: Card[], now: number): GlassesView {
  const card = cards[s.card]
  if (!recipe || !card) return { status: '요리 도우미', statusBright: false, body: '폰에서 레시피를\n붙여넣으세요', next: ' ' }

  const ended = alarms(s, now)
  if (ended.length) {
    const [t] = ended
    return {
      status: `타이머 끝${ended.length > 1 ? ` · 모두 ${ended.length}개` : ''}`,
      statusBright: true,
      body: [`${t.step}단계 ${durationText(t.seconds)} 타이머가 끝났습니다`, agoText(now - t.endAt), oneLine(recipe.steps[t.step - 1]?.text ?? '')].join('\n'),
      next: '누르면 닫힙니다',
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

  const hints: string[] = []
  const ready = readyTimer(s, recipe, card.step)
  if (ready) {
    const time = recipe.steps[card.step - 1].timers[ready.order]
    hints.push(ready.again ? `누르면 ${durationText(time.seconds)} 다시`
      : `누르면 ${durationText(time.seconds)} 타이머${time.until ? ` (${rangeText(time)})` : ''}`)
  }
  const after = cards[s.card + 1]
  if (!after) hints.push('마지막 단계')
  else if (after.step === card.step) hints.push('아래로 밀면 이어집니다')
  else hints.push(`다음: ${recipe.steps[after.step - 1].text}`)
  return { status: parts.join(' · '), statusBright: running.length > 0 && running[0].endAt - now < 60_000, body: card.body, next: oneLine(hints.join(' · ')) }
}
