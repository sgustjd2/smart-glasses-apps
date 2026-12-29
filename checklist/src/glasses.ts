// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없거나 그림을 못 보내면 줄마다 띄운 글로 보여 준다.
// 지금 챙길 것이 안경에 나온 것을 확인할 수 있게, 보내는 글을 지켜본다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { BRIGHT, boxHeight, DIM, ROW_PITCH, ROW_X, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (ROWS - row) * ROW_PITCH

/** 첫 상자는 상태이고 그 아래는 한 줄씩이다. 지금 챙길 것만 밝다 */
export function textLayout(v: GlassesView): Layout {
  const now = v.body.split('\n')
  const lines = [...now, ...v.next.split('\n')]
  const texts = [
    { text: v.hint.trim() ? v.hint : v.status, color: v.hintBright ? BRIGHT : DIM },
    ...Array.from({ length: ROWS }, (_, i) => ({ text: lines[i] || ' ', color: i < now.length ? BRIGHT : DIM })),
  ]
  return { key: 'rows', boxes: texts.map((t, i) => ({ ...t, x: ROW_X, y: rowY(i), w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1) })) }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => (v.layout && !(noPics && v.layout.pics?.length) ? v.layout : textLayout(v))

/** 지금 챙길 것이 담긴 상자들. 배치에서는 첫 상자, 글 화면에서는 제목 아래의 밝은 줄들이다 */
const bodyBoxes = (v: GlassesView, noPics: boolean): [number, string][] => {
  const layout = toLayout(v, noPics)
  if (layout === v.layout) return [[1, layout.boxes[0].text || ' ']]
  return v.body.split('\n').slice(0, ROWS).map((line, i) => [i + 2, line || ' '])
}

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  /** 안경에 나온 것이 확인된 상자 글. 번호는 containerID */
  const onScreen = new Map<number, string>()
  let wanted = first
  let noPics = false

  type Page = { textObject?: { containerID?: number; content?: string }[]; imageObject?: unknown[] }
  const paged = (page: Page) => {
    onScreen.clear()
    for (const { containerID, content } of page.textObject ?? []) onScreen.set(containerID!, content!)
  }
  const watched = {
    createStartUpPageContainer: async (page: Parameters<EvenAppBridge['createStartUpPageContainer']>[0]) => {
      const result = await bridge.createStartUpPageContainer(page)
      // 0이 성공이다.
      if (!result) paged(page)
      return result
    },
    rebuildPageContainer: async (page: Parameters<EvenAppBridge['rebuildPageContainer']>[0]) => {
      onScreen.clear()
      const ok = await bridge.rebuildPageContainer(page)
      if (ok) paged(page)
      return ok
    },
    textContainerUpgrade: async (box: Parameters<EvenAppBridge['textContainerUpgrade']>[0]) => {
      // 보냈지만 실패하면 무엇이 보이는지 알 수 없다.
      onScreen.delete(box.containerID!)
      const ok = await bridge.textContainerUpgrade(box)
      if (ok) onScreen.set(box.containerID!, box.content!)
      return ok
    },
    updateImageRawData: (data: Parameters<EvenAppBridge['updateImageRawData']>[0]) => bridge.updateImageRawData(data),
  } as unknown as EvenAppBridge

  const scene = await createScene(watched, first, (v: GlassesView, withoutPics) => {
    noPics = withoutPics
    return toLayout(v, withoutPics)
  })

  return {
    /** 실패한 갱신은 다음 호출 때 다시 보낸다 */
    show(v: GlassesView) {
      wanted = v
      scene.show(v)
    },
    /** 보여 주려는 것이 안경에 나왔는지. 아직이면 누르기를 받지 않는다. 그림은 늦어도 따지지 않는다 */
    ready: () => bodyBoxes(wanted, noPics).every(([id, text]) => onScreen.get(id) === text),
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      onScreen.clear()
      scene.invalidate()
    },
  }
}
