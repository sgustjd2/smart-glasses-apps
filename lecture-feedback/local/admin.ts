// 이 노트북에서만 열리는 서버(127.0.0.1). 강의실 화면과 강사 전용 화면을 내보낸다.
import { createServer } from 'node:http'
import { join } from 'node:path'
import type { Address } from './address.ts'
import { assetsOf, type File, fileOf, json, reply } from './http.ts'

/** 강의실 화면이 받는 것. 비밀 주소가 들어가면 안 된다 */
export type ClassState = { app: 'lecture-feedback'; studentUrl: string | null; code: string | null }
/** 강사 전용 화면이 받는 것 */
export type TeacherState = ClassState & {
  appUrl: string | null
  ip: string | null
  addresses: Address[]
  /** 강의방을 연 뒤에 주소가 바뀌었다. 모두 새 QR을 찍어야 한다 */
  moved: boolean
  hosts: number
  students: number
  phoneAt: number | null
  firewallOn: boolean
  /** 잠자기 방지가 켜져 있는지 */
  awake: boolean
  windows: boolean
}

type Options = { dist: string; classState(): ClassState; teacherState(): TeacherState; choose(ip: string): Promise<boolean> }

export function createAdmin({ dist, classState, teacherState, choose }: Options) {
  const files = new Map<string, File>([
    ['/', fileOf(join(dist, 'pages/index.html'))],
    ['/teacher', fileOf(join(dist, 'pages/teacher.html'))],
    ...assetsOf(join(dist, 'pages'), ''),
  ])
  return createServer((req, res) => {
    const path = req.url ?? ''
    // 다른 웹사이트가 이름을 127.0.0.1로 바꿔치기해 비밀 주소를 읽는 것을 막는다.
    const host = `127.0.0.1:${req.socket.localPort}`
    if (req.headers.host !== host) return reply(res, 403)
    const choice = /^\/api\/address\/([\d.]+)$/.exec(path)
    if (choice) {
      if (req.method !== 'POST') return reply(res, 405)
      if (req.headers.origin !== `http://${host}`) return reply(res, 403)
      return void choose(choice[1]).then((ok) => reply(res, ok ? 204 : 409), () => reply(res, 500))
    }
    if (req.method !== 'GET') return reply(res, 405)
    if (path === '/api/class') return reply(res, 200, json(classState()))
    if (path === '/api/teacher') return reply(res, 200, json(teacherState()))
    const file = files.get(path)
    reply(res, file ? 200 : 404, file)
  })
}
