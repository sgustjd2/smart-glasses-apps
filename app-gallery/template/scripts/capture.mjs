// 켜 둔 시뮬레이터의 안경 화면을 glasses.png(576×288)로 저장한다. 먼저 npm run simulate를 켜 둔다.
import { writeFileSync } from 'node:fs'

const response = await fetch('http://127.0.0.1:9898/api/screenshot/glasses').catch(() => null)
if (!response?.ok) {
  console.error('시뮬레이터에 연결하지 못했습니다. 다른 터미널에서 npm run dev와 npm run simulate를 켜 주세요.')
  process.exit(1)
}
writeFileSync('glasses.png', Buffer.from(await response.arrayBuffer()))
console.log('glasses.png를 저장했습니다.')
