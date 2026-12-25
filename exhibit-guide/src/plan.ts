// 평면도 사진을 안경 크기의 선 그림으로 바꾼다. 사진은 저장하지 않고 선만 남긴다.
import { MAP_HEIGHT, MAP_WIDTH } from './device.ts'
import type { Plan } from './tour.ts'

/** 선으로 볼 칸의 비율. 너무 많으면 자리를 알아보기 어렵다 */
const LINE_SHARE = 0.12
const MIN_EDGE = 24

/** 비율을 지키며 안경 약도 크기에 맞춘다 */
export function fit(width: number, height: number): { w: number; h: number } {
  const scale = Math.min(MAP_WIDTH / width, MAP_HEIGHT / height)
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) }
}
export const BLANK: Plan = { w: MAP_WIDTH, h: MAP_HEIGHT, lines: '' }

/** gray는 w×h의 밝기(0~255). 밝기가 갑자기 바뀌는 곳을 선으로 본다 */
export function edges(gray: Uint8ClampedArray | number[], w: number, h: number): Uint8Array {
  const at = (x: number, y: number) => gray[Math.min(h - 1, y) * w + Math.min(w - 1, x)]
  const power = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) power[y * w + x] = Math.abs(at(x + 1, y) - at(x, y)) + Math.abs(at(x, y + 1) - at(x, y))
  const sorted = Float32Array.from(power).sort()
  const limit = Math.max(MIN_EDGE, sorted[Math.floor(sorted.length * (1 - LINE_SHARE))])
  return Uint8Array.from(power, (p) => (p >= limit ? 1 : 0))
}
export function pack(bits: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0
    for (let b = 0; b < 8; b++) byte |= (bits[i + b] ?? 0) << b
    text += String.fromCharCode(byte)
  }
  return btoa(text)
}
export function unpack(lines: string, size: number): Uint8Array {
  const text = atob(lines)
  return Uint8Array.from({ length: size }, (_, i) => (text.charCodeAt(i >> 3) >> (i & 7)) & 1)
}

export function planOf(photo: CanvasImageSource, width: number, height: number): Plan {
  const { w, h } = fit(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  g.imageSmoothingQuality = 'high'
  g.drawImage(photo, 0, 0, w, h)
  const { data } = g.getImageData(0, 0, w, h)
  const gray = Array.from({ length: w * h }, (_, i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2])
  return { w, h, lines: pack(edges(gray, w, h)) }
}
