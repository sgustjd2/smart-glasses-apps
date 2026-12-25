// 내 컴퓨터에서 도는 서버. 앱 화면과 채팅을 한 주소에서 준다. 유튜브 키는 이 컴퓨터에만 있다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { readWho } from '../src/chat.ts'
import { demoFetch } from './demo.ts'
import { createYoutube } from './youtube.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(chat: ReturnType<typeof createYoutube>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local')
    if (url.pathname === '/api/chat') {
      // 다른 웹사이트가 내 하루 한도를 쓰지 못하게 한다.
      const site = req.headers['sec-fetch-site']
      if (req.method !== 'GET' || (site && site !== 'same-origin' && site !== 'none')) return res.writeHead(403).end()
      const who = readWho(url.searchParams.get('who') ?? '')
      if (!who) return res.writeHead(400).end()
      const answer = await chat(who, url.searchParams.get('id') ?? '', Number(url.searchParams.get('after')) || 0, url.searchParams.has('hurry'))
      return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(answer))
    }
    try {
      const path = normalize(decodeURIComponent(url.pathname))
      const file = join(dist, path === sep ? 'index.html' : path)
      if (!file.startsWith(dist + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
}

/** 화면에 보이지 않게 받는다. 어디에도 저장하지 않는다 */
function askKey(): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  return new Promise((done) => {
    rl.question('유튜브 API 키를 붙여넣고 Enter를 누르세요(화면에 보이지 않습니다): ', (answer) => { rl.close(); console.log(); done(answer.trim()) })
    ;(rl as unknown as { _writeToOutput(): void })._writeToOutput = () => {}
  })
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5385)
  const key = demo ? 'demo' : process.env.YOUTUBE_API_KEY || (process.stdin.isTTY ? await askKey() : '')
  if (!key) {
    console.error('유튜브 API 키가 없습니다. 가상 방송으로 보려면 --demo를 붙이세요.')
    process.exit(1)
  }
  createApp(createYoutube(key, demo ? demoFetch : undefined)).listen(port, '127.0.0.1', () => {
    console.log(`방송 채팅 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 방송)' : ''}`)
  })
}
