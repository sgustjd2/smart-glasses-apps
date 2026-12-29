import { defineConfig } from 'vite'

// base가 './'여야 설치 파일과 GitHub Pages의 하위 주소에서 화면이 뜬다.
export default defineConfig({
  base: './',
  server: { host: true, port: 5173, strictPort: true },
  build: { target: 'esnext' },
})
