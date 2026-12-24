// 저장하는 목록과 챙긴 표시
import { type Item, parseItems } from './items.ts'
import { nameOf, priceOf, withPrice } from './price.ts'

export type Entry = Item & { done: boolean }
/** budget은 0.2.0에서 생겼다. 그 전에 저장한 목록에는 없다 */
export type List = { id: number; name: string; text: string; items: Entry[]; budget?: number | null }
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

/** 글을 고쳐도 그대로 남은 것은 챙긴 표시를 지킨다. 같은 것이 여럿이면 앞에서부터 맞추고, 가격만 고친 것도 같은 것으로 본다 */
function withDone(text: string, old: Entry[]): Entry[] {
  const left = [...old]
  const { items } = parseItems(text)
  const done = new Map<Item, boolean>()
  for (const same of [(a: Item, b: Item) => a.text === b.text, (a: Item, b: Item) => nameOf(a.text) === nameOf(b.text)]) {
    for (const item of items) {
      const i = done.has(item) ? -1 : left.findIndex((o) => o.group === item.group && same(o, item))
      if (i >= 0) done.set(item, left.splice(i, 1)[0].done)
    }
  }
  return items.map((item) => ({ ...item, done: done.get(item) ?? false }))
}

/** id가 null이면 새로 넣고, 저장한 목록을 안경에 띄운다 */
export function saveList(s: AppState, id: number | null, name: string, text: string, budget: number | null = null): AppState {
  if (id !== null) return { ...change(s, id, (l) => ({ ...l, name, text, budget, items: withDone(text, l.items) })), current: id }
  const next = s.lists.reduce((max, l) => Math.max(max, l.id), 0) + 1
  return { lists: [...s.lists, { id: next, name, text, budget, items: withDone(text, []) }], current: next }
}
/** 한 개의 가격을 바꾼다. 적은 글에서도 그 자리만 고친다. 자리를 찾지 못하거나 바꿔도 그 가격으로 읽히지 않으면 null */
export function setPrice(s: AppState, id: number, i: number, unit: number | null): AppState | null {
  const list = s.lists.find((l) => l.id === id)
  const old = list?.items[i]
  if (!list || !old) return null
  const text = withPrice(old.text, unit)
  if ((priceOf(text)?.unit ?? null) !== unit) return null
  const items = list.items.map((e, n) => (n === i ? { ...e, text } : e))
  const spots = new RegExp(old.text.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g')
  for (const m of list.text.matchAll(spots)) {
    const next = list.text.slice(0, m.index) + text + list.text.slice(m.index + m[0].length)
    // 같은 글이 여러 곳에 있을 수 있다. 다시 읽어서 바꾸려던 것만 바뀌는 자리를 고른다.
    const read = parseItems(next).items
    if (read.length === items.length && read.every((r, n) => r.text === items[n].text && r.group === items[n].group)) return change(s, id, (l) => ({ ...l, text: next, items }))
  }
  return null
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
