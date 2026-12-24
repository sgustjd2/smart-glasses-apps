import { defineConfig } from 'vite'
import { serverUrl } from './scripts/manifest.ts'

export default defineConfig({
  base: './',
  // 다른 앱의 개발 서버와 겹치면 포트를 옮기지 말고 실패한다.
  server: { host: '127.0.0.1', port: 5193, strictPort: true },
  preview: { port: 5194, strictPort: true },
  build: { target: 'esnext' },
  define: { __SERVER_URL__: JSON.stringify(serverUrl) },
})
