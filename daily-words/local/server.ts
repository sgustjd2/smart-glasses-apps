// 내 컴퓨터에서 도는 서버. 앱 화면을 주고 단어를 만든다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { createApi, isOurs } from './api.ts'
import { makeWords } from './make.ts'
import { askOllama } from './ollama.ts'
import { createStore } from './store.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(api: ReturnType<typeof createApi>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    if (url.startsWith('/api/')) return api(req, res).catch((error) => { console.error('요청 처리 실패', error.code ?? error.message); res.headersSent || res.writeHead(500).end() })
    if (!isOurs(req)) return res.writeHead(403).end()
    try {
      const path = normalize(decodeURIComponent(url.split('?')[0]))
      const file = join(dist, path === '/' ? 'index.html' : path)
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 5375)
  const store = createStore(process.env.WORDS_FILE ?? join(homedir(), '.even-g2', 'words.json'), (lang, turn, known) => makeWords(askOllama, lang, turn, known))
  createApp(createApi(store)).listen(port, '127.0.0.1', () => console.log(`오늘의 단어 서버가 켜졌습니다: http://localhost:${port}`))
}
