// 붙여넣은 가사를 소절로 나눈다.

export type Line = { part: string; text: string }
/** times: 소절이 시작하는 때(ms). 모든 줄에 시각이 적힌 가사(LRC)일 때만 있다 */
export type Lyrics = { title: string; lines: Line[]; times: number[] | null }

const PART = '(?:\\d\\s*절|절|후렴구?|(?:프리|포스트)?\\s*코러스|인트로|아웃트로|엔딩|브릿지|브리지|랩|훅|도입부|verse|(?:pre|post)?[\\s-]*chorus|refrain|bridge|hook|rap|intro|outro|interlude)'
const PART_RE = new RegExp(`^${PART}\\s*\\d*$`, 'i')
/** [Verse 2: 이름]처럼 부르는 사람이 붙은 부분 이름 */
const PART_BY_RE = new RegExp(`^(${PART}\\s*\\d*)\\s*[:：]\\s*(.+)$`, 'i')
const REPEAT_RE = new RegExp(`^(${PART}\\s*\\d*)\\s*(?:반복|(?:repeat))?\\s*(?:[x×*]\\s*(\\d))?\\s*(?:반복|번)?$`, 'i')
const BREAK_RE = /^(?:간주|전주|후주|instrumental|interlude)(?:\s*중)?$/i
const CREDIT_RE = /^(?:작사|작곡|편곡|노래|가수|아티스트|앨범|작사\/작곡|lyrics by|composed by|arranged by|artist|album)\s*[:：]/i
const STAMP = /^\s*\[(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?\]/
const BREAK = '(간주)'

type Raw = Line & { at: number | null; section: string; block: number }

const sameName = (a: string, b: string) => a.replace(/[\s-]/g, '').toLowerCase() === b.replace(/[\s-]/g, '').toLowerCase()

export function parseLyrics(raw: string): Lyrics {
  const out: Raw[] = []
  let title = ''
  let offset = 0
  /** 1절, 후렴 같은 부분과 그 부분을 부르는 사람 */
  let section = ''
  let singer = ''
  let block = 0
  /** 이름만 적힌 부분. 다음 줄이 이어지지 않으면 앞에서 부른 같은 부분을 넣는다 */
  let open: { name: string; from: number } | null = null

  const start = (name: string) => { section = name; singer = ''; block++ }
  const repeat = (name: string, times: number): boolean => {
    const first = out.find((l) => sameName(l.section, name))
    if (!first) return false
    const lines = out.filter((l) => l.block === first.block)
    for (let n = 0; n < times; n++) { block++; out.push(...lines.map((l) => ({ ...l, block, at: null }))) }
    return true
  }
  const close = () => {
    if (open && out.length === open.from) repeat(open.name, 1)
    open = null
  }

  for (const source of raw.normalize('NFC').replace(/\r\n?/g, '\n').split('\n')) {
    let text = source.trim()
    const meta = text.match(/^\[(ti|ar|al|by|offset|length|re|ve|au|la)\s*:\s*(.*)\]$/i)
    if (meta) {
      if (/^ti$/i.test(meta[1])) title = meta[2].trim()
      if (/^offset$/i.test(meta[1])) offset = Number(meta[2]) || 0
      continue
    }
    const stamps: number[] = []
    for (let m = text.match(STAMP); m; m = text.match(STAMP)) {
      stamps.push(Number(m[1]) * 60_000 + Number(m[2]) * 1000 + Number((m[3] ?? '0').padEnd(3, '0')))
      text = text.slice(m[0].length).trim()
    }
    text = text.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').replace(/^[♪♫♬\s]+|[♪♫♬\s]+$/g, '').replace(/\s+/g, ' ')
    if (!text && !stamps.length) continue
    if (/^[-=_*~─━.]+$/.test(text) || CREDIT_RE.test(text)) continue

    const boxed = text.match(/^[[(<【](.{1,30})[\])>】]$/)
    const name = (boxed ? boxed[1] : text).replace(/\s*[:：]$/, '').trim()
    const sung = boxed && name.match(PART_BY_RE)
    if (!text || BREAK_RE.test(name)) {
      text = BREAK
      if (!stamps.length) { close(); start('') }
    }
    else if (!stamps.length) {
      const again = name.match(REPEAT_RE)
      const says = again && (/반복|repeat/i.test(name) || again[2])
      if (says && again) {
        close()
        // 앞에 그 부분이 없으면 적힌 그대로 보여 준다.
        if (repeat(again[1].trim(), Number(again[2] ?? 1))) { start(''); continue }
      } else if (PART_RE.test(name) || sung) {
        close()
        start(sung ? sung[1].trim() : name)
        if (sung) singer = sung[2]
        open = { name: section, from: out.length }
        continue
      } else if (/^[[【]/.test(text) && boxed) {
        // [지민]처럼 부르는 사람만 적은 줄. 뒤에 가사가 이어진다.
        singer = name
        open = null
        continue
      }
    }
    const lead = text.match(/^\[([^\]]{1,30})\]\s*(.+)$/)
    if (lead) {
      if (PART_RE.test(lead[1].trim())) { close(); start(lead[1].trim()) } else singer = lead[1].trim()
      text = lead[2]
    }
    const line = { part: [section, singer].filter(Boolean).join(' '), section, block, text }
    if (stamps.length) for (const at of stamps) out.push({ ...line, at: Math.max(0, at - offset) })
    else out.push({ ...line, at: null })
  }
  close()

  const timed = out.length > 1 && out.every((l) => l.at !== null)
  if (timed) out.sort((a, b) => a.at! - b.at!)
  return { title, lines: out.map(({ part, text }) => ({ part, text })), times: timed ? out.map((l) => l.at!) : null }
}
