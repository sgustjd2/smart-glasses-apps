// PowerShell 흉내. 명령 한 줄에 base64 JSON 한 줄로 답한다. 3장짜리이고 2번째 장에 애니메이션이 하나 있다.
import { createInterface } from 'node:readline'
const slides = ['표지', '본론', '정리']
let at = 0, click = 0, seen = 0
const mode = process.argv[2]
for await (const line of createInterface({ input: process.stdin })) {
  seen++
  if (mode === 'die' && seen > 2) process.exit(1)
  if (line === 'next') { if (at === 1 && click === 0) click = 1; else if (at < 2) { at++; click = 0 } else process.exit(9) }
  if (line === 'prev' && at > 0) { at--; click = 0 }
  const answer = mode === 'none' ? { show: false } : mode === 'busy' && seen === 2 ? { error: true } : {
    show: true, index: at + 1, total: 3, last: at === 2, title: slides[at], note: `노트 ${at + 1}\r둘째 줄\v셋째`, nextTitle: slides[at + 1] ?? '',
  }
  console.log(Buffer.from(JSON.stringify(answer)).toString('base64'))
}
