import { defineConfig } from 'vite'

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  // 비 알림의 코드를 함께 쓰므로 같은 라이브러리가 두 번 담기지 않게 한다.
  resolve: { dedupe: ['@evenrealities/pretext'] },
  // 개발할 때는 `node local/server.ts --demo`를 함께 켠다.
  server: { host: true, port: 5523, strictPort: true, proxy: { '/api': 'http://localhost:5525', '/relay': 'http://localhost:5525' } },
})
