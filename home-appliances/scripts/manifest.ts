// app.json의 서버 주소를 SERVER_URL로 바꾼다. 개인 주소를 저장소에 남기지 않기 위해서다.
import { readFileSync } from 'node:fs'
import { normalizeUrl } from '../src/api.ts'

export const manifest = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'))
const whitelist = manifest.permissions[0].whitelist
const { SERVER_URL } = process.env
if (SERVER_URL) {
  const url = normalizeUrl(SERVER_URL)
  if (!url) throw new Error('SERVER_URL은 https://로 시작하는 서버 주소여야 합니다.')
  whitelist[0] = url
}
export const serverUrl: string = whitelist[0]
