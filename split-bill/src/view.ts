// 안경에 띄울 글을 만든다.
import type { Layout } from './scene.ts'
import { type Bill, type Payment, split, won } from './bill.ts'

/** 위에서부터 총액과 단위, 나눈 금액. hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두) */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; layout?: Layout }

/** 위에 큰 한 사람 금액, 가운데에 합계·인원·단위 상자, 아래에 계산한 사람과 새 결제 */
function sceneOf(b: Bill, each: number, rest: string, news: string): Layout {
  const amount = won(each)
  const size = amount.length <= 6 ? 76 : amount.length <= 7 ? 66 : amount.length <= 8 ? 58 : amount.length <= 10 ? 48 : 44
  return {
    key: 'split',
    boxes: [
      { x: 8, y: 126, w: 240, h: 72, text: `합계\n${won(b.total)}`, border: 1 },
      { x: 256, y: 126, w: 132, h: 72, text: `인원\n${b.people}명`, border: 1 },
      { x: 396, y: 126, w: 172, h: 72, text: `단위\n${won(b.unit)}`, border: 1 },
      { x: 8, y: 204, w: 560, h: 35, text: rest, color: 2 },
      { x: 8, y: 244, w: 560, h: 35, text: news || ' ' },
    ],
    // 그림이 글보다 늦게 바뀌므로, 몇 명일 때의 금액인지 그림 안에 함께 적는다.
    pics: [{ x: 144, y: 4, w: 288, h: 120, ops: [['text', `${b.people}명 · 한 사람`, 144, 30, 28, '#999', 'center'], ['text', amount, 144, 104, size, '#fff', 'center']] }],
  }
}

export function glassesView(b: Bill, waiting?: Payment): GlassesView {
  if (!b.total) return { status: '더치페이 계산', body: '카드로 결제하면\n금액이 들어옵니다', hint: ' ', hintBright: false }
  const { each, payer } = split(b)
  const rest = payer === each ? '모두 같은 금액' : `계산한 사람 ${won(payer)}`
  const news = waiting ? `새 결제 ${won(waiting.total)} · 폰에서 고르세요` : ''
  return {
    // 누를 때마다 바뀌는 단위는 금액이 그대로여도 보이게 제목에 둔다.
    status: `총 ${won(b.total)} · ${won(b.unit)} 단위`,
    body: [...(each ? [`${b.people}명 · 한 사람 ${won(each)}`, rest] : ['나눌 단위가', '너무 큽니다']), ...(news ? [news] : [])].join('\n'),
    hint: ' ',
    hintBright: false,
    focus: news || !each ? undefined : 0,
    layout: each ? sceneOf(b, each, rest, news) : undefined,
  }
}
