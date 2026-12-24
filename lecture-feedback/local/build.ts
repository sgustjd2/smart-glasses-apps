// 강의용 폴더(lecture-kit)를 만든다. Node.js만 있으면 맥과 윈도우에서 그대로 돈다. 질문은 들어가지 않는다.
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'

const ROOT = join(import.meta.dirname, '..')
const KIT = join(ROOT, 'lecture-kit')
const FILES = join(KIT, 'files')

process.chdir(ROOT)
rmSync(KIT, { recursive: true, force: true })
mkdirSync(FILES, { recursive: true })

const screens = (configFile: string, name: string, mode?: string) =>
  build({ configFile, mode, logLevel: 'error', build: { outDir: join(FILES, name), emptyOutDir: true } })
await screens('vite.web.config.ts', 'web')
await screens('vite.config.ts', 'app', 'laptop')
await screens('local/pages/vite.config.ts', 'pages')

// ws까지 한 파일로 묶어 node_modules 없이 돌게 한다.
await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'local/start.ts', outDir: FILES, emptyOutDir: false, target: 'node24', minify: false,
    rolldownOptions: { output: { entryFileNames: 'server.mjs' } },
  },
})

const source = (name: string) => join(ROOT, 'local/kit', name)
// 줄 끝은 맥이 LF, 윈도우 명령 파일이 CRLF여야 한다. 어느 쪽에서 만들어도 같게 한다.
writeFileSync(join(KIT, 'start-mac.command'), readFileSync(source('start-mac.command'), 'utf8').replaceAll('\r', ''))
chmodSync(join(KIT, 'start-mac.command'), 0o755)
writeFileSync(join(KIT, 'start-windows.cmd'), readFileSync(source('start-windows.cmd'), 'utf8').replace(/\r?\n/g, '\r\n'))
for (const name of ['no-node.txt', 'stopped.txt']) copyFileSync(source(name), join(FILES, name))
copyFileSync(join(ROOT, 'node_modules/ws/LICENSE'), join(FILES, 'LICENSE-ws.txt'))
