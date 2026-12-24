// 인식 모델이 낸 확률에서 "상품 + 가격 (+ 개수)" 모양이 되는 말만 고른다.
// 아무 말이나 고르게 하면 가격을 거의 못 맞혀서(lab/RESULTS.md) 가능한 모양을 미리 좁힌다.
import { COUNT_WORDS, type Entry, NAME_MAX, NO_PRICE, type Price, priceValue, readPrice } from '../price.ts'

const BEAM = 24
const PRUNE = 14
const FREE_START = 6 // 목록에 없는 이름으로 들어갈 때의 벌점
const FREE_PIECE = 0.5
const FREE_MAX = 8
const CHOICES = 3

type Node = { id: number; next: Map<string, Node>; word: boolean }
/** len: 상품 이름의 글자 수, free: 목록에 없는 이름, count: 개수를 세는 말의 위치 */
type State =
  | { at: 'name'; node: Node; len: number }
  | { at: 'free'; len: number }
  | { at: 'unit'; node: Node; len: number; free: boolean }
  | { at: 'price'; price: Price; len: number; free: boolean }
  | { at: 'count'; node: Node; price: Price; len: number; free: boolean }
type Move = { token: number; state: State; key: string }
type Hyp = { key: string; pieces: number[]; context: [number, number]; state: State; score: number }

/** 확률을 계산하는 쪽. contexts마다 글자 조각 전체의 점수(로짓)를 이어 붙여 돌려준다 */
export type Score = (frame: number, contexts: [number, number][]) => Promise<Float32Array>

let ids = 0
const node = (): Node => ({ id: ids++, next: new Map(), word: false })
function trie(words: Iterable<string>) {
  const root = node()
  for (const w of words) {
    let n = root
    for (const c of w) {
      if (!n.next.has(c)) n.next.set(c, node())
      n = n.next.get(c)!
    }
    if (n !== root) n.word = true
  }
  return root
}
const COUNT_ROOT = trie(COUNT_WORDS.keys())

function step(s: State, c: string): State[] {
  const out: State[] = []
  const startPrice = (len: number, free: boolean) => {
    const price = readPrice(NO_PRICE, c)
    if (price) out.push({ at: 'price', price, len, free })
  }
  const enter = (n: Node, make: (next: Node) => State) => {
    const next = n.next.get(c)
    if (next) out.push(make(next))
  }
  if (s.at === 'name') {
    enter(s.node, (n) => ({ at: 'name', node: n, len: s.len + 1 }))
    if (s.node.word) {
      enter(COUNT_ROOT, (n) => ({ at: 'unit', node: n, len: s.len, free: false }))
      startPrice(s.len, false)
    }
  } else if (s.at === 'free') {
    if (s.len < FREE_MAX && !/[0-9만천백십원]/.test(c)) out.push({ at: 'free', len: s.len + 1 })
    if (s.len > 1) {
      enter(COUNT_ROOT, (n) => ({ at: 'unit', node: n, len: s.len, free: true }))
      startPrice(s.len, true)
    }
  } else if (s.at === 'unit') {
    enter(s.node, (n) => ({ ...s, node: n }))
    if (s.node.word) startPrice(s.len, s.free)
  } else if (s.at === 'price') {
    const price = readPrice(s.price, c)
    if (price) out.push({ ...s, price })
    if (s.price.end) enter(COUNT_ROOT, (n) => ({ ...s, at: 'count', node: n }))
  } else enter(s.node, (n) => ({ ...s, node: n }))
  return out
}

const keyOf = (s: State): string => {
  const price = 'price' in s ? `${s.price.sum}/${s.price.max}/${s.price.digits}/${s.price.spoken}/${s.price.end}` : ''
  return `${s.at}${'node' in s ? s.node.id : ''}:${s.len}${'free' in s && s.free ? 'f' : ''}:${price}`
}
const add = (a: number, b: number) => Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)))

/** 흔하지 않은 가격은 조금 덜 믿는다 */
function oddity(price: number): number {
  const tail = price % 100
  return (tail === 0 ? 0 : [50, 80, 90].includes(tail) ? 0.7 : 4) + (price < 300 ? 5 : price < 900 ? 3 : 0) + (price > 100_000 ? 3 : 0)
}

export function createDecoder(tokens: string[], names: Iterable<string>) {
  const text = tokens.map((t) => (/^</.test(t ?? '<') ? '' : t.replace(/[▁\s,.?!]/g, '')))
  const usable = text.flatMap((t, i) => (i > 2 && /^[가-힣0-9]*$/.test(t) && !/^</.test(tokens[i] ?? '<') ? [i] : []))
  const root: State = { at: 'name', node: trie([...names].map((n) => n.replace(/\s/g, '')).filter((n) => /^[가-힣0-9]+$/.test(n) && n.length <= NAME_MAX)), len: 0 }
  const memo = new Map<string, Move[]>()

  function moves(s: State, key: string): Move[] {
    let list = memo.get(key)
    if (list) return list
    list = []
    for (const token of usable) {
      let states: State[] = [s]
      for (const c of text[token]) states = states.flatMap((x) => step(x, c))
      for (const state of states) list.push({ token, state, key: keyOf(state) })
    }
    memo.set(key, list)
    return list
  }

  /** 가능성이 큰 순서로, 금액이 서로 다른 후보를 돌려준다 */
  return async (frames: number, score: Score): Promise<Entry[]> => {
    if (memo.size > 3000) memo.clear()
    const free: State = { at: 'free', len: 0 }
    let hyps: Hyp[] = [root, free].map((state) => ({ key: '|' + keyOf(state), pieces: [], context: [-1, 0], state, score: 0 }))
    for (let f = 0; f < frames; f++) {
      const contexts = new Map<string, number>()
      const unique: [number, number][] = []
      for (const h of hyps) {
        const k = h.context.join()
        if (!contexts.has(k)) { contexts.set(k, unique.length); unique.push(h.context) }
      }
      const logits = await score(f, unique)
      const size = logits.length / unique.length
      const norms = unique.map((_, i) => {
        let max = -Infinity
        for (let v = i * size; v < (i + 1) * size; v++) if (logits[v] > max) max = logits[v]
        let sum = 0
        for (let v = i * size; v < (i + 1) * size; v++) sum += Math.exp(logits[v] - max)
        return max + Math.log(sum)
      })
      const next = new Map<string, Hyp>()
      const put = (key: string, points: number, make: () => Hyp) => {
        const old = next.get(key)
        if (old) old.score = add(old.score, points)
        else next.set(key, make())
      }
      let best = -Infinity
      for (const h of hyps) {
        const i = contexts.get(h.context.join())!
        const blank = h.score + logits[i * size] - norms[i]
        best = Math.max(best, blank)
        put(h.key, blank, () => ({ ...h, score: blank }))
      }
      for (const h of hyps) {
        const i = contexts.get(h.context.join())!
        for (const m of moves(h.state, h.key.slice(h.key.indexOf('|') + 1))) {
          let points = h.score + logits[i * size + m.token] - norms[i]
          if (points < best - PRUNE) continue
          if (h.state.at === 'free') points -= (h.pieces.length ? 0 : FREE_START) + (m.state.at === 'free' ? FREE_PIECE : 0)
          if (points < best - PRUNE) continue
          best = Math.max(best, points)
          const pieces = [...h.pieces, m.token]
          put(`${pieces.join()}|${m.key}`, points, () => ({ key: `${pieces.join()}|${m.key}`, pieces, context: [h.context[1], m.token], state: m.state, score: points }))
        }
      }
      hyps = [...next.values()].sort((a, b) => b.score - a.score).slice(0, BEAM)
    }

    // 금액이 같으면 하나로 합치고, 이름은 가장 그럴듯한 것을 쓴다.
    const found = new Map<number, Entry & { score: number; top: number }>()
    for (const { state: s, pieces, score: points } of hyps) {
      if (s.at !== 'price' && !(s.at === 'count' && s.node.word)) continue
      const price = priceValue(s.price)
      if (!price) continue
      const spoken = pieces.map((t) => text[t]).join('')
      const count = s.at === 'count' ? [...COUNT_WORDS].find(([w]) => spoken.endsWith('원' + w))?.[1] ?? 1 : 1
      const p = points - oddity(price)
      const old = found.get(price * count)
      if (old) {
        if (p > old.top) Object.assign(old, { name: spoken.slice(0, s.len), price, count, top: p })
        old.score = add(old.score, p)
      } else found.set(price * count, { name: spoken.slice(0, s.len), price, count, score: p, top: p })
    }
    return [...found.values()].sort((a, b) => b.score - a.score).slice(0, CHOICES).map(({ name, price, count }) => ({ name, price, count }))
  }
}
