// PDF 읽기 도구. PDF를 고를 때만 불러온다.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

// 옛 한글 PDF에 필요한 글자표만 앱에 넣는다.
const cmaps = import.meta.glob<string>(
  '/node_modules/pdfjs-dist/cmaps/{KSC,KSCms,KSCpc,UniKS,Adobe-Korea1}-*.bcmap',
  { query: '?url', import: 'default', eager: true },
)

class KoreanDataFactory {
  async fetch({ filename }: { filename: string }) {
    const url = cmaps[`/node_modules/pdfjs-dist/cmaps/${filename}`]
    if (!url) throw new Error(`없는 글자표: ${filename}`)
    return new Uint8Array(await (await fetch(url)).arrayBuffer())
  }
}

export async function readPdf(data: Uint8Array): Promise<string> {
  const task = getDocument({ data, BinaryDataFactory: KoreanDataFactory, useWorkerFetch: false })
  const pdf = await task.promise
  const pages: string[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    // getTextContent()는 사파리 일부 버전에 없는 ReadableStream 반복을 쓰므로 직접 읽는다.
    const reader = (await pdf.getPage(n)).streamTextContent().getReader()
    let page = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      for (const item of value.items) {
        if (!('str' in item)) continue
        page += item.str
        // PDF의 줄바꿈은 종이 폭 때문이다. 문장이 끝난 곳에서만 줄을 바꾼다.
        if (item.hasEOL) page += /[.?!:]\s*$/.test(page) ? '\n' : ' '
      }
    }
    pages.push(page.trim())
  }
  await task.destroy()
  const text = pages.filter(Boolean).join('\n\n')
  if (!text) throw new Error('글자가 없는 PDF입니다. 그림으로 스캔한 파일은 읽을 수 없습니다')
  return text
}
