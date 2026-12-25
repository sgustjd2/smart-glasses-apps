import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { type Action, actionOf, createInputFilter } from './input.ts'
import { addNote, type AppState, goTo, type Meeting, parseState, startRun } from './meeting.ts'
import { createPhone } from './phone.ts'
import { BYTES_PER_SEC, createRecorder, type Recorder } from './recorder.ts'
import { homeView, pagesOf, runView } from './view.ts'

const STORAGE_KEY = 'meetingNotes.v1'
const DOUBLE_TAP_MS = 500
const POLL_MS = 5000
/** 소리가 이만큼 끊기면 마이크를 다시 켠다. 안 되면 간격을 늘린다 */
const MIC_RETRY_MS = 5000
const MIC_RETRY_MAX = 60_000
/** 이만큼 끊긴 회의는 끝난 것으로 본다. 나중에 앱을 열었을 때 몰래 녹음하지 않게 한다 */
const LEFT_MS = 10 * 60_000
/** 녹음 없이 진행하던 회의를 이만큼 지나 다시 열면 지운다 */
const FORGET_MS = 3 * 3600_000

async function call(path: string, init: RequestInit = {}, wait = 10_000): Promise<Response> {
  return fetch(`/api/meetings${path}`, { ...init, signal: AbortSignal.timeout(wait) })
}

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 진행 중인 회의를 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let meetings: Meeting[] = []
  let server = false
  let polledAt = -Infinity
  let page = 0
  let recorder: Recorder | null = null
  let micWanted = false
  let micAt = -Infinity
  let micWait = MIC_RETRY_MS
  let micBusy: Promise<unknown> = Promise.resolve()
  let finishing = false
  /** 두 번 누르기의 앞부분일 수 있어 잠시 뒤에 처리한다 */
  let tapAt: number | null = null
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const lastMeeting = () => meetings.find((m) => m.stage !== 'recording')
  function render() {
    const now = Date.now()
    const { run } = state
    const v = run ? runView(run, !!recorder?.working(now), now) : homeView(server, lastMeeting(), page)
    glasses?.show(v)
    phone.render(state, meetings, server, v)
  }
  function commit(next: AppState) {
    if (next === state) return
    state = next
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
  }

  function mic(on: boolean) {
    micWanted = on
    micAt = Date.now()
    micBusy = micBusy.then(() => bridge.audioControl(on, AudioInputSource.Glasses)).catch(() => console.error('마이크를 바꾸지 못함'))
  }
  /** 연결이 끊겼다 돌아오면 마이크가 꺼져 있을 수 있다 */
  function keepMic(now: number) {
    if (!recorder || !state.run || state.run.ended) return
    const quiet = recorder.quietFor(now)
    if (quiet >= LEFT_MS) return end()
    if (quiet < MIC_RETRY_MS) { micWait = MIC_RETRY_MS; return }
    if (now - micAt < micWait) return
    micWait = Math.min(MIC_RETRY_MAX, micWait * 2)
    mic(false)
    mic(true)
  }
  /** base 서버에 이미 있는 크기. 앱을 다시 열었을 때 이어서 녹음한다 */
  function record(id: string, base: number) {
    recorder = createRecorder(async (offset, bytes) => {
      try {
        const res = await call(`/${id}/audio?offset=${offset}`, { method: 'POST', body: bytes as Uint8Array<ArrayBuffer> }, 20_000)
        if (!res.ok && res.status !== 409) return null
        if (state.run && !state.run.recorded) commit({ ...state, run: { ...state.run, recorded: true } })
        return (await res.json()).size
      } catch { return null }
    }, (sec, lost) => { if (state.run) commit({ ...state, run: addNote(state.run, { sec, kind: 'gap', text: `${lost}초` }) }) }, base)
    mic(true)
  }
  function begin() {
    page = 0
    const run = startRun(state.agenda, Date.now())
    commit({ ...state, run })
    if (server) record(run.id, 0)
  }
  function end() {
    mic(false)
    const { run } = state
    // 녹음이 하나도 없으면 정리할 것도 없다.
    const empty = !run?.recorded && (!recorder || recorder.isEmpty())
    if (empty) recorder = null
    commit({ ...state, run: run && !empty ? { ...run, ended: true } : null })
  }
  /** 남은 녹음을 모두 보낸 뒤 서버에 정리를 맡긴다. 안 되면 다음 차례에 다시 한다 */
  async function finish() {
    const { run } = state
    if (!run?.ended || finishing || (recorder && !recorder.isEmpty())) return
    finishing = true
    try {
      const res = await call(`/${run.id}/finish`, { method: 'POST', body: JSON.stringify(run.notes) })
      // 404는 녹음이 하나도 없는 회의다.
      if (res.ok || res.status === 404) { recorder = null; commit({ ...state, run: null }); polledAt = -Infinity }
    } catch { /* 서버가 켜지면 다시 */ }
    finishing = false
  }

  async function poll() {
    polledAt = Date.now()
    try {
      const res = await call('')
      const list = (await res.json()).meetings
      if (!Array.isArray(list)) throw new Error('다른 서버')
      meetings = list
      server = true
      const { run } = state
      // 진행 중에 앱이 다시 열렸거나 서버가 늦게 켜졌으면 이어서 녹음한다.
      if (run && !run.ended && !recorder) {
        const kept = meetings.find((m) => m.id === run.id)
        const base = kept?.size ?? 0
        if (kept ? polledAt - kept.heardAt >= LEFT_MS : polledAt - run.startedAt >= FORGET_MS) end()
        else {
          commit({ ...state, run: addNote(run, { sec: base / BYTES_PER_SEC, kind: 'gap', text: '' }) })
          record(run.id, base)
        }
      }
    } catch { server = false }
    render()
  }

  function act(action: Action) {
    const now = Date.now()
    const { run } = state
    const sec = recorder?.seconds() ?? (run ? (now - run.startedAt) / 1000 : 0)
    if (!run) {
      const pages = pagesOf(lastMeeting()).length + 1
      if (action === 'next') page = (page + 1) % pages
      if (action === 'prev') page = (page + pages - 1) % pages
      if (action === 'tap') { if (page > 0) page = 0; else begin() }
    } else if (!run.ended) {
      if (action === 'next') commit({ ...state, run: goTo(run, run.at + 1, now, sec) })
      if (action === 'prev') commit({ ...state, run: goTo(run, run.at - 1, now, sec) })
      if (action === 'tap') {
        if (run.at >= run.items.length) end()
        else { commit({ ...state, run: addNote(run, { sec, kind: 'mark', text: '' }) }); glasses?.flash('중요 표시했습니다') }
      }
    }
    render()
  }

  const phone = createPhone({
    getState: () => state,
    setAgenda(agenda) { commit({ ...state, agenda }) },
    begin() { if (!state.run) begin() },
    end,
    async change(id, path, init) {
      const ok = await call(`/${id}${path}`, init).then((r) => r.ok, () => false)
      void poll()
      return ok
    },
    script: (id) => call(`/${id}/script`).then((r) => (r.ok ? r.text() : ''), () => ''),
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    if (event.audioEvent) { if (micWanted) recorder?.push(event.audioEvent.audioPcm, now); return }
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'tap') { tapAt ??= now; return }
    tapAt = null
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') { glasses?.invalidate(); micAt = -Infinity; void poll() }
    act(action)
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    const now = Date.now()
    if (tapAt !== null && now - tapAt >= DOUBLE_TAP_MS) { tapAt = null; act('tap') }
    keepMic(now)
    void recorder?.flush(Date.now)
    void finish()
    if (now - polledAt >= POLL_MS) void poll()
    render()
  }, 250)
  void poll()

  try {
    glasses = await createGlasses(bridge, homeView(server, undefined, 0))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
