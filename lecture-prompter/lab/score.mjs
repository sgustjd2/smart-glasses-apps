// 글자 오류율과 문장 끝 지연 계산: node lab/score.mjs <결과.json> <시나리오...>
import { readFileSync } from 'fs'
const [f, ...names] = process.argv.slice(2)
const meta = JSON.parse(readFileSync('.models/audio/meta.json')); const o = JSON.parse(readFileSync(f))
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const cer = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c } return p[b.length] / a.length }
for (const n of names.length ? names : Object.keys(o.scenarios ?? { x: 1 })) {
  const ev = o.scenarios ? o.scenarios[n] : o.events; const segs = meta.scenarios[n].segments
  if (!ev?.length) { console.log(n, '인식 결과 없음'); continue }
  const lat = segs.map((s, i) => { const lim = segs[i + 1]?.start + 0.35 || 1e9; const e = ev.filter(e => e.t > s.end - 0.5 && e.t < Math.max(lim, s.end + 0.75)).at(-1); return e ? e.t - s.end : null }).filter(x => x !== null).sort((a, b) => a - b)
  console.log(n, 'CER', (cer(norm(segs.map(s => s.text).join('')), norm(ev.at(-1).text)) * 100).toFixed(1) + '%', '문장끝→마지막 글자 중앙값', lat[lat.length >> 1]?.toFixed(2), '최대', lat.at(-1)?.toFixed(2)); console.log('  ', ev.at(-1).text)
}
