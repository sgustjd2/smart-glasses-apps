// PPTX에서 슬라이드마다 제목과 발표자 노트를 꺼내 PDF 쪽에 맞춘다. 파일은 이 브라우저 밖으로 나가지 않는다.
import { strFromU8, unzipSync } from 'fflate'

export type SlideText = { title: string; note: string; hidden: boolean }

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export function readPptx(bytes: Uint8Array): SlideText[] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: (f) => /^ppt\/(presentation\.xml|_rels\/|slides\/|notesSlides\/).*(xml|rels)$/.test(f.name) || f.name === 'ppt/presentation.xml' })
  } catch {
    throw new Error('PPTX 파일을 열 수 없습니다. 암호가 걸려 있거나 옛 형식(.ppt)이면 PPTX로 다시 저장하세요.')
  }
  if (!files['ppt/presentation.xml']) throw new Error('파워포인트(PPTX) 파일이 아닙니다.')
  const xml = (path: string) => new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml')
  const rels = (path: string) => {
    const cut = path.lastIndexOf('/') + 1
    const file = `${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`
    if (!files[file]) return []
    return Array.from(xml(file).getElementsByTagName('Relationship'), (r) => ({
      id: r.getAttribute('Id'),
      type: r.getAttribute('Type') ?? '',
      path: new URL(r.getAttribute('Target') ?? '', `file:///${path}`).pathname.slice(1),
    }))
  }
  /** 정해진 자리(제목, 노트 본문)에 든 글 */
  const textIn = (doc: Document, kinds: string[]) => Array.from(doc.getElementsByTagNameNS(P, 'sp'))
    .filter((shape) => kinds.includes(shape.getElementsByTagNameNS(P, 'ph')[0]?.getAttribute('type') ?? ''))
    .flatMap((shape) => Array.from(shape.getElementsByTagNameNS(A, 'p'), (p) =>
      Array.from(p.getElementsByTagNameNS(A, '*'), (n) => (n.localName === 't' ? n.textContent : n.localName === 'br' ? '\n' : '')).join('')))
    .join('\n').trim()

  const slides = rels('ppt/presentation.xml')
  return Array.from(xml('ppt/presentation.xml').getElementsByTagNameNS(P, 'sldId'), (id) => {
    const path = slides.find((r) => r.id === id.getAttributeNS(R, 'id'))?.path
    if (!path || !files[path]) return { title: '', note: '', hidden: false }
    const slide = xml(path)
    const note = rels(path).find((r) => r.type.endsWith('/notesSlide'))?.path
    return {
      title: textIn(slide, ['title', 'ctrTitle']).replace(/\s+/g, ' '),
      note: note && files[note] ? textIn(xml(note), ['body']) : '',
      hidden: ['0', 'false'].includes(slide.documentElement.getAttribute('show') ?? ''),
    }
  })
}

/** PDF 쪽 수와 정확히 맞을 때만 짝을 짓는다. 숨긴 슬라이드는 PDF에 들어갈 수도, 빠질 수도 있어 둘 다 맞춰 본다 */
export function matchPages(slides: SlideText[], pages: number): SlideText[] | null {
  if (slides.length === pages) return slides
  const visible = slides.filter((s) => !s.hidden)
  return visible.length === pages ? visible : null
}
