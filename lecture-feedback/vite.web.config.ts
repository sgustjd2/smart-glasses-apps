// 수강생 웹 화면. 결과는 서버(wrangler)가 그대로 내보낸다.
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  build: {
    outDir: '../dist-web',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rolldownOptions: { input: ['web/index.html', 'web/qr.html'] },
  },
})
