// 노션 강의안을 읽기 좋은 대본으로 정리한다. md 파일 열기와 붙여넣기가 함께 쓴다.

const MAX_MINUTES = 600
const TIME = String.raw`(?:(\d+(?:\.\d+)?)\s*시간\s*)?(?:(\d+)\s*분)?`
const PATTERNS = [
  new RegExp(String.raw`^(.*?)[(（\[]\s*${TIME}\s*[)）\]]$`),
  new RegExp(String.raw`^(.*?)${TIME}$`),
]
// 시간 바로 앞이 이렇게 끝나면 범위(10~15분), 시각(3시 30분), 잘린 숫자(1,200분)일 수 있다.
const UNSURE = /[~∼〜+]\s*$|\d[.,:/\-–—]$|(분|시간)\s*[-–—]\s*$|\d\s*시\s*$/

/** 제목 끝의 시간을 떼어 낸다. lecture-import/src/convert.ts에서 옮겼다. 고칠 때는 함께 고친다. */
export function parseHeading(raw: string): { name: string; minutes: number | null; unclear: boolean } {
  for (const pattern of PATTERNS) {
    const [, before, hours, mins] = raw.match(pattern) ?? []
    if (hours === undefined && mins === undefined) continue
    const minutes = Number(hours ?? 0) * 60 + Number(mins ?? 0)
    if (UNSURE.test(before) || !Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) break
    return { name: before.replace(/[\s\-–—:·|,]+$/, '') || raw, minutes, unclear: false }
  }
  return { name: raw, minutes: null, unclear: /\d\s*(시간|분)/.test(raw) }
}

const BARE_HEADING_MAX = 40 // '#' 없이 제목으로 볼 가장 긴 줄(글자)

// 뒤돌아보기 정규식((?<=)은 옛 아이폰에서 앱 전체를 멈추므로 쓰지 않는다.
// 곱셈(3*4), 거듭제곱(2**3), snake_case, '네~~'를 지우지 않게 기호의 앞뒤 글자를 함께 본다.
const EMPHASIS = [
  /(^|[^*])(\*\*\*)(?=[^\s*])([^\n]*?[^\s*])\*\*\*(?!\*)/g,
  /(^|[^*])(\*\*)(?=[^\s*])([^\n]*?[^\s*])\*\*(?!\*)/g,
  /(^|[\s("'“‘「[])(\*)(?=[^\s*])([^*\n]*?[^\s*])\*(?![*0-9A-Za-z])/g,
  /(^|[\s("'“‘「[])(__?)(?=[^\s_])([^\n]*?[^\s_])\2(?![_0-9A-Za-z])/g,
  /(^|[\s("'“‘「[])(~~)(?=[^\s~])([^~\n]*?[^\s~])~~(?!~)/g,
]

/** 정리한 글과 뺀 것의 이름을 돌려준다. 뺄 것이 없으면 원문 그대로다. */
export function cleanScript(raw: string): { text: string; removed: string[] } {
  const removed = new Set<string>()

  const inline = (line: string) => {
    // 코드와 역슬래시로 지킨 글자는 따로 두었다가 끝에 되돌린다.
    const kept: string[] = []
    const keep = (text: string) => `\uE000${kept.push(text) - 1}\uE001`
    let out = line
      .replace(/`([^`\n]+)`/g, (_, code: string) => (removed.add('코드 기호'), keep(code)))
      .replace(/\\([*_~`])/g, (_, char: string) => (removed.add('역슬래시'), keep(char)))
      .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, () => (removed.add('이미지'), ''))
      .replace(/\[([^[\]\n]+)\]\((?=[^\s)]*[/.#:%])(?:[^\s()]|\([^\s()]*\))+\)/g, (_, text: string) => (removed.add('링크 주소'), text))
    for (const pattern of EMPHASIS) {
      out = out.replace(pattern, (all: string, before: string, mark: string, text: string, at: number) => {
        const next = out[at + all.length] ?? ''
        const power = mark === '**' && /[0-9A-Za-z)]/.test(before) && /^[0-9A-Za-z(]/.test(text) && /[0-9A-Za-z(]/.test(next)
        const identifier = mark[0] === '_' && /^\w+$/.test(text)
        if (power || identifier) return all
        removed.add(mark === '~~' ? '취소선 기호' : '굵게·기울임 기호')
        return before + text
      })
    }
    return out.replace(/\uE000(\d+)\uE001/g, (_, i) => kept[Number(i)])
  }

  const withoutTime = (heading: string) => {
    const { name } = parseHeading(heading)
    if (name !== heading) removed.add('제목의 시간')
    return name
  }

  /** null이면 줄을 통째로 뺀다. */
  const cleanLine = (line: string): string | null => {
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) return removed.add('구분선'), null
    let rest = line
    for (let m; (m = rest.match(/^\s*>\s+(.*)$/)); rest = m[1]) removed.add('인용 기호')
    const heading = rest.match(/^\s*#{1,6}\s+(.*)$/)
    if (heading) {
      removed.add('제목 기호(#)')
      return withoutTime(inline(heading[1]).trim()) || null
    }
    const bullet = rest.match(/^\s*[-*+•◦▪](?:\s+\[[ xX]\])?\s+(.*)$/)
    if (bullet) {
      removed.add('글머리표')
      return inline(bullet[1]) || null
    }
    const text = inline(rest)
    if (!text.trim() && line.trim()) return null // 이미지만 있던 줄
    const title = text.trim()
    const bare = title.length <= BARE_HEADING_MAX && /[^\s.。]\s*[(（[][^(（[]*[)）\]]$/.test(title)
    return bare && parseHeading(title).name !== title ? withoutTime(title) : text
  }

  const lines = raw.split(/\r\n|\r|\n/)
  const out: string[] = []
  let gap = false // 방금 줄을 뺐으면 앞뒤 빈 줄이 겹치지 않게 한다
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) {
      const end = lines.findIndex((line, at) => at > i && /^\s*```\s*$/.test(line))
      if (end > 0) {
        removed.add('코드 기호')
        out.push(...lines.slice(i + 1, end))
        i = end
        continue
      }
    }
    const line = cleanLine(lines[i])
    if (line === null) gap = true
    else if (!gap || line.trim() || out.at(-1)?.trim()) {
      out.push(line)
      gap = false
    }
  }
  return removed.size ? { text: out.join('\n'), removed: [...removed] } : { text: raw, removed: [] }
}
