// 내 서버 주소를 넣어 설치 파일을 만든다. 주소는 저장소에 남기지 않는다.
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'

const input = process.argv[2] ?? ''
const origin = URL.canParse(input) ? new URL(input).origin : ''
if (!origin.startsWith('https://')) {
  console.error('https로 시작하는 내 서버 주소를 적어 주세요. 예: npm run pack -- https://내주소')
  process.exit(1)
}
const run = (args: string[]) => execFileSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, VITE_SERVER: origin } })
const app = JSON.parse(readFileSync('app.json', 'utf8'))
app.permissions[0].whitelist = [origin]
writeFileSync('app.local.json', JSON.stringify(app, null, 2))
try {
  run(['vite', 'build', '--outDir', 'dist-pack'])
  run(['evenhub', 'pack', 'app.local.json', 'dist-pack', '--sdk-ver', '0.0.16', '-o', 'bus-arrival.ehpk'])
} finally {
  rmSync('app.local.json')
}
