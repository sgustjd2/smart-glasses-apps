// 시험용 서버와 가짜 참가자. 저장 폴더를 따로 써서 개발용 데이터와 섞이지 않는다.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { CLOSE, type HostMessage, type OpenedRoom, protocolsWith, type StudentMessage } from '../shared/protocol.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

export async function startServer(port: number, persistTo: string, ttlMs = 60_000) {
  let log = ''
  const child = spawn(process.execPath, [
    `${ROOT}node_modules/wrangler/bin/wrangler.js`, 'dev', '--port', `${port}`, '--inspector-port', `${port + 1}`,
    '--persist-to', persistTo, '--var', `ROOM_TTL_MS:${ttlMs}`, '--show-interactive-dev-session=false',
  ], { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    if (await fetch(`${url}/api/none`).then((r) => r.status === 404, () => false)) break
    if (i > 100 || child.exitCode !== null) throw new Error(`서버가 켜지지 않음\n${log}`)
    await sleep(200)
  }
  return {
    url,
    log: () => log,
    stop: () => new Promise<void>((resolve) => {
      child.once('exit', () => resolve())
      child.kill('SIGTERM')
    }),
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function openRoom(url: string, ip = '10.0.0.1'): Promise<OpenedRoom> {
  const res = await fetch(`${url}/api/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': ip } })
  if (!res.ok) throw new Error(`방을 열지 못함: ${res.status}`)
  return res.json() as Promise<OpenedRoom>
}

/** 받은 메시지를 종류별로 마지막 것만 기억한다 */
export class Client<M extends { type: string }> {
  last: Partial<Record<string, M>> = {}
  all: M[] = []
  closeCode = 0
  ws: WebSocket

  constructor(url: string, code: string, role: 'join' | 'host', token: string) {
    this.ws = new WebSocket(`${url.replace('http', 'ws')}/api/rooms/${code}/${role}`, protocolsWith(token))
    this.ws.addEventListener('message', (e) => {
      if (e.data === 'pong') return
      const m = JSON.parse(e.data) as M
      this.last[m.type] = m
      this.all.push(m)
      if (m.type === 'closed') this.closeCode = CLOSE.CLOSED
    })
    this.ws.addEventListener('close', (e) => (this.closeCode = e.code))
    this.ws.addEventListener('error', () => {})
  }
  get<T extends M['type']>(type: T) {
    return this.last[type] as Extract<M, { type: T }> | undefined
  }
  send(message: unknown) {
    this.ws.send(typeof message === 'string' ? message : JSON.stringify(message))
  }
  async until(check: (c: this) => unknown, what = '조건') {
    for (let i = 0; !check(this); i++) {
      if (i > 250) throw new Error(`5초 안에 안 됨: ${what}. 마지막: ${JSON.stringify(this.last).slice(0, 500)} 종료 ${this.closeCode}`)
      await sleep(20)
    }
    return this
  }
}
export const host = (url: string, room: OpenedRoom) => new Client<HostMessage>(url, room.code, 'host', room.hostKey)
export const student = (url: string, code: string, token: string) => new Client<StudentMessage>(url, code, 'join', token)
