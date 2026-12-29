// 안내 화면의 서버. 이 컴퓨터의 브라우저에서만 쓴다.
import { createServer, type IncomingMessage } from 'node:http'
import type { App, Need } from './apps.ts'
import { page, type Row } from './page.ts'
import type { Net } from './tailscale.ts'

type Host = {
  rows(): Row[]
  look(): Promise<Net>
  needs(): Promise<Partial<Record<Need, string>>>
  connect(app: App): Promise<string>
  disconnect(app: App): Promise<string>
  setKey(app: App, key: string): Promise<void>
}

/** 다른 웹사이트가 이 화면의 버튼을 대신 누르지 못하게 한다 */
export function isLocal(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  if (!/^(?:localhost|127\.0\.0\.1):\d+$/.test(host)) return false
  return req.method === 'GET' || req.headers.origin === `http://${host}`
}
async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  let text = ''
  for await (const chunk of req) if (text.length < 10_000) text += chunk
  return new URLSearchParams(text)
}

export function createHome(host: Host) {
  let message = ''
  return createServer(async (req, res) => {
    try {
      if (!isLocal(req)) return res.writeHead(403).end()
      if (req.method === 'POST') {
        const form = await readForm(req)
        const app = host.rows().find((r) => r.app.id === form.get('id'))?.app
        if (req.url === '/key' && app) await host.setKey(app, form.get('key')?.trim() ?? '')
        else if (req.url === '/connect' && app) message = await host.connect(app)
        else if (req.url === '/disconnect' && app) message = await host.disconnect(app)
        else return res.writeHead(404).end()
        // 주소를 만들었거나 키를 넣었으면 그 앱의 QR 자리로, 알릴 것이 있으면 맨 위로 보낸다.
        return res.writeHead(303, { Location: req.url !== '/disconnect' && app && !message ? `/#${app.id}` : '/' }).end()
      }
      if (req.url !== '/') return res.writeHead(404).end()
      const [net, needs] = await Promise.all([host.look(), host.needs()])
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" }).end(page(host.rows(), net, needs, message))
      message = ''
    } catch (error) {
      console.error('안내 화면 오류:', (error as Error).message)
      res.headersSent || res.writeHead(500).end()
    }
  })
}
