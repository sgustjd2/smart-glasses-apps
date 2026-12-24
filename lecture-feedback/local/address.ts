// 이 컴퓨터가 와이파이에서 쓰는 주소를 고른다.
import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'

/** lan: 와이파이·유선. virtual: 가상 장치. vpn: VPN이나 통신사 공유 주소. public: 인터넷에 바로 열리는 주소라 쓰지 않는다 */
export type AddressKind = 'lan' | 'virtual' | 'vpn' | 'public'
export type Address = { ip: string; name: string; kind: AddressKind }

const VIRTUAL = /^(utun|tun|tap|bridge|vmnet|docker|veth|ipsec|ppp|virbr)|vEthernet|VirtualBox|VMware|Tailscale|WireGuard|(Local Area Connection|로컬 영역 연결)\*/i
const ORDER: AddressKind[] = ['lan', 'virtual', 'vpn', 'public']

function kindOf(ip: string, name: string): AddressKind {
  const [a, b] = ip.split('.').map(Number)
  if (a === 100 && b >= 64 && b < 128) return 'vpn'
  if (a !== 10 && !(a === 192 && b === 168) && !(a === 172 && b >= 16 && b < 32)) return 'public'
  return VIRTUAL.test(name) ? 'virtual' : 'lan'
}

export function listAddresses(interfaces = networkInterfaces()): Address[] {
  return Object.entries(interfaces)
    .flatMap(([name, all = []]) => all
      .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
      .map((a) => ({ ip: a.address, name, kind: kindOf(a.address, name) })))
    .sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind))
}

/** 쓰던 주소가 남아 있으면 그대로 쓴다. 저절로 고르는 것은 와이파이·유선뿐이다 */
export function pickAddress(all: Address[], current: string | null): string | null {
  return (all.find((a) => a.ip === current && a.kind !== 'public') ?? all.find((a) => a.kind === 'lan'))?.ip ?? null
}

/** 맥은 장치 이름이 en0처럼 나와 알아보기 어렵다. 'Wi-Fi' 같은 이름을 찾아 둔다 */
export function deviceNames(): Map<string, string> {
  if (process.platform !== 'darwin') return new Map()
  try {
    const text = execFileSync('/usr/sbin/networksetup', ['-listallhardwareports'], { encoding: 'utf8', timeout: 5000 })
    return new Map([...text.matchAll(/Hardware Port: (.+)\nDevice: (.+)/g)].map(([, name, device]) => [device, name]))
  } catch {
    return new Map()
  }
}
