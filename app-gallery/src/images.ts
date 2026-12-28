import { GLASSES_LIMIT, PHONE_LIMIT, PHONE_MAX, type Crop } from './draft.ts'
import { strip } from './png.ts'

/** 그림 글자(base64)의 실제 크기 */
const size = (data: string) => (data.length * 3) / 4
export const toBase64 = (url: string) => url.slice(url.indexOf(',') + 1)

const toPng = (canvas: HTMLCanvasElement) => `data:image/png;base64,${btoa(strip(atob(toBase64(canvas.toDataURL('image/png')))))}`

function draw(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  return { canvas, context }
}

const decode = (file: Blob) =>
  createImageBitmap(file).catch(() => {
    throw new Error('그림을 읽을 수 없습니다. PNG나 JPG 파일을 골라 주세요.')
  })

/** 안경 화면 그림. 글자가 있는 부분의 자리도 찾는다. 다시 그리면서 사진 정보는 빠진다. */
export async function glassesImage(file: Blob): Promise<{ url: string; crop: Crop }> {
  const bitmap = await decode(file)
  if (bitmap.width !== 576 || bitmap.height !== 288) throw new Error(`가로 576, 세로 288 그림이어야 합니다. 고른 그림은 ${bitmap.width}×${bitmap.height}입니다.`)
  const { canvas, context } = draw(bitmap, 576, 288)
  const { data } = context.getImageData(0, 0, 576, 288)
  let [left, top, right, bottom] = [576, 288, -1, -1]
  for (let y = 0; y < 288; y++) {
    for (let x = 0; x < 576; x++) {
      const i = (y * 576 + x) * 4
      if (data[i + 1] <= 40 || data[i + 3] <= 40) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = y
    }
  }
  if (right < 0) throw new Error('그림에서 글자를 찾지 못했습니다. 검은 바탕에 밝은 글자가 있는 안경 화면을 골라 주세요.')
  const url = toPng(canvas)
  if (size(toBase64(url)) > GLASSES_LIMIT) throw new Error('그림이 너무 큽니다. 시뮬레이터에서 저장한 화면을 그대로 골라 주세요.')
  return { url, crop: { x: left, y: top, w: right - left + 1, h: bottom - top + 1 } }
}

/** 폰 화면 그림. 한도에 들어올 때까지 줄인다. */
export async function phoneImage(file: Blob): Promise<string> {
  const bitmap = await decode(file)
  let scale = Math.min(1, PHONE_MAX.width / bitmap.width, PHONE_MAX.height / bitmap.height)
  for (; bitmap.width * scale >= 240; scale *= 0.8) {
    const { canvas } = draw(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
    const url = toPng(canvas)
    if (size(toBase64(url)) <= PHONE_LIMIT) return url
  }
  throw new Error('그림을 충분히 줄이지 못했습니다. 사진이 없는 앱 화면을 골라 주세요.')
}
