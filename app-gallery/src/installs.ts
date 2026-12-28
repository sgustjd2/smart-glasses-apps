import type { App, InstallKind } from './types.ts'

export const INSTALLS: Record<InstallKind, { name: string; condition: string; short: string }> = {
  hub: { name: 'Even Hub에서 설치하기', condition: '폰의 Even 앱에서 바로', short: '바로 설치' },
  beta: { name: '초대받아 설치하기', condition: '컴퓨터 없이 · 초대 필요', short: '초대 필요' },
  kit: { name: '내 컴퓨터에서 켜기', condition: '켜 둘 컴퓨터 필요', short: '컴퓨터 필요' },
  laptop: { name: '노트북에서 켜기', condition: '노트북과 같은 와이파이 필요', short: '노트북 필요' },
  self: { name: '개발자가 직접 설치하기', condition: '개발 지식 필요', short: '개발자용' },
  qr: { name: 'QR로 바로 열어 보기', condition: '개발자 모드 필요', short: 'QR로 열기' },
}

/** 기본으로 보일 방법. QR은 화면이 뒤로 가면 꺼질 수 있어 앞세우지 않는다. */
export const defaultInstall = (app: App) => app.installs.find((install) => install.kind !== 'qr') ?? app.installs[0]
