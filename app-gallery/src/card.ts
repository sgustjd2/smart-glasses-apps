// 앱 카드 하나: 아이콘, 이름, 소개, 그 아래 안경 화면 미리보기. 첫 화면과 상세의 비슷한 앱이 같이 쓴다.
import type { Entry } from './catalog.ts'
import { el } from './dom.ts'
import { appIcon } from './icons.ts'
import { defaultInstall, INSTALLS } from './installs.ts'

export function appCard(app: Entry, ...more: (Node | false)[]) {
  // 밝은 바탕에 글자만 어둡게 그린다. 검은 안경 화면이 줄지어 서면 목록이 어지럽다.
  const image = el('img', { src: app.glassesImage, alt: '', loading: 'lazy', width: 576, height: 288 })
  const thumb = el('div', { className: 'thumb' }, image)
  image.onerror = () => thumb.remove()
  return el(
    'a',
    { href: `app?id=${encodeURIComponent(app.id)}` },
    el(
      'div',
      { className: 'head' },
      appIcon(app),
      el(
        'div',
        {},
        el('h2', {}, app.name),
        el('p', { className: 'summary' }, app.summary),
        el('p', { className: 'small' }, INSTALLS[defaultInstall(app).kind].short, el('span', { className: 'status' }, ` · ${app.status}`)),
        ...more.filter((node) => node !== false),
      ),
    ),
    thumb,
  )
}
