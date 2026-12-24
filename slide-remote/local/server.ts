// 노트북 서버를 켜고 끈다. 와이파이용과 노트북 전용을 따로 연다.
import { randomBytes } from 'node:crypto'
import type { Server } from 'node:http'
import { type Address, listAddresses, pickAddress } from './address.ts'
import { createAdmin } from './admin.ts'
import { closeServer, listen } from './http.ts'
import { createLan } from './lan.ts'
import { createPowerPoint, type PowerPointCommand } from './powerpoint.ts'
import { createRemote } from './remote.ts'

type Options = {
  dist: string
  lanPort: number
  adminPort: number
  /** 파워포인트와 이야기할 프로그램. 윈도우가 아니면 null */
  powerpoint?: PowerPointCommand | null
  firewallOn?: boolean
  isAwake?(): boolean
  addresses?(): Address[]
  /** 발표 중에 쓰던 주소가 사라졌을 때 다른 주소로 옮기기 전에 기다리는 시간 */
  graceMs?: number
  /** 시험용 */
  isOwn?(ip: string): boolean
}

export async function startLaptop({ dist, lanPort, adminPort, powerpoint = null, firewallOn = false, isAwake = () => false, addresses = listAddresses, graceMs = 15_000, isOwn }: Options) {
  const key = randomBytes(16).toString('hex')
  let phoneAt: number | null = null
  let server: Server | null = null
  let ip: string | null = null
  let port = lanPort

  const remote = createRemote(() => lan.broadcast(remote.state()))
  const lan = createLan({ dist, key, remote, isOwn, onPhone: () => { phoneAt = Date.now() } })
  const ppt = createPowerPoint(powerpoint, (deck) => remote.setDeck('ppt', deck))
  remote.onGo('ppt', ppt.go)
  const origin = () => (server ? `http://${ip}:${port}` : null)

  async function useAddress(next: string | null): Promise<void> {
    if (next === ip && server) return
    if (server) {
      const old = server
      server = null
      lan.dropAll()
      await closeServer(old)
    }
    ip = next
    phoneAt = null
    if (!next) return
    const created = lan.createLanServer()
    // 같은 번호를 먼저 써야 와이파이가 잠깐 끊겼다 돌아와도 안경 앱이 저절로 다시 이어진다.
    port = await listen(created, next, port, 10)
    server = created
  }
  // 주소를 바꾸는 일이 겹치지 않게 한 줄로 세운다.
  let queue: Promise<unknown> = Promise.resolve()
  function change(pick: () => string | null): Promise<void> {
    const run = queue.then(() => useAddress(pick()))
    queue = run.catch(() => {})
    return run
  }

  /** 쓰기로 한 주소. 와이파이가 끊겨 지금은 없을 수도 있다 */
  let wanted: string | null = null
  let missingSince = 0
  function findAddress(): string | null {
    const next = pickAddress(addresses(), wanted)
    if (next !== wanted && wanted) {
      missingSince ||= Date.now()
      if (Date.now() - missingSince < graceMs) return null
    }
    missingSince = 0
    wanted = next ?? wanted
    return next
  }

  const admin = createAdmin({
    dist,
    remote,
    teacherState() {
      const base = origin()
      const { deck } = remote.state()
      return {
        appUrl: base && `${base}/t/${key}/`, ip: server && ip, addresses: addresses(), glasses: lan.connected(), phoneAt,
        source: remote.source(), slide: deck && `${deck.index}/${deck.total}`, powerpoint: ppt.status(), ...remote.info(),
        firewallOn, awake: isAwake(), windows: process.platform === 'win32',
      }
    },
    async choose(next) {
      if (!addresses().some((a) => a.ip === next && a.kind !== 'public')) return false
      await change(() => (wanted = next))
      return true
    },
  })

  const adminUrl = `http://127.0.0.1:${await listen(admin.server, '127.0.0.1', adminPort, adminPort ? 10 : 1)}`
  // 와이파이에 못 붙어도 켜 둔다. 강사 화면이 이유를 알려 주고, 아래에서 계속 다시 해 본다.
  const checkAddress = () => change(findAddress).catch(() => {})
  await checkAddress()

  const timers = [setInterval(checkAddress, 3000), setInterval(lan.sweep, 20_000)]
  return {
    adminUrl,
    key,
    origin,
    checkAddress,
    async stop() {
      timers.forEach(clearInterval)
      ppt.stop()
      await queue
      lan.dropAll()
      admin.dropAll()
      await Promise.all([admin.server, server].map((s) => s && closeServer(s)))
    },
  }
}
