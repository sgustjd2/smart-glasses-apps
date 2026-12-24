// 시험용 PDF와 PPTX를 만든다. PDF에는 글꼴을 넣지 않는다(글자표가 빠지면 한글이 사라지는 경우를 본다).
import { strToU8, zipSync } from 'fflate'

const utf16 = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')

export function makePdf(pages: { title: string; body: string }[], width = 960, height = 540): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type0 /BaseFont /HYGoThic-Medium /Encoding /UniKS-UTF16-H /DescendantFonts [4 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYGoThic-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 1 >> /FontDescriptor 5 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HYGoThic-Medium /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>',
  ]
  pages.forEach(({ title, body }, i) => {
    const text = `BT /F1 48 Tf 60 420 Td <${utf16(title)}> Tj ET BT /F1 26 Tf 60 340 Td <${utf16(body)}> Tj ET`
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${7 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`)
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objects.map((body, i) => {
    const start = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return start
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${`${n}`.padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return strToU8(out)
}

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const shape = (type: string, text: string) => `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:txBody>${text.split('\n').map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`
const relsOf = (list: [string, string, string][]) => strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`)

export function makePptx(slides: { title: string; note?: string; hidden?: boolean }[]): Uint8Array {
  // 파일 번호와 실제 순서를 다르게 해, 관계 파일을 따라가는지 본다.
  const no = (i: number) => slides.length - i
  const files: Record<string, Uint8Array> = {
    'ppt/presentation.xml': strToU8(`<p:presentation ${NS}><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': relsOf(slides.map((_, i) => [`rId${i + 1}`, 'slide', `slides/slide${no(i)}.xml`])),
  }
  slides.forEach((s, i) => {
    files[`ppt/slides/slide${no(i)}.xml`] = strToU8(`<p:sld ${NS}${s.hidden ? ' show="0"' : ''}>${shape('title', s.title)}${shape('body', '본문')}</p:sld>`)
    if (s.note === undefined) return
    files[`ppt/slides/_rels/slide${no(i)}.xml.rels`] = relsOf([['rId1', 'notesSlide', `../notesSlides/notesSlide${i + 1}.xml`]])
    files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = strToU8(`<p:notes ${NS}>${shape('sldNum', '7')}${shape('body', s.note)}</p:notes>`)
  })
  return zipSync(files)
}
