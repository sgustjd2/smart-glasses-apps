import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5593, strictPort: true },
  preview: { port: 5595, strictPort: true },
  build: { target: 'esnext' },
})
