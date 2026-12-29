// 나눠 줄 폴더(my-glasses-apps)를 만든다. Node.js만 있으면 맥과 윈도우에서 켜진다.
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { APPS } from './apps.ts'
import { STYLES } from './page.ts'

const HERE = join(import.meta.dirname, '..')
const REPO = join(HERE, '..')
const KIT = join(HERE, 'my-glasses-apps')
const FILES = join(KIT, 'files')
process.chdir(HERE)
rmSync(KIT, { recursive: true, force: true })
mkdirSync(FILES, { recursive: true })

const notices: string[] = []
for (const { id, name } of APPS) {
  const dir = join(REPO, id)
  if (!existsSync(join(dir, 'node_modules'))) throw new Error(`${id} 폴더에서 npm install을 먼저 실행하세요`)
  execFileSync('npm', ['run', 'build'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' })
  cpSync(join(dir, 'dist'), join(FILES, 'web', id), { recursive: true })
  notices.push(`<!-- ${name} -->\n${readFileSync(join(dir, 'THIRD_PARTY_NOTICES.md'), 'utf8').trim()}`)
}
// 앱마다 혼자 켜는 코드가 있다. 한 파일로 묶을 때는 실행되지 않게 끈다.
await build({
  configFile: false, logLevel: 'error', publicDir: false, ssr: { noExternal: true }, define: { 'import.meta.main': 'false' },
  build: { ssr: 'local/start.ts', outDir: FILES, emptyOutDir: false, target: 'node24', minify: false, rolldownOptions: { output: { entryFileNames: 'server.mjs' } } },
})
notices.push('## qrcode-generator\n\nCopyright (c) 2009 Kazuhiko Arase. [MIT](http://www.opensource.org/licenses/mit-license.php). "QR Code"는 DENSO WAVE의 등록상표입니다.')
writeFileSync(join(KIT, 'THIRD_PARTY_NOTICES.md'), notices.join('\n\n'))

const source = (name: string) => join(HERE, 'local/kit', name)
// 줄 끝은 맥이 LF, 윈도우 명령 파일이 CRLF여야 한다.
writeFileSync(join(KIT, 'start-mac.command'), readFileSync(source('start-mac.command'), 'utf8').replaceAll('\r', ''))
chmodSync(join(KIT, 'start-mac.command'), 0o755)
writeFileSync(join(KIT, 'start-windows.cmd'), readFileSync(source('start-windows.cmd'), 'utf8').replace(/\r?\n/g, '\r\n'))
for (const name of ['no-node.txt', 'stopped.txt']) copyFileSync(source(name), join(FILES, name))
// 안내 화면이 읽는 모양 파일
for (const name of STYLES) copyFileSync(join(HERE, 'local', name), join(FILES, name))
// 저장소 안의 링크는 받은 폴더에서 열리지 않으므로 글만 남긴다.
writeFileSync(join(KIT, 'README.md'), readFileSync(join(HERE, 'README.md'), 'utf8').split('\n## 개발자')[0].replace(/\[([^\]]+)\]\(\.\.[^)]*\)/g, '$1'))

// 만든 사람의 경로나 Tailscale 주소가 섞이면 나눠 주지 않는다.
const { globSync } = await import('node:fs')
for (const file of globSync('**/*.{js,mjs,html,css,md,json,txt,command,cmd}', { cwd: KIT })) {
  const text = readFileSync(join(KIT, file), 'utf8')
  if (text.includes(homedir()) || /[a-z0-9-]+\.tail[a-z0-9]+\.ts\.net/.test(text) || text.includes(`/${userInfo().username}/`)) throw new Error(`${file}에 만든 사람의 정보가 있습니다`)
}
console.log('my-glasses-apps 폴더를 만들었습니다.')
