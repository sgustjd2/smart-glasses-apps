// 안경 화면을 글 상자와 그림으로 그리는 공통 부분. 배치는 앱마다 정하고, 여기서는 바뀐 것만 보낸다.
// 그림은 글보다 늦게(0.5~2초) 바뀐다. 한 그림 안에 이름과 값을 함께 넣고, 무엇을 보여 주는지 바뀌면 key를 바꿔 옛 그림을 지운다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult,
  RebuildPageContainer, StartUpPageCreateResult, TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'

/** 그림에 그릴 것. 값만 담아 두어 바뀌었는지 비교하고 시험할 수 있게 한다 */
export type Op =
  /** 글. max를 넘으면 …로 자른다. y는 글의 밑선 */
  | ['text', text: string, x: number, y: number, size: number, color?: string, align?: 'left' | 'center' | 'right', max?: number]
  /** 이어 쓰는 글(큰 숫자와 작은 단위). max를 넘으면 함께 줄인다 */
  | ['run', x: number, y: number, parts: [text: string, size: number, color?: string][], max?: number]
  | ['rect', x: number, y: number, w: number, h: number, color?: string, fill?: boolean, radius?: number]
  | ['line', x1: number, y1: number, x2: number, y2: number, width?: number, color?: string]
  | ['circle', x: number, y: number, r: number, color?: string, fill?: boolean]
  /** 고리의 일부. from과 to는 0~1이고 12시에서 시계 방향 */
  | ['arc', x: number, y: number, r: number, from: number, to: number, width: number, color?: string]
  | ['poly', points: [number, number][], color?: string]

/** 글 상자. border는 테두리 두께(0이면 없음), color는 글 밝기(0~4) */
export type Box = { x: number; y: number; w: number; h: number; text: string; color?: number; border?: number }
/** 그림. w는 20~288, h는 20~144 */
export type Pic = { x: number; y: number; w: number; h: number; ops: Op[] }
/** boxes[0]이 조작을 받으므로 넘치지 않는 글을 둔다. 상자는 8개, 그림은 4개까지 */
export type Layout = { key: string; boxes: Box[]; pics?: Pic[] }

const FONT = '"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif'
const RETRY_MS = 1000
/** 잇달아 이만큼 실패하면 글로만 보여 준다 */
const MAX_FAILURES = 2

const font = (size: number) => `700 ${size}px ${FONT}`

export async function draw({ w, h, ops }: Pic): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  g.lineCap = 'round'
  const cut = (text: string, max: number) => {
    let shown = text
    while (shown.length > 1 && g.measureText(shown).width > max) shown = `${shown.replace(/…$/, '').slice(0, -1)}…`
    return shown
  }
  for (const op of ops) {
    if (op[0] === 'text') {
      const [, text, x, y, size, color = '#fff', align = 'left', max = w] = op
      g.font = font(size)
      g.fillStyle = color
      g.textAlign = align
      g.fillText(cut(text, max), x, y)
    } else if (op[0] === 'run') {
      const [, x, y, parts, max = w - x] = op
      g.textAlign = 'left'
      const widthAt = (scale: number) => parts.reduce((sum, [text, size]) => { g.font = font(Math.round(size * scale)); return sum + g.measureText(text).width + 2 }, 0)
      let scale = 1
      while (scale > 0.4 && widthAt(scale) > max) scale -= 0.05
      let at = x
      for (const [text, size, color = '#fff'] of parts) {
        g.font = font(Math.round(size * scale))
        g.fillStyle = color
        g.fillText(text, at, y)
        at += g.measureText(text).width + 2
      }
    } else if (op[0] === 'rect') {
      const [, x, y, width, height, color = '#fff', fill = false, radius = 6] = op
      g.beginPath()
      g.roundRect(x, y, width, height, radius)
      g.lineWidth = 2
      g.fillStyle = g.strokeStyle = color
      if (fill) g.fill()
      else g.stroke()
    } else if (op[0] === 'line') {
      const [, x1, y1, x2, y2, width = 3, color = '#fff'] = op
      g.lineWidth = width
      g.strokeStyle = color
      g.beginPath()
      g.moveTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    } else if (op[0] === 'circle') {
      const [, x, y, r, color = '#fff', fill = true] = op
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.lineWidth = 3
      g.fillStyle = g.strokeStyle = color
      if (fill) g.fill()
      else g.stroke()
    } else if (op[0] === 'arc') {
      const [, x, y, r, from, to, width, color = '#fff'] = op
      const angle = (part: number) => -Math.PI / 2 + Math.PI * 2 * part
      g.lineWidth = width
      g.strokeStyle = color
      g.beginPath()
      g.arc(x, y, r, angle(from), angle(to))
      g.stroke()
    } else {
      const [, points, color = '#fff'] = op
      g.fillStyle = color
      g.beginPath()
      points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      g.fill()
    }
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('그림을 그리지 못함')
  return new Uint8Array(await blob.arrayBuffer())
}

/** 이 값이 바뀌면 페이지를 다시 만든다 */
const shapeOf = (l: Layout) => JSON.stringify([l.key, l.boxes.map((b) => [b.x, b.y, b.w, b.h, b.border ?? 0]), (l.pics ?? []).map((p) => [p.x, p.y, p.w, p.h])])

const pageOf = ({ boxes, pics = [] }: Layout) => ({
  containerTotalNum: boxes.length + pics.length,
  textObject: boxes.map(({ x, y, w, h, text, color = 4, border = 0 }, i) => new TextContainerProperty({
    containerID: i + 1, containerName: `b${i}`, xPosition: x, yPosition: y, width: w, height: h, content: text || ' ', textColor: color,
    borderWidth: border, borderColor: 8, borderRadius: border ? 8 : 0, paddingLength: border ? 6 : 4, isEventCapture: i ? 0 : 1,
  })),
  ...(pics.length ? { imageObject: pics.map(({ x, y, w, h }, i) => new ImageContainerProperty({ containerID: 10 + i, containerName: `p${i}`, xPosition: x, yPosition: y, width: w, height: h })) } : null),
})

/**
 * toLayout의 둘째 값이 true면 그림을 보낼 수 없으니 글로만 된 배치를 돌려줘야 한다.
 * 상자 글은 제자리에서 갱신하고, 그림은 바뀐 것만 한 장씩 보낸다.
 */
export async function createScene<V>(bridge: EvenAppBridge, view: V, toLayout: (view: V, noPics: boolean) => Layout, render: (pic: Pic) => Promise<Uint8Array> = draw) {
  let latest = view
  let failures = 0
  let wanted = toLayout(view, false)
  let shown: Layout | null = wanted
  let sent: string[] = []
  let sending = false
  let failedAt = -Infinity

  const pending = () => (wanted.pics ?? []).findIndex((p, i) => JSON.stringify(p.ops) !== sent[i])
  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(wanted)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted || pending() >= 0) {
        const next = wanted
        if (!shown || shapeOf(shown) !== shapeOf(next)) {
          sent = []
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(next))))) { shown = null; break }
        } else if (shown !== next) {
          let ok = true
          for (const [i, { text, color = 4 }] of next.boxes.entries()) {
            const before = shown.boxes[i]
            if (before.text === text && (before.color ?? 4) === color) continue
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `b${i}`, content: text || ' ', textColor: color }))))) break
          }
          if (!ok) break
        }
        shown = next
        // 새 배치가 생기면 남은 그림은 버리고 처음부터 다시 본다.
        for (let i = pending(); i >= 0 && wanted === next; i = pending()) {
          let ok = false
          const pic = next.pics![i]
          try {
            const imageData = await render(pic)
            // 실패해도 글자로 된 까닭을 돌려주므로 성공인지 따로 본다.
            ok = ImageRawDataUpdateResult.isSuccess(await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: 10 + i, containerName: `p${i}`, imageData })))
          } catch (error) { console.error('그림을 보내지 못함', error) }
          if (!ok) {
            if (++failures >= MAX_FAILURES) wanted = toLayout(latest, true)
            break
          }
          failures = 0
          sent[i] = JSON.stringify(pic.ops)
        }
        if (shown === wanted && pending() >= 0) break
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
      shown = null
    } finally {
      sending = false
      if (shown !== wanted || pending() >= 0) failedAt = Date.now()
    }
  }

  void flush()

  return {
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(next: V) {
      latest = next
      const layout = toLayout(next, failures >= MAX_FAILURES)
      const changed = JSON.stringify(layout) !== JSON.stringify(wanted)
      if (changed) wanted = layout
      if (changed || ((shown !== wanted || pending() >= 0) && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      failures = 0
      wanted = toLayout(latest, false)
      failedAt = -Infinity
    },
  }
}
