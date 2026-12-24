import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5213, strictPort: true },
  preview: { host: '127.0.0.1', port: 5214, strictPort: true },
  build: { target: 'esnext' },
})
