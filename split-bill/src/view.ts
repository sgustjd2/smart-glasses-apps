// 안경에 띄울 글을 만든다.
import type { Big } from './big.ts'
import { type Bill, type Payment, split, won } from './bill.ts'

/** 위에서부터 총액과 단위, 나눈 금액. hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두).
 *  big은 크게 보여 줄 때의 글이고, 큰 글자를 못 쓰면 위의 글을 그대로 쓴다. of가 바뀌면 화면을 다시 만든다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; big?: { of: string; items: Big[]; body: string; hint?: string; focus?: number } }

export function glassesView(b: Bill, waiting?: Payment): GlassesView {
  if (!b.total) return { status: '더치페이 계산', body: '카드로 결제하면\n금액이 들어옵니다', hint: ' ', hintBright: false }
  const { each, payer } = split(b)
  // 그림이 글보다 늦게 바뀌므로, 몇 명일 때의 금액인지 그림 안에 함께 적는다.
  const items: Big[] = [{ title: `${b.people}명 · 한 사람`, value: won(each), notes: [] }]
  if (payer !== each) items.push({ title: '계산한 사람', value: won(payer), notes: [] })
  const rest = payer === each ? '모두 같은 금액' : `계산한 사람 ${won(payer)}`
  const news = waiting ? `새 결제 ${won(waiting.total)} · 폰에서 고르세요` : ''
  return {
    // 누를 때마다 바뀌는 단위는 금액이 그대로여도 보이게 제목에 둔다.
    status: `총 ${won(b.total)} · ${won(b.unit)} 단위`,
    body: [...(each ? [`${b.people}명 · 한 사람 ${won(each)}`, rest] : ['나눌 단위가', '너무 큽니다']), ...(news ? [news] : [])].join('\n'),
    hint: ' ',
    hintBright: false,
    focus: news || !each ? undefined : 0,
    ...(each ? { big: { of: '', items, body: news || (payer === each ? '모두 같은 금액' : ' '), focus: news ? 0 : undefined } } : null),
  }
}
