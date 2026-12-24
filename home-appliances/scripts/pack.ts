import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { manifest, serverUrl } from './manifest.ts'

const FILE = 'app.generated.json'
writeFileSync(FILE, JSON.stringify(manifest, null, 2))
console.log(`허용한 서버 주소: ${serverUrl}`)
execFileSync('evenhub', ['pack', FILE, 'dist', '--sdk-ver', '0.0.16', '-o', 'home-appliances.ehpk'], { stdio: 'inherit' })
