import { defineConfig } from 'vite'

export default defineConfig({
  // 폰의 WebView가 파일을 상대 경로로 찾는다.
  base: './',
  // 지하철·버스 앱의 코드를 함께 쓰므로 같은 라이브러리가 두 번 담기지 않게 한다.
  resolve: { dedupe: ['@evenrealities/pretext', '@evenrealities/even_hub_sdk'] },
  // 개발할 때는 `node local/server.ts --demo`를 함께 켠다.
  server: { host: true, port: 5563, strictPort: true, proxy: { '/subway': 'http://localhost:5565', '/bus': 'http://localhost:5565' } },
})
