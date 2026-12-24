import { defineConfig } from 'vite'
export default defineConfig({
  base: './', build: { target: 'esnext', outDir: '.models/lab', emptyOutDir: true }, worker: { format: 'es' }, publicDir: false,
  plugins: [{ name: 'lab', transformIndexHtml: { order: 'pre', handler: (h) => h.replace('/src/main.ts', '/lab/app.ts') } }],
})
