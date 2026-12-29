import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  resolve: { dedupe: ['@evenrealities/pretext', '@evenrealities/even_hub_sdk'] },
  build: { target: 'esnext' },
  server: { host: true, port: 5583, strictPort: true },
})
