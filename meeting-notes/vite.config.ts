import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 다른 앱과 겹치면 포트를 옮기지 말고 실패한다. 목록은 npm start로 켠 서버에서 받는다.
  server: { host: true, port: 5363, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5365' } },
  build: { target: 'esnext' },
})
