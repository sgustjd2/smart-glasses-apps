// 노션 응답 모양의 블록을 짧게 만든다. 내용은 모두 지어낸 것이다.
import type { Block } from '../src/convert.ts'

export const text = (s: string) => (s ? [{ type: 'text', plain_text: s }] : [])

export const block = (type: string, s = '', children?: Block[], extra: object = {}): Block => ({
  type,
  has_children: !!children,
  [type]: { rich_text: text(s), ...extra },
  ...(children && { children }),
})
export const p = (s: string, children?: Block[]) => block('paragraph', s, children)
export const h = (level: number, s: string, children?: Block[]) =>
  block(`heading_${level}`, s, children, { is_toggleable: !!children })
export const row = (...cells: string[]): Block => ({ type: 'table_row', table_row: { cells: cells.map(text) } })
