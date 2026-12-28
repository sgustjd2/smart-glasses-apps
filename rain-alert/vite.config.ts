import { defineConfig } from 'vite'
import { demoFetch } from './local/demo.ts'
import { createRelay } from './local/relay.ts'

// DEMO=1이면 가상 예보를, 아니면 실제 예보를 받는다. 인증키는 필요 없다.
const relay = createRelay(process.env.DEMO ? demoFetch : undefined)

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  server: { host: true, port: 5453, strictPort: true },
  plugins: [{
    name: 'relay',
    configureServer(server) {
      server.middlewares.use('/relay', async (req, res) => {
        const answer = await relay(new Request(`http://relay${req.url}`, { method: req.method }))
        res.writeHead(answer.status, Object.fromEntries(answer.headers))
        res.end(await answer.text())
      })
    },
  }],
})
