import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5483, strictPort: true },
  preview: { port: 5485, strictPort: true },
  build: { target: 'esnext' },
})
