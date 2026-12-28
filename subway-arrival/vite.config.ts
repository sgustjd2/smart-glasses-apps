import { defineConfig } from 'vite'
import { demoFetch } from './local/demo.ts'
import { createRelay } from './local/relay.ts'

// SEOUL_SUBWAY_KEY 환경변수가 있으면 실제 서버에, 없으면 가상 데이터에 연결한다.
const key = process.env.SEOUL_SUBWAY_KEY || process.env.SEOUL_SUBWAY_API_KEY
const relay = createRelay(key ? undefined : demoFetch)

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  server: { host: true, port: 5433, strictPort: true },
  plugins: [{
    name: 'relay',
    configureServer(server) {
      server.middlewares.use('/relay', async (req, res) => {
        const answer = await relay(new Request(`http://relay${req.url}`, { method: req.method }), key ?? 'demo')
        res.writeHead(answer.status, Object.fromEntries(answer.headers))
        res.end(await answer.text())
      })
    },
  }],
})
