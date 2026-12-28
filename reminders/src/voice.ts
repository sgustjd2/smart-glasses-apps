// 말로 적기. 누르면 듣고, 다시 누르면 받아 적고, 글을 확인한 뒤 눌러야 저장한다.
/** 목록 맨 끝의 '+ 말로 적기' 줄 */
export const ADD_ID = '+add'
export const LISTEN_MS = 15_000
/** 확인 화면이 뜬 직후의 누르기는 듣기를 끝내려던 것일 수 있다 */
export const CONFIRM_GUARD_MS = 600
export const TITLE_MAX = 200

/** Whisper가 붙이는 끝 마침표를 떼고, 명령 옵션처럼 보이는 앞의 -를 뗀다 */
export const cleanTitle = (raw: string) => raw.replace(/\s+/g, ' ').trim().replace(/^[-\s]+/, '').replace(/[.。\s]+$/, '').slice(0, TITLE_MAX)

export type Voice =
  | { phase: 'listen'; since: number }
  | { phase: 'hear' }
  | { phase: 'confirm'; text: string; at: number }
  | { phase: 'save'; text: string }
  | { phase: 'note'; text: string }
  | null

export type Deps = {
  mic: (on: boolean) => void
  warm: () => void
  hear: (pcm: Uint8Array<ArrayBuffer>) => Promise<string>
  add: (title: string) => Promise<string>
  added: (id: string, title: string) => void
  /** 저장했는지 모를 때 목록을 다시 받는다 */
  unsure: () => void
  changed: () => void
  /** 확인 화면에 다 보이는 길이인가 */
  fits: (text: string) => boolean
  now: () => number
}

export function createVoice(deps: Deps) {
  let voice: Voice = null
  let chunks: Uint8Array[] = []
  /** 취소한 뒤에 늦게 온 답을 버린다 */
  let turn = 0

  const set = (next: Voice) => { voice = next; deps.changed() }
  const note = (text: string) => set({ phase: 'note', text })

  function start() {
    turn++
    chunks = []
    deps.warm()
    deps.mic(true)
    set({ phase: 'listen', since: deps.now() })
  }

  async function finish() {
    deps.mic(false)
    const size = chunks.reduce((n, c) => n + c.length, 0)
    if (!size) return note('소리가 들어오지 않았습니다')
    const pcm = new Uint8Array(size)
    let at = 0
    for (const c of chunks) { pcm.set(c, at); at += c.length }
    chunks = []
    const mine = turn
    set({ phase: 'hear' })
    try {
      const text = await deps.hear(pcm)
      if (mine !== turn) return
      if (!text) return note('말을 알아듣지 못했습니다')
      if (!deps.fits(text)) return note('너무 깁니다. 짧게 다시 말해 주세요')
      set({ phase: 'confirm', text, at: deps.now() })
    } catch (e) {
      if (mine === turn) note((e as Error).message)
    }
  }

  async function save(text: string) {
    const mine = turn
    set({ phase: 'save', text })
    try {
      const id = await deps.add(text)
      deps.added(id, text)
      if (mine === turn) set(null)
    } catch (e) {
      // 이미 적혔을 수 있으니 다시 보내지 않는다.
      deps.unsure()
      if (mine === turn) note((e as Error).message)
    }
  }

  function cancel() {
    if (voice?.phase === 'listen') deps.mic(false)
    turn++
    chunks = []
    if (voice) set(null)
  }

  return {
    get state() { return voice },
    start,
    cancel,
    tap() {
      if (voice?.phase === 'listen') void finish()
      else if (voice?.phase === 'confirm') { if (deps.now() - voice.at >= CONFIRM_GUARD_MS) void save(voice.text) }
      else if (voice?.phase === 'note') set(null)
    },
    /** 밀면 그만둔다. 저장을 보낸 뒤에는 되돌릴 수 없어 둔다 */
    swipe() { if (voice?.phase !== 'save') cancel() },
    audio(pcm: Uint8Array) { if (voice?.phase === 'listen') chunks.push(pcm.slice()) },
    tick() { if (voice?.phase === 'listen' && deps.now() - voice.since >= LISTEN_MS) void finish() },
    /** 다른 화면에 갔다 오면 마이크가 끊겨 있을 수 있다 */
    resume() { if (voice?.phase === 'listen') deps.mic(true) },
  }
}
