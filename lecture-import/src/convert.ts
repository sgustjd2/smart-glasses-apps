// 노션 블록을 강의안으로 바꾼다. 네트워크와 화면을 모른다. 규칙은 DESIGN.md에 있다.

export type Section = { name: string; minutes: number | null; script: string }
export type Lecture = { title: string; sections: Section[]; warnings: string[] }

/** 노션 블록. 내용은 type과 같은 이름의 칸에 있고, children은 서버가 미리 채운다. */
export type Block = {
  type: string
  has_children?: boolean
  children?: Block[]
  /** 연결되지 않은 페이지의 원본을 가리켜 읽지 못한 동기화 블록 */
  unreadable?: boolean
  [content: string]: unknown
}

export const MAX_MINUTES = 600

const TRANSPARENT = new Set(['column_list', 'column', 'synced_block', 'tab'])
const TEXT = new Set(['paragraph', 'quote', 'callout', 'toggle', 'bulleted_list_item', 'numbered_list_item', 'to_do'])
const SILENT = new Set(['divider', 'table_of_contents', 'breadcrumb'])
const SKIPPED: Record<string, string> = {
  image: '이미지', video: '영상', audio: '소리', file: '파일', pdf: 'PDF', code: '코드', equation: '수식',
  bookmark: '링크 카드', embed: '링크 카드', link_preview: '링크 카드', child_page: '하위 페이지',
  child_database: '데이터베이스', meeting_notes: '회의록',
}

const headingLevel = (b: Block) => Number(b.type.match(/^heading_(\d)$/)?.[1] ?? 0)

/** 안쪽 내용이 대본에 필요한 블록인가. 하위 페이지까지 따라 들어가지 않게 서버도 이 기준을 쓴다. */
export const needsChildren = (b: Block) =>
  TRANSPARENT.has(b.type) || TEXT.has(b.type) || b.type === 'table' || headingLevel(b) > 0

const plain = (rich: unknown) =>
  Array.isArray(rich) ? rich.map((r) => String(r?.plain_text ?? '')).join('').trim() : ''
const content = (b: Block) => (b[b.type] ?? {}) as Record<string, unknown>
const textOf = (b: Block) => plain(content(b).rich_text)
const headingText = (b: Block) => textOf(b).replace(/\s+/g, ' ')

const TIME = String.raw`(?:(\d+(?:\.\d+)?)\s*시간\s*)?(?:(\d+)\s*분)?`
const PATTERNS = [
  new RegExp(String.raw`^(.*?)[(（\[]\s*${TIME}\s*[)）\]]$`),
  new RegExp(String.raw`^(.*?)${TIME}$`),
]
// 시간 바로 앞이 이렇게 끝나면 범위(10~15분), 시각(3시 30분), 잘린 숫자(1,200분)일 수 있다.
const UNSURE = /[~∼〜+]\s*$|\d[.,:/\-–—]$|(분|시간)\s*[-–—]\s*$|\d\s*시\s*$/

/** 제목 끝의 시간을 떼어 낸다. 확실하지 않으면 추측하지 않고 unclear로 알린다. */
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

/** 단과 접는 제목을 펼쳐 문서 순서대로 한 줄로 세운다. */
function flatten(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => {
    if (TRANSPARENT.has(b.type) && !b.unreadable) return flatten(b.children ?? [])
    if (headingLevel(b)) return [...(headingText(b) ? [{ ...b, children: undefined }] : []), ...flatten(b.children ?? [])]
    return [b]
  })
}

function sectionLevel(headings: Block[]): number {
  const repeated = (levels: number[]) => levels.filter((level, i) => levels.indexOf(level) !== i)
  const levels = headings.map(headingLevel)
  const timed = headings.filter((b) => parseHeading(headingText(b)).minutes !== null).map(headingLevel)
  // 하나뿐인 단계는 강의 제목일 수 있어 두 번 이상 나온 단계를 먼저 고른다.
  return Math.min(...([repeated(timed), timed, repeated(levels), levels].find((x) => x.length) ?? []))
}

/** 구간 하나에 모으는 내용 */
class Part {
  lines: string[] = []
  tables = 0
  skipped = new Map<string, number>()

  add(blocks: Block[]) {
    let number = 0
    for (const b of blocks) {
      number = b.type === 'numbered_list_item' ? (number ? number + 1 : Number(content(b).list_start_index ?? 1)) : 0
      if (TEXT.has(b.type) || headingLevel(b)) {
        const text = textOf(b)
        if (text) this.lines.push(number ? `${number}. ${text}` : text)
        this.add(b.children ?? [])
      } else if (TRANSPARENT.has(b.type) && !b.unreadable) {
        this.add(b.children ?? [])
      } else if (b.type === 'table') {
        this.tables++
        for (const r of b.children ?? []) {
          const cells = content(r).cells
          const line = Array.isArray(cells) ? cells.map(plain).filter(Boolean).join(', ') : ''
          if (line) this.lines.push(line)
        }
      } else if (!SILENT.has(b.type)) {
        const name = b.unreadable ? '읽을 수 없는 동기화 블록' : (SKIPPED[b.type] ?? '알 수 없는 블록')
        this.skipped.set(name, (this.skipped.get(name) ?? 0) + 1)
      }
    }
  }

  merge(other: Part) {
    this.lines.push(...other.lines)
    this.tables += other.tables
    for (const [name, n] of other.skipped) this.skipped.set(name, (this.skipped.get(name) ?? 0) + n)
  }

  get empty() {
    return !this.lines.length && !this.tables && !this.skipped.size
  }
}

export function convert(title: string, blocks: Block[]): Lecture {
  const warnings: string[] = []
  const parts: { name: string; minutes: number | null; unclear: boolean; part: Part }[] = []
  const flow = flatten(blocks)
  const headings = flow.filter(headingLevel)
  const level = headings.length ? sectionLevel(headings) : 0

  let loose = new Part() // 아직 구간에 속하지 않은 글
  let current = loose
  let run: Block[] = [] // 번호 목록이 이어지도록 붙어 있는 블록은 한꺼번에 넣는다
  const flush = () => {
    current.add(run)
    run = []
  }

  for (const b of flow) {
    const at = headingLevel(b)
    if (at > level) {
      const { minutes } = parseHeading(headingText(b))
      if (minutes !== null) warnings.push(`'${headingText(b)}'의 시간은 큰 제목과 겹칠 수 있어 더하지 않았습니다. 대본에는 넣었습니다.`)
    }
    if (!at || at > level) {
      run.push(b)
      continue
    }
    flush()
    if (at < level) {
      warnings.push(`'${headingText(b)}'은(는) 다른 제목을 묶는 큰 제목이라 구간으로 만들지 않았습니다.`)
      if (current !== loose) loose = new Part()
      current = loose
      continue
    }
    const heading = parseHeading(headingText(b))
    if (!loose.empty) warnings.push(`구간 제목 앞에 있던 글은 '${heading.name}' 대본 앞에 붙였습니다.`)
    parts.push({ ...heading, part: loose })
    current = loose
    loose = new Part()
  }
  flush()

  const last = parts.at(-1)
  if (!last && !loose.empty) {
    warnings.push('제목이 없어 페이지 전체를 구간 하나로 만들었습니다.')
    parts.push({ name: title, minutes: null, unclear: false, part: loose })
  } else if (last && !loose.empty) {
    warnings.push(`마지막 큰 제목 아래의 글은 '${last.name}' 대본 끝에 붙였습니다.`)
    last.part.merge(loose)
  }
  if (!parts.length) warnings.push('이 페이지에는 가져올 내용이 없습니다.')

  for (const { name, minutes, unclear, part } of parts) {
    if (unclear) warnings.push(`'${name}': 시간을 정확히 읽지 못했습니다. '도입 (10분)'처럼 제목 끝에 하나만 적어 주세요.`)
    else if (minutes === null) warnings.push(`'${name}': 제목에 시간이 없습니다.`)
    if (!part.lines.length) warnings.push(`'${name}': 대본이 비어 있습니다.`)
    if (part.tables) warnings.push(`'${name}': 표 ${part.tables}개는 한 행을 한 줄로 바꿔 넣었습니다.`)
    const skipped = [...part.skipped].map(([kind, n]) => `${kind} ${n}개`).join(', ')
    if (skipped) warnings.push(`'${name}': ${skipped}는 대본에 넣지 않았습니다.`)
  }

  return { title, sections: parts.map(({ name, minutes, part }) => ({ name, minutes, script: part.lines.join('\n') })), warnings }
}
