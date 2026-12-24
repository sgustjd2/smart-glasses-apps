import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 5173은 옆 폴더의 강의 프롬프터가 쓴다. 겹치면 다른 포트로 옮기지 말고 실패한다.
  server: { host: true, port: 5183, strictPort: true },
  preview: { port: 5184, strictPort: true },
  build: { target: 'esnext' },
})
