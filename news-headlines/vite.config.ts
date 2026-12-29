import { defineConfig } from 'vite'

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  // 개발할 때는 `node local/server.ts --demo`를 함께 켠다.
  server: { host: true, port: 5553, strictPort: true, proxy: { '/api': 'http://localhost:5555' } },
})
