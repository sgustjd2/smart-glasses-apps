import { defineConfig } from 'vite'
import { demoFetch } from './local/demo.ts'
import { createApp } from './local/server.ts'
import { createYoutube } from './local/youtube.ts'

// YOUTUBE_API_KEY 환경변수가 있으면 실제 유튜브에, 없으면 가상 방송에 연결한다.
const key = process.env.YOUTUBE_API_KEY

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  server: { host: '127.0.0.1', port: 5383, strictPort: true },
  plugins: [{
    name: 'chat',
    configureServer(server) {
      const app = createApp(createYoutube(key ?? 'demo', key ? undefined : demoFetch))
      server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? app.emit('request', req, res) : next()))
    },
  }],
})
