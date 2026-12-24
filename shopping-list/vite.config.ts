import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 다른 앱과 겹치면 포트를 옮기지 말고 실패한다.
  server: { host: true, port: 5293, strictPort: true },
  build: { target: 'esnext' },
  worker: { format: 'es' },
})
