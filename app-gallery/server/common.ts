export type User = { id: number; login: string }

export const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })
export const fail = (status: number, message: string) => json({ error: message }, status)
export const done = () => new Response(null, { status: 204, headers: HEADERS })

export const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const random = (size = 32) => base64url(crypto.getRandomValues(new Uint8Array(size)))
export const sha256 = async (text: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
export const now = () => Math.floor(Date.now() / 1000)

/** 화면에 이유를 보여 줄 오류 */
export class ApiError extends Error {
  status: number
  field?: string
  constructor(status: number, message: string, field?: string) {
    super(message)
    this.status = status
    this.field = field
  }
}
