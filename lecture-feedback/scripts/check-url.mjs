// 포장 전에 앱에 든 서버 주소가 app.json의 whitelist와 같은지, 시험용 주소가 섞이지 않았는지 본다.
import { readdirSync, readFileSync } from 'node:fs'

const [allowed] = JSON.parse(readFileSync('app.json', 'utf8')).permissions.find((p) => p.name === 'network').whitelist
const code = readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('\n')
const fail = (message) => { console.error(message); process.exit(1) }

if (!code.includes(allowed)) fail(`앱 안에 ${allowed}가 없습니다. src/server-url.ts와 app.json을 맞추세요.`)
if (/localhost|127\.0\.0\.1|:5224/.test(code)) fail('시험용 주소가 앱에 들어 있습니다.')
if (allowed.endsWith('.example.com')) console.warn('주의: 서버 주소가 임시 값입니다. 이 파일은 실제로 접속할 수 없습니다.')
