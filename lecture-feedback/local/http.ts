// 두 서버가 함께 쓰는 것. 파일은 켤 때 한 번 읽고, 그 목록에 있는 주소만 내보낸다.
import { readdirSync, readFileSync } from 'node:fs'
import type { Server, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'

export type File = { type: string; body: Buffer | string }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
}

/** dist 폴더의 assets 안 js·css만 담는다. 화면(html)은 부르는 쪽에서 이름을 적어 넣는다 */
export function assetsOf(dir: string, prefix: string): [string, File][] {
  return readdirSync(join(dir, 'assets'))
    .filter((name) => ['.js', '.css'].includes(extname(name)))
    .map((name) => [`${prefix}/assets/${name}`, fileOf(join(dir, 'assets', name))])
}
export const fileOf = (path: string): File => ({ type: TYPES[extname(path)], body: readFileSync(path) })

const HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' ws:; img-src 'self' data:; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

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
