import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5473, strictPort: true },
  preview: { port: 5475, strictPort: true },
  build: { target: 'esnext' },
})
