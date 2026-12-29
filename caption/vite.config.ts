import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  resolve: { dedupe: ['@evenrealities/pretext', '@evenrealities/even_hub_sdk'] },
  // 개발할 때 /api는 `node local/server.ts --demo`(5575)에 넘긴다.
  server: { host: true, port: 5573, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:5575', changeOrigin: false } } },
})
