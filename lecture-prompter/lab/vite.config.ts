// 측정 전용 서버. 앱 빌드에는 들어가지 않는다.
import { writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
export default defineConfig({
  root: new URL('..', import.meta.url).pathname,
  server: { port: 5199, strictPort: true, hmr: false },
  plugins: [{
    name: 'lab-results',
    configureServer(s) {
      s.middlewares.use('/__lab', (req, res) => {
        let b = ''
        req.on('data', d => (b += d))
        req.on('end', () => {
          const name = new URL(req.url!, 'http://x').searchParams.get('name')!.replace(/[^\w.-]/g, '')
          writeFileSync(new URL(`./out/${name}.json`, import.meta.url), b)
          console.log('[lab]', name, b.length)
          res.end('ok')
        })
      })
    },
  }],
})
