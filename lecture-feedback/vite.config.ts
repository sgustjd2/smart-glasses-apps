import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 다른 앱과 겹치면 포트를 옮기지 말고 실패한다.
  // 와이파이에는 열지 않는다. 폰으로 볼 때는 노트북 서버(local/)를 쓴다.
  server: { host: '127.0.0.1', port: 5223, strictPort: true },
  build: { target: 'esnext' },
})
