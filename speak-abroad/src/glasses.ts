// 안경 화면. 목록은 왼쪽 목록과 오른쪽 상세로 나눈 배치(scene)를, 문장과 대화는 제목, 밝은 글, 어두운 글을 띄운다.
import type { EvenAppBridge, TextContainerProperty } from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, BRIGHT, DIM, LINE_HEIGHT, MAIN_LINES, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH, SUB_LINES } from './device.ts'
import { createScene, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

const height = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2
/** 맨 아랫줄의 위치. 그 위로 줄 간격만큼 올려 쌓는다 */
const LAST = SCREEN_HEIGHT - height(1) - 27

/** 목록은 제목과 한 줄짜리 상자 셋, 문장은 제목과 밝은 글 상자, 어두운 글 상자다 */
export function textLayout(v: GlassesView): Layout {
  const box = (y: number, text: string, color: number, h = height(1)) => ({ x: ROW_X, y, w: SCREEN_WIDTH - ROW_X * 2, h, text: text || ' ', color })
  const head = v.head
  if (v.layout === 'list') {
    const sub = v.sub.split('\n')
    return { key: 'list', boxes: [box(LAST - ROW_PITCH * 3, head, DIM), ...[v.main, sub[0], sub[1]].map((text, i) => box(LAST - ROW_PITCH * (2 - i), text, i ? DIM : BRIGHT))] }
  }
  return { key: 'card', boxes: [box(LAST - ROW_PITCH * 4, head, DIM), box(LAST - ROW_PITCH * 3, v.main, BRIGHT, height(MAIN_LINES)), box(LAST - ROW_PITCH, v.sub, DIM, height(SUB_LINES))] }
}

export const toLayout = (v: GlassesView): Layout => v.scene ?? textLayout(v)

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let wanted = first
  /** 안경에 실제로 올라간 상자의 위치와 글 */
  let shown: { x?: number; y?: number; text?: string }[] = []
  const boxesOf = (list: TextContainerProperty[] = []) => list.map((t) => ({ x: t.xPosition, y: t.yPosition, text: t.content }))
  // 공통 그리기가 부르는 것만 감싸서, 성공한 글을 적어 둔다.
  const watched = {
    async createStartUpPageContainer(page) {
      const result = await bridge.createStartUpPageContainer(page)
      shown = result ? [] : boxesOf(page.textObject)
      return result
    },
    async rebuildPageContainer(page) {
      const ok = await bridge.rebuildPageContainer(page)
      shown = ok ? boxesOf(page.textObject) : []
      return ok
    },
    async textContainerUpgrade(upgrade) {
      const ok = await bridge.textContainerUpgrade(upgrade)
      if (ok) shown[upgrade.containerID! - 1] = { ...shown[upgrade.containerID! - 1], text: upgrade.content }
      return ok
    },
    updateImageRawData: (data) => bridge.updateImageRawData(data),
  } as Pick<EvenAppBridge, 'createStartUpPageContainer' | 'rebuildPageContainer' | 'textContainerUpgrade' | 'updateImageRawData'>
  const scene = await createScene(watched as EvenAppBridge, first, toLayout)
  return {
    /** 실패한 갱신은 다음 호출 때 다시 보낸다 */
    show(v: GlassesView) {
      wanted = v
      scene.show(v)
    },
    /** 지금 상태의 글이 안경에 모두 표시됐는지 */
    current() {
      const { boxes } = toLayout(wanted)
      return shown.length === boxes.length && boxes.every((b, i) => shown[i].x === b.x && shown[i].y === b.y && shown[i].text === (b.text || ' '))
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = []
      scene.invalidate()
    },
  }
}
