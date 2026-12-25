// 각자의 Tailscale로 폰에서 열 주소를 만든다. 사람이 누른 앱만 열고, 다른 데 쓰는 주소는 건드리지 않는다.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export type Run = (args: string[]) => Promise<string>
/** host 이 컴퓨터의 Tailscale 이름. problem이 있으면 아직 쓸 수 없다 */
export type Net = { host: string; problem: string; web: Record<string, string>; open: string[] }

const PLACES = [process.env.TAILSCALE_BIN, 'tailscale', '/usr/local/bin/tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe']
export const run: Run = async (args) => {
  for (const bin of PLACES) {
    if (!bin) continue
    try {
      return (await promisify(execFile)(bin, args, { timeout: 20_000, windowsHide: true })).stdout
    } catch (error) {
      const e = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string }
      if (e.code === 'ENOENT') continue
      throw new Error(`${e.stdout ?? ''}${e.stderr ?? ''}`.trim() || 'Tailscale이 답하지 않습니다')
    }
  }
  throw new Error('없음')
}

export async function look(tailscale: Run = run): Promise<Net> {
  const none = { host: '', web: {}, open: [] }
  let status
  try { status = JSON.parse(await tailscale(['status', '--json'])) } catch (error) {
    return { ...none, problem: (error as Error).message === '없음' ? 'Tailscale을 설치하고 로그인하세요.' : 'Tailscale 앱을 켜고 로그인하세요.' }
  }
  if (status.BackendState !== 'Running') return { ...none, problem: 'Tailscale 앱을 켜고 로그인하세요.' }
  const host = String(status.Self?.DNSName ?? '').replace(/\.$/, '')
  if (!host || !status.CertDomains?.length) return { ...none, problem: 'Tailscale 관리 화면의 DNS에서 MagicDNS와 HTTPS Certificates를 켜세요.' }
  let serve
  try { serve = JSON.parse((await tailscale(['serve', 'status', '--json'])) || '{}') } catch { return { ...none, problem: 'Tailscale 주소를 읽지 못했습니다. 새로 고치세요.' } }
  const web: Record<string, string> = {}
  for (const [name, site] of Object.entries(serve.Web ?? {})) web[name.split(':').at(-1)!] = (site as { Handlers?: Record<string, { Proxy?: string }> }).Handlers?.['/']?.Proxy ?? '다른 것'
  // 다른 프로그램이 켜 둔 동안만 쓰는 주소도 비어 있지 않다.
  for (const site of Object.values(serve.Foreground ?? {})) for (const name of Object.keys((site as { Web?: object }).Web ?? {})) web[name.split(':').at(-1)!] = '다른 것'
  return { host, problem: '', web, open: Object.entries(serve.AllowFunnel ?? {}).filter(([, on]) => on).map(([name]) => name.split(':').at(-1)!) }
}

/** ours 이 앱의 주소, free 비어 있음, other 다른 데 쓰는 주소, public 인터넷에 공개된 주소 */
export function stateOf(net: Net, https: number, port: number): 'ours' | 'free' | 'other' | 'public' {
  if (net.open.includes(String(https))) return 'public'
  const target = net.web[https]
  return target === undefined ? 'free' : target === `http://127.0.0.1:${port}` ? 'ours' : 'other'
}
export async function connect(https: number, port: number, tailscale: Run = run): Promise<string> {
  const net = await look(tailscale)
  if (net.problem) return net.problem
  const state = stateOf(net, https, port)
  if (state === 'ours') return ''
  if (state !== 'free') return `주소 ${https}번을 이미 다른 프로그램이 씁니다.`
  try { await tailscale(['serve', '--bg', `--https=${https}`, String(port)]); return '' } catch (error) { return `주소를 만들지 못했습니다. ${(error as Error).message.slice(0, 300)}` }
}
export async function disconnect(https: number, port: number, tailscale: Run = run): Promise<string> {
  const net = await look(tailscale)
  if (net.problem) return net.problem
  if (stateOf(net, https, port) !== 'ours') return ''
  try { await tailscale(['serve', `--https=${https}`, 'off']); return '' } catch { return '주소를 닫지 못했습니다.' }
}
