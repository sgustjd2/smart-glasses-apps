// 시각이 적힌 가사 파일(LRC). 음악 파일과 이름이 같으면 짝이 된다.
export type Line = { at: number; text: string }

/** 맥에서 온 파일 이름은 한글이 풀려 있어 모아서 비교한다 */
export const keyOf = (fileName: string) => fileName.normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').trim().toLowerCase()

/** 한국어 LRC에는 옛 인코딩(CP949)이 많다 */
export function decode(bytes: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('euc-kr').decode(bytes) }
}

export function parseLrc(raw: string): Line[] {
  // offset(ms)이 양수면 가사가 그만큼 먼저 나온다.
  const offset = Number(raw.match(/^\s*\[offset:\s*([+-]?\d+)\]/im)?.[1] ?? 0) / 1000
  const lines: Line[] = []
  for (const row of raw.split(/\r?\n/)) {
    const tags = row.match(/^\s*(\[\d+:\d{1,2}(?:[.:]\d+)?\]\s*)+/)?.[0]
    if (!tags) continue
    const text = row.slice(tags.length).replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim()
    for (const [, min, sec, part = '0'] of tags.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d+))?\]/g)) {
      lines.push({ at: Math.max(0, Number(min) * 60 + Number(sec) + Number(`0.${part}`) - offset), text })
    }
  }
  return lines.sort((a, b) => a.at - b.at)
}

/** 지금 부르는 줄. 첫 줄 전이면 -1 */
export function lineAt(lines: Line[], at: number): number {
  let found = -1
  while (found + 1 < lines.length && lines[found + 1].at <= at) found++
  return found
}
