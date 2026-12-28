import { defineConfig } from 'vite'
import { createApp } from './local/server.ts'
import { demoAgents } from './local/demo.ts'
import { createHub } from './local/hub.ts'

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  server: { host: '127.0.0.1', port: 5413, strictPort: true },
  plugins: [{
    name: 'hub',
    configureServer(server) {
      // 화면을 만들 때는 항상 가상 에이전트를 쓴다.
      const app = createApp(createHub(demoAgents()), '')
      server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? app.emit('request', req, res) : next()))
    },
  }],
})
