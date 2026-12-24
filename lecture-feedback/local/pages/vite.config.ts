// 노트북 전용 화면. Cloudflare에 올리는 dist-web에는 넣지 않는다.
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'local/pages',
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: { input: ['local/pages/index.html', 'local/pages/teacher.html'] },
  },
})
