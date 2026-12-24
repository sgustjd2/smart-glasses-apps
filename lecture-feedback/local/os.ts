// 운영체제마다 다른 것만 모은다. 실행할 명령을 고르기만 하므로 다른 운영체제 것도 시험할 수 있다.
type Command = [file: string, ...args: string[]]
type Platform = NodeJS.Platform

export function browserCommand(platform: Platform, url: string): Command {
  if (platform === 'darwin') return ['open', url]
  if (platform === 'win32') return ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
  return ['xdg-open', url]
}

/**
 * 켜 둔 동안 잠들지 않게 하는 명령. 전원 설정은 바꾸지 않고, pid가 어떻게 끝나든 함께 끝난다.
 * 되는지 확인되면 'awake'를 적는다.
 */
export function awakeCommand(platform: Platform, pid: number, systemRoot = 'C:\\Windows'): Command | null {
  if (platform === 'darwin') return ['/bin/sh', '-c', `echo awake; exec /usr/bin/caffeinate -di -w ${pid}`]
  if (platform !== 'win32') return null
  // 0x80000003 = 계속 | 컴퓨터를 켜 둠 | 화면을 켜 둠. 이 프로그램이 끝나면 저절로 풀린다.
  const script = "$ErrorActionPreference = 'Stop'; "
    + "$t = Add-Type -Name Power -Namespace Lecture -PassThru -MemberDefinition '"
    + '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
    + "'; if ($t::SetThreadExecutionState([uint32]2147483651) -eq 0) { exit 1 }; "
    + `Write-Output awake; Wait-Process -Id ${pid} -ErrorAction SilentlyContinue`
  return [`${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]
}

/** 윈도우에서는 창을 닫으면 SIGHUP, Ctrl+Break를 누르면 SIGBREAK가 온다. SIGTERM은 오지 않는다 */
export const stopSignals = (platform: Platform): NodeJS.Signals[] =>
  platform === 'win32' ? ['SIGINT', 'SIGHUP', 'SIGBREAK'] : ['SIGINT', 'SIGHUP', 'SIGTERM']
