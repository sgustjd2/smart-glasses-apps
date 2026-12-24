import qrcode from 'qrcode-generator'

const SVG = 'http://www.w3.org/2000/svg'
/** QR 둘레의 빈칸. 규격이 정한 최소값이 4칸이다 */
const QUIET = 4

export function qrSvg(text: string, label: string): SVGSVGElement {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`
  }
  const svg = document.createElementNS(SVG, 'svg')
  const size = n + QUIET * 2
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label, class: 'qr' })) {
    svg.setAttribute(k, v)
  }
  // 어두운 화면에서도 읽히도록 바탕은 항상 희게 둔다.
  const back = document.createElementNS(SVG, 'rect')
  for (const [k, v] of Object.entries({ width: size, height: size, fill: '#fff' })) back.setAttribute(k, `${v}`)
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', d)
  path.setAttribute('fill', '#000')
  path.setAttribute('shape-rendering', 'crispEdges')
  svg.append(back, path)
  return svg
}
