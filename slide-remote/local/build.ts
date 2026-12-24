// 강의용 폴더(slide-kit)를 만든다. Node.js만 있으면 맥과 윈도우에서 그대로 돈다.
import { chmodSync, copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'

const ROOT = join(import.meta.dirname, '..')
const KIT = join(ROOT, 'slide-kit')
const FILES = join(KIT, 'files')
const PDFJS = join(ROOT, 'node_modules/pdfjs-dist')

process.chdir(ROOT)
rmSync(KIT, { recursive: true, force: true })
mkdirSync(FILES, { recursive: true })

await build({
  configFile: false, base: './', logLevel: 'error',
  build: { target: 'esnext', outDir: join(FILES, 'app'), emptyOutDir: true, chunkSizeWarningLimit: 2000 },
})
await build({
  configFile: false, root: 'local/pages', logLevel: 'error',
  build: {
    target: 'es2023', outDir: join(FILES, 'pages'), emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 4000,
    rolldownOptions: { input: ['local/pages/index.html', 'local/pages/teacher.html'] },
  },
})
// 글꼴이 들어 있지 않은 한글 PDF에는 글자표(cmaps)가 있어야 글자가 나온다.
for (const name of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) cpSync(join(PDFJS, name), join(FILES, 'pdf', name), { recursive: true })

// ws까지 한 파일로 묶어 node_modules 없이 돌게 한다.
await build({
  configFile: false, logLevel: 'error', publicDir: false, ssr: { noExternal: true },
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
copyFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), join(KIT, 'THIRD_PARTY_NOTICES.md'))
