// 누르면 듣고, 다시 누르면 글로 바꾼다. 받은 글은 쪽으로 나눠 새것부터 보여 준다. 소리도 글도 저장하지 않는다.
import { getTextWidth } from '@evenrealities/pretext'
import type { GlassesView } from '../../subway-arrival/src/view.ts'

export const LISTEN_MS = 30_000
/** 조작이 없으면 글을 치워 앞을 가리지 않는다 */
export const HIDE_MS = 90_000
export const KEEP = 10
export const PAGE_LINES = 6
const LINE_PX = 540

export type Caption = { at: number; text: string }
export type Phase = { name: 'idle' } | { name: 'listen'; since: number } | { name: 'hear' } | { name: 'note'; text: string }

/** 낱말 단위로 줄을 바꾸고, 한 낱말이 한 줄보다 길면 글자 단위로 자른다 */
export function linesOf(text: string): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (getTextWidth(next) <= LINE_PX) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    for (const ch of word) {
      if (getTextWidth(line + ch) > LINE_PX) { lines.push(line); line = '' }
      line += ch
    }
  }
  if (line) lines.push(line)
  return lines
}

export type Page = { caption: number; page: number; of: number; lines: string[] }
/** 새 글의 첫 쪽부터 옛 글의 끝 쪽까지 */
export function pagesOf(captions: Caption[]): Page[] {
  return captions.flatMap((c, caption) => {
    const lines = linesOf(c.text)
    const of = Math.max(1, Math.ceil(lines.length / PAGE_LINES))
    return Array.from({ length: of }, (_, i) => ({ caption, page: i + 1, of, lines: lines.slice(i * PAGE_LINES, (i + 1) * PAGE_LINES) }))
  })
}

export type Deps = {
  mic: (on: boolean) => void
  warm: () => void
  hear: (pcm: Uint8Array<ArrayBuffer>) => Promise<string>
  changed: () => void
  now: () => number
}

export function createListener(deps: Deps) {
  let phase: Phase = { name: 'idle' }
  let captions: Caption[] = []
  let at = 0
  let chunks: Uint8Array[] = []
  /** 취소한 뒤에 늦게 온 답을 버린다 */
  let turn = 0

  const set = (next: Phase) => { phase = next; deps.changed() }

  async function finish() {
    deps.mic(false)
    const size = chunks.reduce((n, c) => n + c.length, 0)
    if (!size) return set({ name: 'note', text: '소리가 들어오지 않았습니다' })
    const pcm = new Uint8Array(size)
    let offset = 0
    for (const c of chunks) { pcm.set(c, offset); offset += c.length }
    chunks = []
    const mine = turn
    set({ name: 'hear' })
    try {
      const text = (await deps.hear(pcm)).trim()
      if (mine !== turn) return
      if (!text) return set({ name: 'note', text: '말을 알아듣지 못했습니다' })
      captions = [{ at: deps.now(), text }, ...captions].slice(0, KEEP)
      at = 0
      set({ name: 'idle' })
    } catch (e) {
      if (mine === turn) set({ name: 'note', text: (e as Error).message })
    }
  }

  function cancel() {
    if (phase.name === 'listen') deps.mic(false)
    turn++
    chunks = []
    set({ name: 'idle' })
  }

  function expire() { if (phase.name === 'listen' && deps.now() - phase.since >= LISTEN_MS) void finish() }

  return {
    get phase() { return phase },
    get captions() { return captions },
    get at() { return at },
    cancel,
    tap() {
      if (phase.name === 'listen') return void finish()
      // 바꾸는 중에 누른 것은 두지 않는다. 그만두려면 민다.
      if (phase.name === 'hear') return
      turn++
      chunks = []
      deps.warm()
      deps.mic(true)
      set({ name: 'listen', since: deps.now() })
    },
    /** hidden은 오래 두어 글을 치운 때다. 첫 밀기는 치운 글을 다시 보이기만 한다 */
    swipe(by: 1 | -1, hidden = false) {
      if (phase.name === 'listen' || phase.name === 'hear' || phase.name === 'note') return cancel()
      if (hidden) return deps.changed()
      at = Math.max(0, Math.min(pagesOf(captions).length - 1, at + by))
      deps.changed()
    },
    clear() { captions = []; at = 0; cancel() },
    audio(pcm: Uint8Array) {
      if (phase.name !== 'listen') return
      chunks.push(pcm.slice())
      // 타이머가 늦어져도 서버가 받는 길이를 넘기지 않는다.
      expire()
    },
    tick: expire,
    /** 다른 화면에 갔다 오면 마이크가 끊겨 있을 수 있다 */
    resume() { if (phase.name === 'listen') deps.mic(true) },
  }
}

const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

function screen(title: string, body: string, bright = false): GlassesView {
  return {
    status: title, body, hint: ' ', hintBright: false,
    layout: {
      key: body ? 'text' : 'blank',
      boxes: [
        { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
        // 상자는 글의 줄 수만큼만 두어 앞을 덜 가린다.
        ...(body ? [{ x: 8, y: 98, w: 560, h: body.split('\n').length * 27 + 14, text: body, border: 1 }] : []),
      ],
    },
  }
}

export function glassesView(phase: Phase, captions: Caption[], at: number, now: number, touchedAt: number): GlassesView {
  if (phase.name === 'listen') return screen(`● 듣는 중 ${Math.max(0, Math.ceil((LISTEN_MS - (now - phase.since)) / 1000))}초 · 누르면 글로`, '', true)
  if (phase.name === 'hear') return screen('글로 바꾸는 중 · 밀면 취소', '', true)
  if (phase.name === 'note') return screen('누르면 다시 듣기', phase.text)
  const pages = pagesOf(captions)
  if (!pages.length) return screen('질문 자막', '누르면 듣기 시작합니다\n말이 끝나면 다시 누르세요')
  if (now - touchedAt >= HIDE_MS) return screen('누르면 듣기 · 밀면 다시 보기', '')
  const p = pages[Math.min(at, pages.length - 1)]
  const count = [captions.length > 1 ? `${p.caption + 1}/${captions.length}` : '', `${clock(captions[p.caption].at)} 들은 말`, p.of > 1 ? `${p.page}/${p.of}쪽` : ''].filter(Boolean)
  return screen(count.join(' · '), p.lines.join('\n'))
}
