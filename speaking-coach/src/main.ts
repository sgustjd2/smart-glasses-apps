import { AudioInputSource, OsEventTypeList, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { addTick, type AppState, createCoach, type Kind, openSession, parseState, shouldResume, usualOf } from './coach.ts'
import { ALERT_MS } from './device.ts'
import { createGlasses } from './glasses.ts'
import { type Action, actionOf, createInputFilter } from './input.ts'
import { createMeter } from './meter.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { glassesView, type Mode } from './view.ts'

const STORAGE_KEY = 'speakingCoach.v1'
/** 두 번 누르기의 앞부분일 수 있어 이만큼 뒤에 누르기로 처리한다 */
const DOUBLE_TAP_MS = 500
const PEEK_MS = 5000
const SAVE_MS = 60_000
/** 소리가 이만큼 끊기면 마이크를 다시 켠다. 안 되면 간격을 늘린다 */
const MIC_RETRY_MS = 5000
const MIC_RETRY_MAX = 60_000
/** 이만큼 끊기면 듣기를 멈춘다. 나중에 앱을 열었을 때 몰래 듣지 않게 한다 */
const LEFT_MS = 10 * 60_000
/** 이만큼(초) 들었는데 말소리가 없으면 알린다 */
const SILENT_SEC = 30

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 지난 기록을 덮어쓸 수 있다.
  let state: AppState = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let mode: Mode = 'idle'
  let meter = createMeter()
  let coach = createCoach()
  let soundAt = 0
  let micAt = 0
  let micWait = MIC_RETRY_MS
  let alert: Kind | null = null
  let alertAt = -Infinity
  let peekAt = -Infinity
  let startedAt = -Infinity
  let savedAt = 0
  let tapAt: number | null = null
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = (now: number) => {
    const { clock, heard } = coach.listened()
    return glassesView({
      mode,
      resumable: openSession(state, now) === state,
      mic: now - soundAt >= MIC_RETRY_MS ? 'lost' : clock >= SILENT_SEC && heard < 1 ? 'silent' : 'ok',
      alert: now - alertAt < ALERT_MS ? alert : null,
      fresh: now - startedAt < PEEK_MS,
      peek: now - peekAt < PEEK_MS,
      ratio: coach.ratio(usualOf(state.sessions)),
      hasUsual: usualOf(state.sessions) !== null,
      run: coach.run(),
    })
  }
  function render() {
    const now = Date.now()
    const v = view(now)
    glasses?.show(v)
    phone.render(state, mode, v)
  }
  function save(on = mode === 'on') {
    savedAt = Date.now()
    state = { ...state, on }
    const json = JSON.stringify(state)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
  }

  function mic(on: boolean) {
    micAt = Date.now()
    void bridge.audioControl(on, AudioInputSource.Glasses).catch((error) => console.error('마이크를 바꾸지 못함', error))
  }
  function listen() {
    const now = Date.now()
    state = openSession(state, now)
    state = { ...state, sessions: state.sessions.map((s, i) => (i ? s : { ...s, seen: now })) }
    mode = 'on'
    meter = createMeter()
    coach = createCoach()
    alert = null
    startedAt = soundAt = now
    micWait = MIC_RETRY_MS
    mic(true)
    save()
    render()
  }
  function rest() {
    mode = 'paused'
    // 멈춘 때를 남겨, 뒤에서 돌던 화면의 옛 기록과 구분한다.
    const now = Date.now()
    state = { ...state, sessions: state.sessions.map((s, i) => (i ? s : { ...s, seen: now })) }
    mic(false)
    save()
    render()
  }
  function hear(pcm: Uint8Array, now: number) {
    // 끊겼다 돌아왔으면 앞의 말과 이어 붙이지 않는다.
    if (now - soundAt >= MIC_RETRY_MS) { meter = createMeter(); coach.gap() }
    soundAt = now
    for (const tick of meter.push(pcm)) {
      const kind = coach.step(tick, usualOf(state.sessions))
      if (kind) { alert = kind; alertAt = now }
      state = addTick(state, tick, kind, now)
    }
  }
  /** 연결이 끊겼다 돌아오면 마이크가 꺼져 있을 수 있다 */
  function keepMic(now: number) {
    const quiet = now - soundAt
    if (quiet >= LEFT_MS) return rest()
    if (quiet < MIC_RETRY_MS) { micWait = MIC_RETRY_MS; return }
    if (now - micAt < micWait) return
    micWait = Math.min(MIC_RETRY_MAX, micWait * 2)
    mic(false)
    mic(true)
  }

  /** 폰이 잠긴 동안 다른 화면에서 이어 들었으면 그 기록을 받아 온다 */
  async function catchUp() {
    await writes
    const kept = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
    if (!kept.sessions[0] || kept.sessions[0].seen <= (state.sessions[0]?.seen ?? 0)) return
    state = kept
    if (kept.on && mode !== 'on') listen()
    if (!kept.on && mode === 'on') { mode = 'paused'; mic(false) }
    render()
  }

  function act(action: Action) {
    if (action === 'tap') return mode === 'on' ? rest() : listen()
    if (action === 'next' || action === 'prev') peekAt = Date.now()
    render()
  }

  const phone = createPhone({
    toggle: () => act('tap'),
    clear() { state = { sessions: [], on: false }; save(); render() },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    if (event.audioEvent) { if (mode === 'on') hear(event.audioEvent.audioPcm, now); return }
    const type = event.sysEvent?.eventType
    if (type === OsEventTypeList.SYSTEM_EXIT_EVENT || type === OsEventTypeList.ABNORMAL_EXIT_EVENT) { if (mode === 'on') rest(); return }
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'tap') { tapAt ??= now; return }
    tapAt = null
    if (action === 'exit') { if (mode === 'on') save(false); void writes.then(() => bridge.shutDownPageContainer(1)) }
    if (action === 'refresh') { glasses?.invalidate(); micAt = -Infinity; void catchUp().catch(console.error) }
    act(action)
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void catchUp().catch(console.error)
    else if (mode === 'on') save()
    render()
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    const now = Date.now()
    if (tapAt !== null && now - tapAt >= DOUBLE_TAP_MS) { tapAt = null; act('tap') }
    if (mode === 'on') {
      keepMic(now)
      if (now - savedAt >= SAVE_MS) save()
    }
    render()
  }, 250)
  if (shouldResume(state, Date.now())) listen()
  render()

  try {
    glasses = await createGlasses(bridge, view(Date.now()))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
