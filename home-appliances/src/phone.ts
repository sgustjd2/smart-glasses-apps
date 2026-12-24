// 폰 화면. 서버 접속 설정만 다룬다.
import { type Config, type ListResult, normalizeUrl } from './api.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const RESULTS = {
  unreachable: '서버에 연결할 수 없습니다. 주소와 서버 상태를 확인하세요.',
  'app-key': '접속 비밀값이 맞지 않습니다.',
  'lg-auth': '서버에는 연결됐지만 LG 토큰을 쓸 수 없습니다.',
  'lg-limit': '서버에는 연결됐지만 LG 호출 한도를 넘었습니다.',
  'lg-down': '서버에는 연결됐지만 LG에서 일부 상태를 읽지 못했습니다.',
}

export function createPhone(saved: Config | null, defaultUrl: string, save: (config: Config) => Promise<boolean>) {
  const url = $<HTMLInputElement>('url')
  const key = $<HTMLInputElement>('key')
  const status = $('status')
  let savedKey = saved?.key ?? ''

  const hint = () => { key.placeholder = savedKey ? '저장됨. 바꿀 때만 입력' : '' }
  const warn = () => {
    const at = normalizeUrl(url.value)
    $('http-note').hidden = !at?.startsWith('http:') || ['localhost', '127.0.0.1'].includes(new URL(at).hostname)
  }
  url.value = saved?.url ?? defaultUrl
  hint()
  warn()
  url.addEventListener('input', warn)

  $<HTMLFormElement>('settings').addEventListener('submit', async (event) => {
    event.preventDefault()
    const at = normalizeUrl(url.value)
    const secret = key.value.trim() || savedKey
    if (!at) { status.textContent = '서버 주소를 확인해 주세요. https 주소 전체를 넣어야 합니다.'; url.focus(); return }
    // 헤더에 넣을 수 없는 글자가 섞이면 연결 오류로 잘못 보인다.
    if (!/^[\x21-\x7e]{32,}$/.test(secret)) { status.textContent = '접속 비밀값은 공백 없는 영문·숫자 32자 이상입니다.'; key.focus(); return }
    status.textContent = '연결을 확인하는 중입니다.'
    const ok = await save({ url: at, key: secret })
    if (!ok) { status.textContent = '저장하지 못했습니다. 다시 눌러 주세요.'; return }
    savedKey = secret
    url.value = at
    key.value = ''
    hint()
  })
  $('app').hidden = false

  return {
    connected(res: ListResult) {
      const problem = res.ok ? res.value.problem : res.problem
      status.textContent = problem ? RESULTS[problem] : `연결됨. 가전 ${res.ok ? (res.value.appliances?.length ?? 0) : 0}개`
    },
  }
}
