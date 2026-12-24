// 와이파이에 여는 서버. 아래 목록에 있는 주소만 답하고 나머지는 모두 404다.
//   누구나: 수강생 화면, QR 화면, 접속 확인, 수강생 연결
//   강사만: /t/<비밀 주소>/ 아래의 안경 앱, 방 열기, 강사 연결
import { createServer, type IncomingMessage } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { WebSocketServer } from 'ws'
import { CLOSE, parseCode, PROTOCOL, tokenFrom } from '../shared/protocol.ts'
import type { Classroom } from './classroom.ts'
import { assetsOf, type File, fileOf, json, reply } from './http.ts'

/** 1분에 할 수 있는 횟수. wrangler.jsonc와 같은 값 */
const PER_MINUTE = { open: 5, join: 300, host: 300 }

const CHECK_PAGE: File = {
  type: 'text/html; charset=utf-8',
  body: '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>접속 확인</title><h1>접속됩니다</h1><p>이 폰은 노트북과 잘 연결됩니다. 노트북의 강사 화면으로 돌아가세요.</p></html>',
}

/** 노트북이 자기 주소를 연 것은 방화벽과 공유기를 거치지 않으므로 폰 접속으로 치지 않는다 */
const isThisComputer = (ip: string) => Object.values(networkInterfaces()).some((all) => all?.some((a) => a.address === ip))

type Options = {
  dist: string
  /** 강사만 아는 주소의 일부 */
  key: string
  classroom: Classroom
  /** 이 컴퓨터가 아닌 기기가 접속 확인 화면을 열었다 */
  onPhone(): void
  isOwn?(ip: string): boolean
}

export function createLan({ dist, key, classroom, onPhone, isOwn = isThisComputer }: Options) {
  const secret = `/t/${key}`
  const open = new Map<string, File>([
    ['/', fileOf(join(dist, 'web/index.html'))],
    ['/qr', fileOf(join(dist, 'web/qr.html'))],
    ['/check', CHECK_PAGE],
    ...assetsOf(join(dist, 'web'), ''),
  ])
  const app = new Map<string, File>([
    [`${secret}/`, fileOf(join(dist, 'app/index.html'))],
    ...assetsOf(join(dist, 'app'), secret),
  ])

  // 주소는 횟수를 세는 동안만 메모리에 두고 1분마다 지운다. 접속한 기기가 보낸 헤더는 보지 않는다.
  let used = new Map<string, number>()
  function allow(what: keyof typeof PER_MINUTE, req: IncomingMessage): boolean {
    const id = `${what}:${req.socket.remoteAddress}`
    const count = (used.get(id) ?? 0) + 1
    used.set(id, count)
    return count <= PER_MINUTE[what]
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, handleProtocols: () => PROTOCOL })

  /** 주소가 바뀌면 다시 만들어 붙인다 */
  function createLanServer() {
    const server = createServer((req, res) => {
      const path = (req.url ?? '').split('?')[0]
      if (path === `${secret}/api/rooms`) {
        if (req.method !== 'POST') return reply(res, 405)
        return allow('open', req) ? reply(res, 200, json(classroom.open())) : reply(res, 429)
      }
      // 안경 앱에는 CSP를 붙이지 않는다. Even 앱이 화면에 넣는 코드를 막을 수 있는데 실기로 확인하지 못했다.
      const file = open.get(path) ?? app.get(path)
      if (!file) return reply(res, 404)
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405)
      if (path === '/check' && !isOwn(req.socket.remoteAddress ?? '')) onPhone()
      reply(res, 200, file, open.has(path))
    })
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {})
      const path = req.url ?? ''
      const isHost = path.startsWith(`${secret}/`)
      const match = /^\/api\/rooms\/([^/]+)\/(join|host)$/.exec(isHost ? path.slice(secret.length) : path)
      if (!match || (match[2] === 'host') !== isHost) {
        // 상대가 연결을 붙잡고 있으면 서버가 닫히지 않으므로, 답을 보낸 뒤 바로 끊는다.
        socket.once('finish', () => socket.destroy())
        return socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      }
      sockets.handleUpgrade(req, socket, head, (ws) => {
        ws.on('error', () => {})
        if (!allow(isHost ? 'host' : 'join', req)) return ws.close(CLOSE.BUSY)
        classroom.join(ws, isHost ? 'host' : 'student', parseCode(match[1]), tokenFrom(req.headers['sec-websocket-protocol'] ?? null))
      })
    })
    server.on('clientError', (_error, socket) => socket.destroy())
    server.maxConnections = 1000
    return server
  }

  return {
    createLanServer,
    resetLimits: () => { used = new Map() },
    /** 서버를 닫기 전에 부른다. 남은 연결이 있으면 서버가 닫히지 않는다 */
    dropAll: () => { for (const ws of sockets.clients) ws.terminate() },
  }
}
