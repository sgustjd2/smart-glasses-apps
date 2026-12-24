// 이 노트북에서만 열리는 서버(127.0.0.1). 발표 화면과 강사 화면을 내보내고, 발표 화면과 WebSocket으로 이야기한다.
import { createServer, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { type WebSocket, WebSocketServer } from 'ws'
import { NOTE_MAX, parseDeck, type StageCommand } from '../shared/protocol.ts'
import type { Address } from './address.ts'
import { type File, fileOf, filesIn, json, reply } from './http.ts'
import type { PowerPointStatus } from './powerpoint.ts'
import type { Remote, Source } from './remote.ts'

/** 강사 화면이 받는 것. 비밀 주소가 들어 있어 발표 화면에는 보내지 않는다 */
export type TeacherState = {
  appUrl: string | null
  ip: string | null
  addresses: Address[]
  glasses: number
  phoneAt: number | null
  source: Source | null
  slide: string | null
  powerpoint: PowerPointStatus
  minutes: number | null
  running: boolean
  leftMs: number | null
  firewallOn: boolean
  /** 잠자기 방지가 켜져 있는지 */
  awake: boolean
  windows: boolean
}

type Options = { dist: string; remote: Remote; teacherState(): TeacherState; choose(ip: string): Promise<boolean> }

export function createAdmin({ dist, remote, teacherState, choose }: Options) {
  const files = new Map<string, File>([
    ['/', fileOf(join(dist, 'pages/index.html'))],
    ['/teacher', fileOf(join(dist, 'pages/teacher.html'))],
    ...filesIn(join(dist, 'pages/assets'), '/assets'),
    ...['cmaps', 'iccs', 'standard_fonts', 'wasm'].flatMap((name) => filesIn(join(dist, 'pdf', name), `/pdf/${name}`)),
  ])
  const hostOf = (req: IncomingMessage) => `127.0.0.1:${req.socket.localPort}`

  const server = createServer((req, res) => {
    const path = req.url ?? ''
    // 다른 웹사이트가 이름을 127.0.0.1로 바꿔치기해 비밀 주소를 읽는 것을 막는다.
    if (req.headers.host !== hostOf(req)) return reply(res, 403)
    if (req.method === 'POST') {
      if (req.headers.origin !== `http://${hostOf(req)}`) return reply(res, 403)
      const ip = /^\/api\/address\/([\d.]+)$/.exec(path)?.[1]
      if (ip) return void choose(ip).then((ok) => reply(res, ok ? 204 : 409), () => reply(res, 500))
      const minutes = /^\/api\/minutes\/(\d{1,3})$/.exec(path)?.[1]
      if (minutes) {
        if (Number(minutes) > 600) return reply(res, 409)
        remote.setMinutes(Number(minutes) || null)
        return reply(res, 204)
      }
      if (path === '/api/timer') {
        remote.startTimer()
        return reply(res, 204)
      }
      return reply(res, 404)
    }
    if (req.method !== 'GET') return reply(res, 405)
    if (path === '/api/app') return reply(res, 200, json({ app: 'slide-remote' }))
    if (path === '/api/teacher') return reply(res, 200, json(teacherState()))
    const file = files.get(path)
    reply(res, file ? 200 : 404, file)
  })

  // 노트 글자 수가 한도여도 JSON으로 바꾸면 한 글자가 6바이트까지 늘 수 있다.
  const sockets = new WebSocketServer({ noServer: true, maxPayload: NOTE_MAX * 6 + 10_000 })
  /** PDF를 연 발표 화면. 마지막에 연 것 하나만 넘긴다 */
  let stage: WebSocket | null = null
  const send = (ws: WebSocket, message: StageCommand) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message)) }
  remote.onGo('pdf', (dir) => { if (stage) send(stage, { type: 'go', dir }) })

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {})
    if (req.url !== '/stage' || req.headers.host !== hostOf(req) || req.headers.origin !== `http://${hostOf(req)}`) {
      socket.once('finish', () => socket.destroy())
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      let hadDeck = false
      ws.on('error', () => {})
      ws.on('message', (data) => {
        let m: any
        try { m = JSON.parse(data.toString()) } catch { return }
        if (m?.type === 'start' && ws === stage) return remote.startTimerOnce()
        if (m?.type !== 'deck') return
        const deck = parseDeck(m.deck)
        if (deck && !hadDeck && stage !== ws) {
          if (stage) send(stage, { type: 'replaced' })
          stage = ws
        }
        hadDeck = deck !== null
        if (stage === ws) remote.setDeck('pdf', deck)
      })
      ws.on('close', () => {
        if (stage !== ws) return
        stage = null
        remote.setDeck('pdf', null)
      })
    })
  })
  return { server, dropAll: () => { for (const ws of sockets.clients) ws.terminate() } }
}
