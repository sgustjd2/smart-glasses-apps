// 강의용 노트북 서버 시작. 맥과 윈도우가 같은 파일을 쓴다.
// 창에는 노트북 전용 주소만 적는다. 비밀 주소와 노트는 적지 않는다.
import { execFile, spawn } from 'node:child_process'
import { deviceNames, listAddresses } from './address.ts'
import { awakeCommand, browserCommand, stopSignals } from './os.ts'
import { powerPointCommand } from './powerpoint.ts'
import { startLaptop } from './server.ts'

const LAN_PORT = 5260
const ADMIN_PORT = 5270
const { platform } = process

function openBrowser(url: string): void {
  const [command, ...args] = browserCommand(platform, url)
  spawn(command, args, { stdio: 'ignore' }).on('error', () => console.log(`브라우저에서 직접 여세요: ${url}`))
}

/** 이미 켜 둔 것이 있으면 그 주소 */
async function runningUrl(): Promise<string | null> {
  const found = await Promise.all(Array.from({ length: 10 }, async (_, i) => {
    const url = `http://127.0.0.1:${ADMIN_PORT + i}`
    const state = await fetch(`${url}/api/app`, { signal: AbortSignal.timeout(1000) }).then((r) => r.json()).catch(() => null)
    return (state as { app?: string } | null)?.app === 'slide-remote' ? url : null
  }))
  return found.find((url) => url) ?? null
}

/** 맥 방화벽이 켜져 있는지 보기만 한다. 설정은 바꾸지 않는다 */
const firewallOn = () => new Promise<boolean>((resolve) => {
  if (platform !== 'darwin') return resolve(false)
  execFile('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate'], { timeout: 5000 },
    (_error, out) => resolve(/State = [1-9]/.test(out ?? '')))
})

const running = await runningUrl()
if (running) {
  console.log('발표 리모컨이 이미 켜져 있습니다. 그 화면을 엽니다.')
  openBrowser(`${running}/teacher`)
} else {
  const names = deviceNames()
  let awake = false
  const server = await startLaptop({
    // 빌드하면 이 파일(server.mjs) 옆에 화면 폴더가 놓인다.
    dist: import.meta.dirname,
    lanPort: LAN_PORT,
    adminPort: ADMIN_PORT,
    powerpoint: powerPointCommand(platform, process.env.SystemRoot),
    firewallOn: await firewallOn(),
    isAwake: () => awake,
    addresses: () => listAddresses().map((a) => ({ ...a, name: names.get(a.name) ?? a.name })),
  })

  const command = awakeCommand(platform, process.pid, process.env.SystemRoot)
  const keeper = command && spawn(command[0], command.slice(1), { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
  keeper?.stdout.on('data', (text) => { if (`${text}`.includes('awake')) awake = true })
  keeper?.on('error', () => {})
  keeper?.on('exit', () => { awake = false })

  // 창이 닫힌 뒤에는 글을 적을 곳이 없다. 그 오류로 정리가 멈추지 않게 한다.
  process.stdout.on('error', () => {})
  process.stderr.on('error', () => {})
  let stopping = false
  for (const signal of stopSignals(platform)) {
    process.on(signal, () => {
      if (stopping) return
      stopping = true
      keeper?.kill()
      setTimeout(() => process.exit(0), 2000)
      void server.stop().finally(() => process.exit(0))
    })
  }

  console.log(`
발표 리모컨이 켜졌습니다. 발표 중에는 이 창을 닫지 마세요. 닫거나 Ctrl+C를 누르면 끝납니다.

  강사 화면 (먼저 열기, 학생에게 숨김):  ${server.adminUrl}/teacher
  발표 화면 (PDF를 띄우는 곳):           ${server.adminUrl}/

두 주소는 이 노트북에서만 열립니다.`)
  openBrowser(`${server.adminUrl}/teacher`)
}
