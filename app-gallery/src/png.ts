// 그림 한 장을 그리는 데 필요한 조각만 둔다. 움직이는 그림(acTL)이나 글, 사진 정보는 받지 않는다.
const KEEP = ['IHDR', 'PLTE', 'tRNS', 'sRGB', 'IDAT', 'IEND']
const HEAD = '\x89PNG\r\n\x1a\n'

const number = (raw: string, at: number) => ((raw.charCodeAt(at) << 24) | (raw.charCodeAt(at + 1) << 16) | (raw.charCodeAt(at + 2) << 8) | raw.charCodeAt(at + 3)) >>> 0

/** PNG를 조각으로 나눈다. 끝까지 맞지 않으면 null */
function chunks(raw: string) {
  if (!raw.startsWith(HEAD)) return null
  const list: { type: string; text: string }[] = []
  for (let at = HEAD.length; at < raw.length; ) {
    const end = at + 12 + number(raw, at)
    if (!(end <= raw.length)) return null
    list.push({ type: raw.slice(at + 4, at + 8), text: raw.slice(at, end) })
    at = end
  }
  return list
}

/** 필요 없는 조각을 뺀다. */
export const strip = (raw: string) => HEAD + chunks(raw)!.filter(({ type }) => KEEP.includes(type)).map(({ text }) => text).join('')

/** 멈춘 그림 한 장이 맞으면 크기를 돌려준다. */
export function pngSize(raw: string) {
  const list = chunks(raw)
  if (!list || list[0]?.type !== 'IHDR' || list[0].text.length !== 25 || list.at(-1)!.type !== 'IEND') return null
  const count = (name: string) => list.filter(({ type }) => type === name).length
  if (count('IHDR') !== 1 || count('IEND') !== 1 || !count('IDAT') || list.some(({ type }) => !KEEP.includes(type))) return null
  return { width: number(raw, 16), height: number(raw, 20) }
}
