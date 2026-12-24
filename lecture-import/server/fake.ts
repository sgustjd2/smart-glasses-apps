// 가상 노션. 실제 노션과 같은 모양으로 답한다. 강의안은 모두 지어낸 것이다.
type Node = { type: string; text?: string; children?: Node[]; extra?: object }

const rich = (s: string) => [{ type: 'text', plain_text: s }]
const n = (type: string, text?: string, children?: Node[], extra?: object): Node => ({ type, text, children, extra })
const row = (...cells: string[]): Node => ({ type: 'table_row', extra: { cells: cells.map(rich) } })

export const FAKE_LECTURES: { title: string; editedAt: string; blocks: Node[] }[] = [
  {
    title: '처음 만나는 커피 내리기',
    editedAt: '2026-12-22T05:10:00.000Z',
    blocks: [
      n('paragraph', '오늘은 집에 있는 도구만으로 커피를 내려 보겠습니다.'),
      n('heading_2', '도입 (10분)'),
      n('paragraph', '안녕하세요. 커피를 좋아하지만 집에서는 어렵다고 느끼신 분, 손 들어 볼까요?'),
      n('paragraph', '끝날 때쯤이면 한 잔을 직접 내릴 수 있습니다.'),
      n('image'),
      n('heading_2', '맛을 바꾸는 세 가지 (25분)'),
      n('numbered_list_item', '굵기입니다. 가늘게 갈수록 쓴맛이 늘어납니다.'),
      n('numbered_list_item', '물 온도입니다. 끓인 뒤 잠깐 식혀 쓰세요.'),
      n('numbered_list_item', '시간입니다. 너무 오래 우리지 마세요.'),
      n('toggle', '자주 받는 질문', [n('paragraph', '종이 필터는 미리 적시는 편이 좋습니다.')]),
      n('table', undefined, [row('굵기', '맛'), row('가늘게', '진하고 쓰다'), row('굵게', '연하고 시다')]),
      n('heading_2', '실습 1시간'),
      n('paragraph', '두 명씩 짝을 지어 주세요. 한 분이 물을 붓고 한 분은 시간을 잽니다.'),
      n('heading_3', '정리하기'),
      n('paragraph', '도구는 물로만 헹궈 주세요.'),
      n('heading_2', '질문과 마무리'),
      n('paragraph', '오늘 가장 기억에 남는 것 하나만 옆 사람에게 말해 주세요.'),
    ],
  },
  {
    title: '발표 자료 만들기 기초',
    editedAt: '2026-12-15T01:00:00.000Z',
    blocks: [
      n('heading_1', '시작하며 (5분)'),
      n('paragraph', '좋은 자료는 한 장에 한 가지만 말합니다.'),
      n('heading_1', '구성 (20분)'),
      n('paragraph', '먼저 결론을 한 문장으로 적어 봅시다.'),
      n('heading_1', '마무리 (5분)'),
      n('paragraph', '다음 시간까지 세 장짜리 자료를 만들어 오세요.'),
    ],
  },
  { title: '', editedAt: '2026-12-01T01:00:00.000Z', blocks: [] },
]

const hex = (i: number) => i.toString(16).padStart(32, '0')

export function createFakeFetch(): typeof fetch {
  const childrenOf = new Map<string, object[]>()
  let nextId = 0x1000
  const add = (parent: string, nodes: Node[]) => {
    childrenOf.set(parent, nodes.map((node) => {
      const id = hex(nextId++)
      if (node.children) add(id, node.children)
      return { object: 'block', id, type: node.type, has_children: !!node.children, [node.type]: { ...(node.text && { rich_text: rich(node.text) }), ...node.extra } }
    }))
  }
  const pages = FAKE_LECTURES.map(({ title, editedAt, blocks }, i) => {
    add(hex(i + 1), blocks)
    return { object: 'page', id: hex(i + 1), in_trash: false, last_edited_time: editedAt, properties: { title: { type: 'title', title: title ? rich(title) : [] } } }
  })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const list = (results: unknown[]) => json({ object: 'list', results, has_more: false, next_cursor: null })

  return async (input) => {
    const { pathname } = new URL(String(input))
    if (pathname === '/v1/search') return list(pages)
    const [, kind, id] = pathname.match(/^\/v1\/(pages|blocks)\/([0-9a-f]{32})/) ?? []
    const found = kind === 'pages' ? pages.find((p) => p.id === id) : childrenOf.get(id)
    if (!found) return json({ object: 'error', status: 404, code: 'object_not_found' }, 404)
    return Array.isArray(found) ? list(found) : json(found)
  }
}
