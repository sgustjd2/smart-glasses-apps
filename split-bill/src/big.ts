// 큰 글자. 안경 글꼴은 크기를 바꿀 수 없어 그림으로 그려 보낸다.
// 그림은 글보다 늦게(0.5~2초) 바뀐다. 그래서 한 그림 안에 이름과 값을 함께 넣어, 늦게 바뀌어도 틀린 짝이 되지 않게 한다.
import { type EvenAppBridge, ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult } from '@evenrealities/even_hub_sdk'

/** value의 숫자는 가장 크게, 나머지는 작게 그린다. 숫자가 없으면 모두 중간 크기로 그린다 */
export type Big = { title?: string; value: string; notes: string[]; font?: string }

const WIDTH = 288
const FONT = '"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif'
const TITLE = 26
const NOTE = 21
/** 잇달아 이만큼 실패하면 글로만 보여 준다 */
const MAX_FAILURES = 2

export const bigBoxes = (count: number, y: number, height: number) => Array.from({ length: count }, (_, i) =>
  new ImageContainerProperty({ containerID: 10 + i, containerName: `big${i}`, xPosition: i * WIDTH, yPosition: y, width: WIDTH, height }))

/** 숫자와 글자를 나눈다. '1시간 23분' → 1, 시간 , 23, 분 */
export const pieces = (value: string) => value.match(/[\d,.:]+|[^\d,.:]+/g) ?? []

async function draw({ title, value, notes, font = FONT }: Big, height: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, WIDTH, height)
  const text = (words: string, x: number, y: number, size: number, color: string, room: number) => {
    g.font = `700 ${size}px ${font}`
    g.fillStyle = color
    let shown = words
    while (shown.length > 1 && g.measureText(shown).width > room) shown = `${shown.replace(/…$/, '').slice(0, -1)}…`
    g.fillText(shown, x, y)
    return g.measureText(shown).width
  }
  // 왼쪽 여백은 글 상자와 맞춘다.
  const left = 12
  const room = WIDTH - left * 2
  if (title) text(title, left, TITLE - 3, TITLE, '#fff', room)

  const top = title ? TITLE + 4 : 0
  const parts = pieces(value)
  const numeric = /\d/.test(value)
  const sizeOf = (part: string, scale: number) => Math.round((!numeric ? 48 : /\d/.test(part) ? Math.min(84, (height - top) * 1.25) : 30) * scale)
  const widthAt = (scale: number) => parts.reduce((sum, p) => { g.font = `700 ${sizeOf(p, scale)}px ${font}`; return sum + g.measureText(p).width }, 0)
  g.font = `700 ${NOTE}px ${font}`
  const side = notes.length ? Math.max(...notes.map((n) => g.measureText(n).width)) + 14 : 0
  let scale = 1
  while (scale > 0.3 && widthAt(scale) > room - side) scale -= 0.05
  const base = height - Math.max(4, (height - top - sizeOf(numeric ? '0' : '', scale) * 0.74) / 2)
  let x = left
  for (const part of parts) x += text(part, x, base, sizeOf(part, scale), '#fff', room)
  notes.forEach((n, i) => text(n, x + 14, base - (notes.length - 1 - i) * (NOTE + 6), NOTE, '#999', WIDTH - x - 14))

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('큰 글자를 그리지 못함')
  return new Uint8Array(await blob.arrayBuffer())
}

export function createBigs(bridge: EvenAppBridge, height: number) {
  let sent: string[] = []
  let failures = 0
  const waiting = (items: Big[]) => items.findIndex((x, i) => JSON.stringify(x) !== sent[i])
  return {
    /** 그림을 보낼 수 없어 글로만 보여 줘야 하는지 */
    off: () => failures >= MAX_FAILURES,
    pending: (items: Big[]) => waiting(items) >= 0,
    /** 페이지를 다시 만들면 그림도 지워진다 */
    cleared() { sent = [] },
    retry() { failures = 0 },
    /** 바뀐 그림을 한 장씩 보낸다. stale이면 남은 것은 버린다. 다 보냈거나 버렸으면 true */
    async send(items: Big[], stale: () => boolean): Promise<boolean> {
      for (let i = waiting(items); i >= 0 && !stale(); i = waiting(items)) {
        let ok = false
        try {
          const imageData = await draw(items[i], height)
          // 실패해도 글자로 된 까닭을 돌려주므로 성공인지 따로 본다.
          ok = ImageRawDataUpdateResult.isSuccess(await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: 10 + i, containerName: `big${i}`, imageData })))
        } catch (error) { console.error('큰 글자를 보내지 못함', error) }
        if (!ok) { failures++; return false }
        failures = 0
        sent[i] = JSON.stringify(items[i])
      }
      return true
    },
  }
}
