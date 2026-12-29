// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Box, Layout } from './scene.ts'
import { type AppState, activeTimers, alarms, type Card, readyTimer } from './cook.ts'
import { durationText } from './duration.ts'
import type { Recipe } from './recipe.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

/** 분 단위로만 바꾼다. 초가 계속 움직이면 눈이 끌린다 */
export function leftText(ms: number): string {
  if (ms < 60_000) return '1분 안 남음'
  return `${durationText(Math.ceil(ms / 60_000) * 60)} 남음`
}
const agoText = (ms: number) => (ms < 60_000 ? '방금 끝났습니다' : `${durationText(Math.floor(ms / 60_000) * 60)} 지났습니다`)

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** 단계 표시. 지난 단계는 ●, 지금 단계는 ◎, 남은 단계는 ○. 많으면 넘치지 않게 뺀다 */
function progressText(card: Card, total: number): string {
  const place = card.step ? `${card.step}/${total}단계` : '재료'
  const page = card.pages > 1 ? ` (${card.page + 1}/${card.pages}장)` : ''
  const marks = Array.from({ length: total }, (_, i) => (i + 1 < card.step ? '●' : i + 1 === card.step ? '◎' : '○')).join('')
  const full = `${place}${page}   ${marks}`
  return getTextWidth(full) <= 544 ? full : `${place}${page}`
}

/** 위에 단계 표시, 가운데에 지금 장, 아래 테두리 상자에 타이머. 알릴 것이 없으면 상자를 두지 않는다 */
function sceneOf(top: string, body: string, timer: string[], bright: boolean): Layout {
  const boxes: Box[] = [
    // 첫 상자가 조작을 받는다. 본문은 이미 세 줄 안에 나눠 놓았다.
    { x: 8, y: 66, w: 560, h: 89, text: body },
    { x: 8, y: 12, w: 560, h: 35, text: top, color: 2 },
  ]
  if (timer.length) boxes.push({ x: 8, y: 188, w: 560, h: 72, text: timer.map((t) => fitIn(t, 540)).join('\n'), border: bright ? 3 : 1, color: bright ? 4 : 2 })
  return { key: 'cook', boxes }
}

export function glassesView(s: AppState, recipe: Recipe | null, cards: Card[], now: number): GlassesView {
  const card = cards[s.card]
  if (!recipe || !card) return { status: '요리 도우미', hint: ' ', hintBright: false, body: '폰에서 레시피를\n붙여넣으세요' }

  const ended = alarms(s, now)
  if (ended.length) {
    const [t] = ended
    const title = `${t.step}단계 ${durationText(t.seconds)} 타이머 끝${ended.length > 1 ? ` · 모두 ${ended.length}개` : ''}`
    return {
      layout: {
        key: 'alarm',
        boxes: [
          { x: 8, y: 30, w: 560, h: 72, text: `${fitIn(title, 540)}\n${agoText(now - t.endAt)}`, border: 3 },
          { x: 8, y: 130, w: 560, h: 35, text: fitIn(recipe.steps[t.step - 1]?.text ?? '', 544), color: 2 },
          { x: 8, y: 200, w: 560, h: 35, text: '누르면 닫힙니다' },
        ],
      },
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
  const timer: string[] = []
  if (running.length) {
    const [t] = running
    const left = `${t.step === card.step ? '' : `${t.step}단계 `}${leftText(t.endAt - now)}`
    const more = running.length > 1 ? `외 ${running.length - 1}개` : ''
    parts.push(left, ...(more ? [more] : []))
    timer.push([`타이머 ${left}`, more].filter(Boolean).join(' · '))
  }
  // 아직 켜지 않은 타이머는 도는 것으로 읽히지 않게 '누르면'을 붙여 제목에 알린다.
  const ready = readyTimer(s, recipe, card.step)
  if (ready) {
    const { seconds } = recipe.steps[card.step - 1].timers[ready.order]
    const press = ready.again ? `누르면 ${durationText(seconds)} 다시` : `누르면 ${durationText(seconds)} 타이머`
    parts.push(press)
    timer.push(press)
  }
  const soon = running.length > 0 && running[0].endAt - now < 60_000
  return { status: oneLine(parts.join(' · ')), hint: ' ', hintBright: soon, body: card.body, layout: sceneOf(progressText(card, recipe.steps.length), card.body, timer, soon) }
}
