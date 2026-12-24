// PDF를 열고 그린다.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function openPdf(data: Uint8Array) {
  const task = getDocument({
    data, cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', iccUrl: '/pdf/iccs/',
  })
  let pdf: PDFDocumentProxy
  try {
    pdf = await task.promise
  } catch (error) {
    void task.destroy()
    throw new Error((error as Error).name === 'PasswordException' ? '암호가 걸린 PDF입니다. 암호를 풀어 다시 저장하세요.'
      : 'PDF를 열 수 없습니다. 파일이 망가졌거나 PDF가 아닙니다.')
  }
  return {
    pages: pdf.numPages,
    /** 정해진 크기 안에 꽉 차게 그린다(실제 화소) */
    async draw(n: number, width: number, height: number): Promise<HTMLCanvasElement> {
      const page = await pdf.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(width / base.width, height / base.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      await page.render({ canvas, viewport }).promise
      return canvas
    },
    /** 가장 큰 글자로 적힌 첫 글을 제목으로 본다 */
    async title(n: number): Promise<string> {
      const reader = (await pdf.getPage(n)).streamTextContent().getReader()
      const items: { str: string; height: number }[] = []
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        for (const item of value.items) if ('str' in item && item.str.trim()) items.push(item)
      }
      const top = Math.max(...items.map((i) => i.height))
      const from = items.findIndex((i) => i.height > top * 0.95)
      if (from < 0) return ''
      const rest = items.slice(from)
      const end = rest.findIndex((i) => i.height <= top * 0.95)
      return rest.slice(0, end < 0 ? undefined : end).map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim()
    },
    close: () => void task.destroy(),
  }
}
export type Pdf = Awaited<ReturnType<typeof openPdf>>
