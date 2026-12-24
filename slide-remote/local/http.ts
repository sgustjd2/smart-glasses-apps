// 두 서버가 함께 쓰는 것. 파일은 켤 때 한 번 읽고, 그 목록에 있는 주소만 내보낸다.
import { readdirSync, readFileSync } from 'node:fs'
import type { Server, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'

export type File = { type: string; body: Buffer | string }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream', '.icc': 'application/vnd.iccprofile', '.ttf': 'font/ttf',
}

/** 폴더 하나에 든 파일을 주소와 함께 담는다. 위에 적은 종류만 담고 안쪽 폴더는 보지 않는다 */
export function filesIn(dir: string, prefix: string): [string, File][] {
  return readdirSync(dir)
    .filter((name) => extname(name) !== '.html' && extname(name) in TYPES)
    .map((name) => [`${prefix}/${name}`, fileOf(join(dir, name))])
}
export const fileOf = (path: string): File => ({ type: TYPES[extname(path)], body: readFileSync(path) })

const HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
/** 발표 화면과 강사 화면. pdf.js가 글꼴과 그림을 풀 때 WebAssembly, blob, data를 쓴다 */
export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; "
  + "connect-src 'self' ws:; font-src 'self' data: blob:; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

export function reply(res: ServerResponse, status: number, file: File = { type: 'text/plain', body: '' }, csp = true): void {
  res.writeHead(status, {
    ...HEADERS, 'Content-Type': file.type, 'Content-Length': Buffer.byteLength(file.body),
    ...(csp && { 'Content-Security-Policy': CSP }),
  })
  res.end(file.body)
}
export const json = (value: unknown): File => ({ type: 'application/json', body: JSON.stringify(value) })

/**
 * 다른 프로그램이 쓰거나 운영체제가 막아 둔 포트면 다음 번호로 넘어가고, 모두 안 되면 빈 포트를 쓴다.
 * 윈도우는 Hyper-V 같은 기능이 포트 묶음을 미리 잡아 두기도 한다(EACCES).
 */
export async function listen(server: Server, host: string, port: number, tries: number): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen({ host, port: i < tries ? port + i : 0, exclusive: true }, () => {
          server.off('error', reject)
          // 켜진 뒤의 오류로 강의가 끊기지 않게 한다.
          server.on('error', () => {})
          resolve()
        })
      })
      return (server.address() as { port: number }).port
    } catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '') || i >= tries) throw error
    }
  }
}

export function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve())
    server.closeAllConnections()
  })
}
