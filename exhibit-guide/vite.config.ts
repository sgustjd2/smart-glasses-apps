import { defineConfig } from 'vite'

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  server: { host: true, port: 5393, strictPort: true },
})
