// 프롬프터의 상태와 규칙. SDK와 무관하며 시각은 밖에서 넣는다.
import { BODY_LINES, SWIPE_GUARD_MS, TAP_AFTER_SWIPE_MS } from './device'
import { type Line, wrapLines } from './lines'
import { pageTop, type Row, rowsOf } from './rows'
import { ScriptTracker } from './tracker'

export interface Settings {
  follow: boolean // true: 말 따라가기, false: 고정 속도
  charsPerMinute: number
}

const EARLY_CHARS = 3 // 줄 끝이 이만큼 남으면 다음 줄로 넘긴다(인식 지연만큼 앞당김)
const DEAF_SPEECH_MS = 8000 // 말소리가 이만큼 쌓이도록 글이 안 나오면 인식이 안 되는 것으로 본다
const SOUND_TIMEOUT_MS = 4000 // 이만큼 소리가 안 오면 마이크가 끊긴 것으로 본다

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 12); return '━'.repeat(n) + '─'.repeat(12 - n) }

export class Prompter {
  readonly lines: Line[]
  running = false
  /** 음성 인식기가 준비됐는가 */
  voiceReady = false
  private tracker: ScriptTracker
  private current = 0 // 지금 읽을 줄
  private top = 0 // 화면 맨 위 줄
  private at: number
  private lastTick = 0
  private lastSwipe = -Infinity // 마지막으로 받아들인 밀기
  private lastSwipeEvent = -Infinity // 무시한 것까지 포함한 마지막 밀기
  private lastSound = -Infinity
  private unheardMs = 0 // 마지막으로 글이 나온 뒤 쌓인 말소리 길이. 침묵은 세지 않는다

  constructor(private script: string, position: number, public settings: Settings) {
    this.lines = wrapLines(script)
    this.tracker = new ScriptTracker(script)
    this.at = 0
    this.moveTo(position)
  }

  /** 원문에서 읽고 있는 위치. 저장하고 복원하는 값이다. */
  get position() {
    return this.at
  }

  /** 지금 말을 따라가는 중인가. 아니면 고정 속도로 넘긴다. */
  following(now: number) {
    return this.settings.follow && this.voiceReady && now - this.lastSound < SOUND_TIMEOUT_MS && this.unheardMs < DEAF_SPEECH_MS
  }

  toggle(now: number) {
    if (!this.lines.length || now - this.lastSwipeEvent < TAP_AFTER_SWIPE_MS) return
    if (!this.running && this.finished) this.moveTo(0)
    this.running = !this.running
    this.lastTick = now
    this.lastSound = now // 마이크가 켜질 시간을 준다
    this.unheardMs = 0
  }

  swipe(direction: 1 | -1, now: number) {
    this.lastSwipeEvent = now
    if (now - this.lastSwipe < SWIPE_GUARD_MS) return
    this.lastSwipe = now
    // 한 줄은 겹쳐 보여 읽던 곳을 잃지 않게 한다.
    const to = Math.min(this.lines.length - 1, Math.max(0, this.top + direction * (BODY_LINES - 1)))
    if (this.lines[to]) this.moveTo(this.lines[to].start)
  }

  /** 마이크 소리가 왔다. speechMs는 그중 말소리로 보이는 길이다. */
  sound(now: number, speechMs = 0) {
    this.lastSound = now
    this.unheardMs += speechMs
  }

  heard(text: string, now: number) {
    if (text) this.unheardMs = 0 // 빈 글은 인식기가 새로 시작했다는 뜻일 뿐이다
    if (!this.running || !this.following(now)) return
    this.tracker.update(text)
    this.setAt(this.tracker.position)
  }

  tick(now: number) {
    const elapsed = Math.min(1000, now - this.lastTick) // 폰이 잠들었다 깨면 한꺼번에 넘어가지 않게 한다
    this.lastTick = now
    if (!this.running || this.following(now)) return
    const next = this.at + (elapsed / 60000) * this.settings.charsPerMinute
    this.setAt(Math.min(this.script.length, next))
    this.tracker.moveTo(Math.floor(this.at)) // 음성이 돌아오면 여기부터 찾는다
  }

  view(now: number): { status: string; rows: Row[]; bar?: string } {
    if (!this.lines.length) return { status: '대본 없음', rows: rowsOf(['폰에서 대본을 넣어 주세요'], 0, 0) }
    const percent = `${Math.round((this.current / this.lines.length) * 100)}%`
    let status = `정지  ${percent}`
    if (this.running && this.finished) status = '● 끝'
    else if (this.running) status = `${this.following(now) ? '● 음성' : '▶ 고정 속도'}  ${percent}`
    const bar = barOf(this.running && this.finished ? this.lines.length : this.current, this.lines.length)
    return { status, bar, rows: rowsOf(this.lines.map(l => l.text), this.current, this.top) }
  }

  private get finished() {
    return this.at >= this.lines[this.lines.length - 1].end - EARLY_CHARS
  }

  private moveTo(position: number) {
    this.tracker.moveTo(position)
    this.setAt(position)
  }

  private setAt(position: number) {
    this.at = position
    const next = this.lines.findIndex(l => l.end - EARLY_CHARS > position)
    this.current = next < 0 ? Math.max(0, this.lines.length - 1) : next
    this.top = pageTop(this.current, this.top, this.lines.length)
  }
}
