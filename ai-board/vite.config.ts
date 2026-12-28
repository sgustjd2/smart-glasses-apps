import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 개발할 때 /api는 npm start로 켠 서버(5515)에 넘긴다.
  server: { host: true, port: 5513, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5515' } },
  build: { target: 'esnext' },
})
