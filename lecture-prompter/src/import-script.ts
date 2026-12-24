// 파일에서 대본 글을 꺼낸다. 파일은 폰 밖으로 나가지 않는다.
import { strFromU8, unzipSync } from 'fflate'

export async function readScriptFile(file: File): Promise<string> {
  const ext = file.name.toLowerCase().split('.').pop()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const text =
    ext === 'pptx' ? readPptxNotes(bytes)
    : ext === 'pdf' ? await (await import('./pdf')).readPdf(bytes)
    : ext === 'md' ? stripMarkdown(decodeText(bytes))
    : ext === 'txt' ? decodeText(bytes)
    : null
  if (text === null) throw new Error('txt, md, pptx, pdf 파일만 읽을 수 있습니다')
  if (!text.trim()) throw new Error('파일에서 글을 찾지 못했습니다')
  return text.trim()
}

/** UTF-8이 아니면 윈도우 메모장의 옛 한글 형식(EUC-KR)으로 읽는다. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

/** Notion에서 내보낸 Markdown의 기호를 지운다. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/^\s*(```.*|---+|\*\*\*+)\s*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+]( \[[ xX]\])?)\s+/gm, '')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
}

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

/** 발표자 노트를 슬라이드 순서대로 꺼낸다. */
export function readPptxNotes(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: f => /^ppt\/(presentation\.xml|_rels\/|slides\/|notesSlides\/).*/.test(f.name) && !/\.(png|jpe?g|emf|wmf)$/i.test(f.name) })
  const xml = (path: string) => new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml')
  // 관계 파일에서 id와 종류로 다른 파일의 경로를 찾는다.
  const rels = (path: string) => {
    const cut = path.lastIndexOf('/') + 1
    const file = `${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`
    if (!files[file]) return []
    return Array.from(xml(file).getElementsByTagName('Relationship'), r => ({
      id: r.getAttribute('Id'),
      type: r.getAttribute('Type') ?? '',
      path: new URL(r.getAttribute('Target') ?? '', `file:///${path}`).pathname.slice(1),
    }))
  }
  if (!files['ppt/presentation.xml']) throw new Error('PowerPoint 파일이 아닙니다')
  const slides = rels('ppt/presentation.xml')
  const notes: string[] = []
  for (const id of Array.from(xml('ppt/presentation.xml').getElementsByTagNameNS(P, 'sldId'))) {
    const slide = slides.find(r => r.id === id.getAttributeNS(R, 'id'))
    const note = slide && rels(slide.path).find(r => r.type.endsWith('/notesSlide'))
    if (!note || !files[note.path]) continue
    for (const shape of Array.from(xml(note.path).getElementsByTagNameNS(P, 'sp'))) {
      if (shape.getElementsByTagNameNS(P, 'ph')[0]?.getAttribute('type') !== 'body') continue
      const lines = Array.from(shape.getElementsByTagNameNS(A, 'p'), p =>
        Array.from(p.getElementsByTagNameNS(A, 't'), t => t.textContent).join(''),
      )
      notes.push(lines.join('\n').trim())
    }
  }
  const text = notes.filter(Boolean).join('\n\n')
  if (!text) throw new Error('발표자 노트가 없습니다. 노트에 대본을 적은 파일을 골라 주세요')
  return text
}
