// 내 컴퓨터에서 도는 서버. 앱 화면과 대여소 정보를 한 주소에서 준다. 인증키는 이 컴퓨터에만 있다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { demoFetch } from './demo.ts'
import { createRelay } from './relay.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(relay: ReturnType<typeof createRelay>, key: string, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    try {
      if (url.startsWith('/relay/')) {
        const answer = await relay(new Request(`http://relay${url.slice(6)}`, { method: req.method }), key)
        res.writeHead(answer.status, Object.fromEntries(answer.headers))
        return res.end(await answer.text())
      }
      const path = normalize(decodeURIComponent(url.split('?')[0]))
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
export function askKey(name: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  return new Promise((done) => {
    rl.question(`${name}를 붙여넣고 Enter를 누르세요(화면에 보이지 않습니다): `, (answer) => { rl.close(); console.log(); done(answer.trim()) })
    ;(rl as unknown as { _writeToOutput(): void })._writeToOutput = () => {}
  })
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5445)
  const key = demo ? 'demo' : process.env.SEOUL_OPEN_KEY || process.env.SEOUL_SUBWAY_API_KEY || (process.stdin.isTTY ? await askKey('서울 열린데이터광장 인증키') : '')
  if (!key) {
    console.error('인증키가 없습니다. 가상 데이터로 보려면 --demo를 붙이세요.')
    process.exit(1)
  }
  createApp(createRelay(demo ? demoFetch : undefined), key).listen(port, '127.0.0.1', () => {
    console.log(`자전거 대여소 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`)
  })
}
