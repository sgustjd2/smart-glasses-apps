// 안경에 띄울 글을 만든다.
import { type Bill, type Payment, split, won } from './bill.ts'

/** 위에서부터 총액과 인원, 나눈 금액, 안내. hintBright면 안내도 밝게 한다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean }

export function glassesView(b: Bill, waiting?: Payment): GlassesView {
  if (!b.total) return { status: '더치페이 계산', body: '카드로 결제하면\n금액이 들어옵니다', hint: ' ', hintBright: false }
  const { each, payer } = split(b)
  return {
    status: `총 ${won(b.total)} · ${b.people}명 · ${won(b.unit)} 단위`,
    body: each ? `한 사람 ${won(each)}\n${payer === each ? '모두 같은 금액' : `계산한 사람 ${won(payer)}`}` : '나눌 단위가\n너무 큽니다',
    hint: waiting ? `새 결제 ${won(waiting.total)} · 폰에서 고르세요` : '위로 밀면 +1명 · 아래로 -1명 · 누르면 단위',
    hintBright: !!waiting,
  }
}
