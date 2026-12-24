// 담은 물건과 합계. 폰에 저장하는 값은 모두 여기 있다.
import { type Entry, NAME_MAX } from './price.ts'

export type Item = Entry & { id: number }
export type Cart = { items: Item[]; names: string[]; phoneMic: boolean }
export const EMPTY: Cart = { items: [], names: [], phoneMic: false }
export const PRICE_MAX = 9_999_990
export const COUNT_MAX = 99
const NAMES_MAX = 200

export const total = (c: Cart) => c.items.reduce((sum, i) => sum + i.price * i.count, 0)

const okNumber = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max
export const validEntry = (e: Entry) => okNumber(e.price, PRICE_MAX) && okNumber(e.count, COUNT_MAX)

export function parseCart(raw: string): Cart {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as Cart
  if (!Array.isArray(v?.items) || !Array.isArray(v.names)) throw new Error('저장된 내용을 읽을 수 없음')
  return { items: v.items, names: v.names, phoneMic: v.phoneMic === true }
}

const clean = (e: Entry): Entry => ({ name: e.name.trim().slice(0, NAME_MAX) || '상품', price: e.price, count: e.count })

export function addItem(c: Cart, e: Entry): Cart {
  const id = c.items.reduce((max, i) => Math.max(max, i.id), 0) + 1
  return { ...c, items: [...c.items, { id, ...clean(e) }] }
}
export const editItem = (c: Cart, id: number, e: Entry): Cart => ({ ...c, items: c.items.map((i) => (i.id === id ? { id, ...clean(e) } : i)) })
export const removeItem = (c: Cart, id: number): Cart => ({ ...c, items: c.items.filter((i) => i.id !== id) })
export const clearItems = (c: Cart): Cart => ({ ...c, items: [] })

/** 폰에서 직접 적은 이름을 기억해 다음 음성 인식에 쓴다 */
export function learnName(c: Cart, raw: string): Cart {
  const name = raw.trim()
  if (!name || name === '상품') return c
  return { ...c, names: [name, ...c.names.filter((n) => n !== name)].slice(0, NAMES_MAX) }
}
