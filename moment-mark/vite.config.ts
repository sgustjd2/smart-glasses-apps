import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5603, strictPort: true },
  preview: { port: 5605, strictPort: true },
  build: { target: 'esnext' },
})
