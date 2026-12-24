// 저장하는 목록과 챙긴 표시
import { type Item, parseItems } from './items.ts'

export type Entry = Item & { done: boolean }
export type List = { id: number; name: string; text: string; items: Entry[] }
export type AppState = { lists: List[]; current: number | null }
export const EMPTY: AppState = { lists: [], current: null }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.lists)) throw new Error('저장된 내용을 읽을 수 없음')
  return { lists: v.lists, current: v.lists.some((l) => l.id === v.current) ? v.current : v.lists.at(-1)?.id ?? null }
}

export const currentList = (s: AppState) => s.lists.find((l) => l.id === s.current) ?? null
const change = (s: AppState, id: number, f: (l: List) => List): AppState => ({ ...s, lists: s.lists.map((l) => (l.id === id ? f(l) : l)) })

/** 글을 고쳐도 그대로 남은 것은 챙긴 표시를 지킨다. 같은 것이 여럿이면 앞에서부터 맞춘다 */
function withDone(text: string, old: Entry[]): Entry[] {
  const left = [...old]
  return parseItems(text).items.map((item) => {
    const i = left.findIndex((o) => o.text === item.text && o.group === item.group)
    return { ...item, done: i >= 0 && left.splice(i, 1)[0].done }
  })
}

/** id가 null이면 새로 넣고, 저장한 목록을 안경에 띄운다 */
export function saveList(s: AppState, id: number | null, name: string, text: string): AppState {
  if (id !== null) return { ...change(s, id, (l) => ({ ...l, name, text, items: withDone(text, l.items) })), current: id }
  const next = s.lists.reduce((max, l) => Math.max(max, l.id), 0) + 1
  return { lists: [...s.lists, { id: next, name, text, items: withDone(text, []) }], current: next }
}
export function addItems(s: AppState, id: number, more: string): AppState {
  return change(s, id, (l) => {
    const join = (gap: string) => l.text.trimEnd() + gap + more.trim()
    const count = l.items.length + parseItems(`앞\n\n${more}`).items.length - 1
    // 바로 붙이면 앞의 것이 묶음 이름으로 읽힐 수 있다. 그때는 한 줄 띄운다.
    const text = parseItems(join('\n')).items.length === count ? join('\n') : join('\n\n')
    return { ...l, text, items: withDone(text, l.items) }
  })
}
export const setDone = (s: AppState, id: number, i: number, done: boolean) =>
  change(s, id, (l) => ({ ...l, items: l.items.map((e, n) => (n === i ? { ...e, done } : e)) }))
export const restart = (s: AppState, id: number) => change(s, id, (l) => ({ ...l, items: l.items.map((e) => ({ ...e, done: false })) }))
export const chooseList = (s: AppState, id: number): AppState => ({ ...s, current: id })
export function deleteList(s: AppState, id: number): AppState {
  const lists = s.lists.filter((l) => l.id !== id)
  return { lists, current: s.current === id ? lists.at(-1)?.id ?? null : s.current }
}
