// 강의용 폴더와 운영체제별 부분. 윈도우에서 직접 돌려 본 것은 아니고, 미리 확인할 수 있는 것만 본다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { join } from 'node:path'
import { awakeCommand, browserCommand, stopSignals } from '../local/os.ts'

const KIT = join(import.meta.dirname, '../lecture-kit')
const read = (name: string) => readFileSync(join(KIT, name), 'utf8')

test('강의용 폴더는 Node.js에 든 것만 쓰고, 이 컴퓨터의 경로가 들어 있지 않다', () => {
  const code = read('files/server.mjs')
  const used = [...code.matchAll(/^import .* from "([^"]+)"|__require\("([^"]+)"\)/gm)].map((m) => (m[1] ?? m[2]).replace('node:', ''))
  assert.ok(used.length > 5)
  // ws가 있으면 쓰고 없으면 넘어가는 선택 패키지 둘은 뺀다.
  assert.deepEqual([...new Set(used)].filter((name) => !builtinModules.includes(name) && !['bufferutil', 'utf-8-validate'].includes(name)), [])
  for (const name of readdirSync(KIT, { recursive: true }) as string[]) {
    if (statSync(join(KIT, name)).isFile()) assert.ok(!read(name).includes(join(import.meta.dirname, '..')), name)
    assert.match(name, /^[\x20-\x7e]+$/, '옮기는 도중 깨지지 않게 파일 이름은 영문만')
  }
})

test('윈도우 실행 파일: 영문과 CRLF만 쓰고, 경로를 따옴표로 감싸고, 설정을 바꾸지 않는다', () => {
  const cmd = read('start-windows.cmd')
  assert.match(cmd, /^[\x20-\x7e\r\n]+$/)
  assert.equal(cmd.replaceAll('\r\n', '').search(/[\r\n]/), -1)
  assert.equal(cmd.match(/%~dp0/g)!.length, cmd.match(/"%~dp0files\\[\w.-]+"/g)!.length)
  for (const [, name] of cmd.matchAll(/"%~dp0files\\([\w.-]+)"/g)) assert.ok(statSync(join(KIT, 'files', name)).isFile(), name)
  assert.doesNotMatch(cmd, /powershell|ExecutionPolicy|runas|netsh|powercfg|setx|\breg\b|npm/i)
  assert.ok(!read('start-mac.command').includes('\r'), '맥 실행 파일은 LF만')
  // 멈출 때는 언제나 창을 열어 둔다.
  assert.equal(cmd.match(/exit \/b 1/g)!.length, cmd.match(/pause\r\n {2}exit \/b 1/g)!.length)
})

test('운영체제별 명령: 전원·보안 설정을 바꾸지 않고, 서버가 끝나면 함께 끝난다', () => {
  const [file, ...args] = awakeCommand('win32', 1234, 'D:\\Windows')!
  assert.equal(file, 'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  const text = args.join(' ')
  assert.match(text, /SetThreadExecutionState\(\[uint32\]2147483651\)/)
  assert.equal(2147483651, 0x80000000 + 0x2 + 0x1)
  assert.match(text, /Wait-Process -Id 1234/)
  assert.doesNotMatch(text, /ExecutionPolicy|powercfg|RunAs|Set-/i)
  assert.match(awakeCommand('darwin', 1234)!.join(' '), /caffeinate -di -w 1234$/)
  assert.equal(awakeCommand('linux', 1234), null)
  assert.deepEqual(browserCommand('win32', 'http://127.0.0.1:5250/'), ['rundll32.exe', 'url.dll,FileProtocolHandler', 'http://127.0.0.1:5250/'])
  assert.ok(stopSignals('win32').includes('SIGHUP') && stopSignals('win32').includes('SIGBREAK'))
})
