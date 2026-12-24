// 윈도우 파워포인트의 진행 중인 슬라이드 쇼를 넘긴다. 계속 켜 두는 Windows PowerShell 하나에 한 줄을 보내고 한 줄을 받는다.
// 키보드를 흉내 내지 않고 파워포인트에만 명령하므로, 다른 창이 앞에 있어도 그 창이 눌리지 않는다.
import { type ChildProcess, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { type Deck, type Direction, parseDeck } from '../shared/protocol.ts'

/**
 * unsupported: 윈도우가 아님. waiting: 슬라이드 쇼를 기다리는 중. showing: 이어짐. failed: PowerShell이 멈춤.
 * custom: 쇼 재구성이나 일부 범위만 보이는 쇼라 마지막을 알 수 없어 넘기지 않음
 */
export type PowerPointStatus = 'unsupported' | 'waiting' | 'showing' | 'custom' | 'failed'
export type PowerPointCommand = [file: string, ...args: string[]]

const EVERY_MS = 400
const SILENCE_MS = 8000
const RESTART_MS = 5000

// 답은 UTF-8 JSON을 base64로 바꿔 보낸다. 창의 글자 설정과 상관없이 한글이 깨지지 않는다.
// GetActiveObject는 Windows PowerShell 5.1에만 있다. 파일로 실행하지 않아 실행 정책을 바꿀 필요가 없다.
const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
function Title($slide) { if ($slide.Shapes.HasTitle) { return [string]$slide.Shapes.Title.TextFrame.TextRange.Text }; return '' }
function Note($slide) {
  foreach ($shape in $slide.NotesPage.Shapes) {
    if ($shape.Type -eq 14 -and $shape.PlaceholderFormat.Type -eq 2) { return [string]$shape.TextFrame.TextRange.Text }
  }
  return ''
}
function NextShown($slides, $from) {
  for ($i = $from + 1; $i -le $slides.Count; $i++) { if ($slides.Item($i).SlideShowTransition.Hidden -eq 0) { return $slides.Item($i) } }
  return $null
}
function Read-Show($command) {
  try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch { return @{ show = $false } }
  if ($app.SlideShowWindows.Count -eq 0) { return @{ show = $false } }
  $window = $app.SlideShowWindows.Item(1)
  $view = $window.View
  $slides = $window.Presentation.Slides
  if ($view.State -eq 5) { return @{ show = $true; index = $slides.Count; total = $slides.Count; last = $true; title = ''; note = ''; nextTitle = '' } }
  if ($view.IsNamedShow -or $window.Presentation.SlideShowSettings.RangeType -ne 1) { return @{ show = $true; custom = $true } }
  $next = NextShown $slides $view.Slide.SlideIndex
  $last = ($null -eq $next) -and ($view.GetClickIndex() -ge $view.GetClickCount())
  if ($command -eq 'next' -and -not $last) { $view.Next() }
  if ($command -eq 'prev') { $view.Previous() }
  if ($command -ne 'state') {
    $next = NextShown $slides $view.Slide.SlideIndex
    $last = ($null -eq $next) -and ($view.GetClickIndex() -ge $view.GetClickCount())
  }
  $slide = $view.Slide
  $nextTitle = ''
  if ($null -ne $next) { $nextTitle = Title $next }
  return @{ show = $true; index = $slide.SlideIndex; total = $slides.Count; last = $last; title = (Title $slide); note = (Note $slide); nextTitle = $nextTitle }
}
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try { $answer = Read-Show $line } catch { $answer = @{ error = $true } }
  $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $answer -Compress))
  [Console]::Out.WriteLine([Convert]::ToBase64String($bytes))
  [Console]::Out.Flush()
}
`

export function powerPointCommand(platform: NodeJS.Platform, systemRoot = 'C:\\Windows'): PowerPointCommand | null {
  if (platform !== 'win32') return null
  // 큰따옴표가 하나도 없어야 명령 줄에서 깨지지 않는다.
  // InputFormat None: PowerShell이 우리가 보내는 줄을 $input으로 먼저 읽어 가지 않게 한다.
  return [`${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, '-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-Command', SCRIPT]
}

/** 파워포인트는 줄바꿈을 \r, 같은 문단의 줄바꿈을 \v로 준다 */
const lines = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n?|\v/g, '\n').trim() : '')

export function readAnswer(line: string): { status: 'waiting' | 'showing' | 'custom'; deck: Deck | null } | null {
  try {
    const m = JSON.parse(Buffer.from(line.trim(), 'base64').toString('utf8'))
    // 파워포인트가 잠깐 바쁘면(대화 상자 등) 오류가 온다. 앞의 상태를 그대로 둔다.
    if (m.error || typeof m.show !== 'boolean') return null
    if (!m.show) return { status: 'waiting', deck: null }
    if (m.custom) return { status: 'custom', deck: null }
    const deck = parseDeck({ ...m, title: lines(m.title).replaceAll('\n', ' '), nextTitle: lines(m.nextTitle).replaceAll('\n', ' '), note: lines(m.note) })
    return deck && { status: 'showing', deck }
  } catch {
    return null
  }
}

export function createPowerPoint(command: PowerPointCommand | null, onDeck: (deck: Deck | null) => void) {
  let status: PowerPointStatus = command ? 'waiting' : 'unsupported'
  let child: ChildProcess | null = null
  let sentAt = 0
  let waiting = false
  let wish: Direction | null = null
  let restartAt = 0

  function lost(from: ChildProcess) {
    if (from !== child) return
    child = null
    waiting = false
    wish = null
    restartAt = Date.now() + RESTART_MS
    status = 'failed'
    onDeck(null)
  }
  function launch() {
    const [file, ...args] = command!
    const started = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    child = started
    started.on('error', () => lost(started))
    started.on('exit', () => lost(started))
    started.stdin!.on('error', () => {})
    createInterface({ input: started.stdout! }).on('line', (line) => {
      if (started !== child) return
      waiting = false
      const answer = readAnswer(line)
      if (answer) {
        status = answer.status
        onDeck(answer.deck)
      }
      if (wish) ask()
    })
  }
  /** 한 번에 하나만 묻는다 */
  function ask() {
    if (!child || waiting) return
    waiting = true
    sentAt = Date.now()
    child.stdin!.write(`${wish ?? 'state'}\n`)
    wish = null
  }
  const timer = command && setInterval(() => {
    if (!child) {
      if (Date.now() >= restartAt) launch()
      return
    }
    if (waiting && Date.now() - sentAt > SILENCE_MS) {
      const stuck = child
      lost(stuck)
      stuck.kill()
      return
    }
    ask()
  }, EVERY_MS)

  return {
    status: () => status,
    /** 앞의 넘기기가 끝나기 전에 또 오면 마지막 것 하나만 남긴다 */
    go(dir: Direction) {
      if (status !== 'showing') return
      wish = dir
      ask()
    },
    stop() {
      if (timer) clearInterval(timer)
      const old = child
      child = null
      old?.kill()
    },
  }
}
