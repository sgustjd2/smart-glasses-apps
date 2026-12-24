// 와이파이에 여는 서버. 접속 확인 화면과, 비밀 주소(/t/<key>/) 아래의 안경 앱만 답하고 나머지는 모두 404다.
import { createServer, type IncomingMessage } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { WebSocketServer } from 'ws'
import { LATE_MS, parseGo, PING, type State } from '../shared/protocol.ts'
import { type File, fileOf, filesIn, reply } from './http.ts'
import type { Remote } from './remote.ts'

const MAX_GLASSES = 8
/** 연결 하나가 1초에 보낼 수 있는 메시지 수 */
const PER_SECOND = 10

const CHECK_PAGE: File = {
  type: 'text/html; charset=utf-8',
  body: '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>접속 확인</title><h1>접속됩니다</h1><p>이 폰은 노트북과 잘 연결됩니다. 노트북의 강사 화면으로 돌아가세요.</p></html>',
}

/** 노트북이 자기 주소를 연 것은 방화벽과 공유기를 거치지 않으므로 폰 접속으로 치지 않는다 */
const isThisComputer = (ip: string) => Object.values(networkInterfaces()).some((all) => all?.some((a) => a.address === ip))

type Options = { dist: string; key: string; remote: Remote; onPhone(): void; isOwn?(ip: string): boolean }

export function createLan({ dist, key, remote, onPhone, isOwn = isThisComputer }: Options) {
  const secret = `/t/${key}`
  const app = new Map<string, File>([
    [`${secret}/`, fileOf(join(dist, 'app/index.html'))],
    ...filesIn(join(dist, 'app/assets'), `${secret}/assets`),
  ])
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })

  function createLanServer() {
    const server = createServer((req, res) => {
      const path = (req.url ?? '').split('?')[0]
      // 안경 앱에는 CSP를 붙이지 않는다. Even 앱이 화면에 넣는 코드를 막을 수 있는데 실기로 확인하지 못했다.
      const file = path === '/check' ? CHECK_PAGE : app.get(path)
      if (!file) return reply(res, 404)
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405)
      if (path === '/check' && !isOwn(req.socket.remoteAddress ?? '')) onPhone()
      reply(res, 200, file, path === '/check')
    })
    server.on('upgrade', (req: IncomingMessage, socket, head) => {
      socket.on('error', () => {})
      if (req.url !== `${secret}/ws` || sockets.clients.size >= MAX_GLASSES) {
        // 상대가 연결을 붙잡고 있으면 서버가 닫히지 않으므로, 답을 보낸 뒤 바로 끊는다.
        socket.once('finish', () => socket.destroy())
        return socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      }
      sockets.handleUpgrade(req, socket, head, (ws) => {
        let since = 0
        let used = 0
        ws.on('error', () => {})
        ws.on('message', (data, isBinary) => {
          const now = Date.now()
          if (now - since >= 1000) [since, used] = [now, 0]
          if (++used > PER_SECOND || isBinary) return
          const text = data.toString()
          const go = parseGo(text)
          if (go && now - go.at <= LATE_MS) return remote.move(go.dir)
          // 늦은 밀기에도 지금 상태를 답해, 안경이 시각을 다시 맞추게 한다.
          if (go || text === PING) ws.send(JSON.stringify(remote.state()))
        })
        ws.send(JSON.stringify(remote.state()))
      })
    })
    server.on('clientError', (_error, socket) => socket.destroy())
    server.maxConnections = 100
    return server
  }

  return {
    createLanServer,
    broadcast(state: State) {
      const text = JSON.stringify(state)
      for (const ws of sockets.clients) if (ws.readyState === ws.OPEN) ws.send(text)
    },
    connected: () => [...sockets.clients].filter((ws) => ws.readyState === ws.OPEN).length,
    /** 말없이 사라진 폰을 정리한다. 안경 앱은 10초마다 ping을 보내므로 응답이 없는 쪽만 걸린다 */
    sweep() {
      for (const ws of sockets.clients) {
        const person = ws as typeof ws & { waiting?: boolean }
        if (person.waiting) { ws.terminate(); continue }
        person.waiting = true
        ws.once('pong', () => { person.waiting = false })
        ws.ping()
      }
    },
    /** 서버를 닫기 전에 부른다. 남은 연결이 있으면 서버가 닫히지 않는다 */
    dropAll: () => { for (const ws of sockets.clients) ws.terminate() },
  }
}
