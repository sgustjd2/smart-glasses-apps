import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 옆 폴더의 앱들이 5173, 5183, 5193, 5203을 쓴다. 겹치면 다른 포트로 옮기지 말고 실패한다.
  server: { host: '127.0.0.1', port: 5213, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5403' } },
  preview: { host: '127.0.0.1', port: 5214, strictPort: true },
  build: { target: 'esnext' },
})
