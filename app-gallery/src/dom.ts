import type { Entry } from './catalog.ts'

/** 요소를 만든다. 글은 모두 글자 그대로 들어간다. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter((child) => child !== undefined && child !== false))
  return node
}

export const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!

/** 주소의 값을 바꾼다. 빈 값은 지우고, 적지 않은 값과 #은 그대로 둔다. */
export function setParams(values: Record<string, string>) {
  const url = new URL(location.href)
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value)
    else url.searchParams.delete(name)
  }
  history.replaceState(null, '', url)
}

// 정수 배율일 때만 픽셀을 또렷하게 그린다.
const sizes = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const scale = contentRect.width / Number((target as HTMLElement).dataset.w)
    target.classList.toggle('pixelated', scale > 0 && Math.abs(scale - Math.round(scale)) < 0.005)
  }
})

/** 안경 화면에서 글자가 있는 부분만 보여 준다. 배율은 style.css의 .lens가 정한다. */
export function lens({ screen: { text, crop }, glassesImage }: Pick<Entry, 'screen' | 'glassesImage'>): HTMLElement {
  const image = el('img', { src: glassesImage, alt: text })
  image.style.cssText = `width:${(576 / crop.w) * 100}%;left:${(-crop.x / crop.w) * 100}%;top:${(-crop.y / crop.h) * 100}%`
  const view = el('div', { className: 'lens-view' }, image)
  view.dataset.w = String(crop.w)
  view.style.setProperty('--w', String(crop.w))
  view.style.setProperty('--h', String(crop.h))
  sizes.observe(view)
  const box = el('div', { className: 'lens' }, view)
  image.onerror = () => {
    sizes.unobserve(view)
    box.replaceChildren(el('p', { className: 'lens-text' }, text))
  }
  return box
}

/** 문장이 화면 끝까지 이어지는 앱. 두 단으로 나눈 화면은 자르면 한쪽이 사라져 넣지 않는다. */
const LONG_LINES = ['lecture-prompter', 'slide-remote', 'cooking-guide', 'live-chat']

/** 작은 그림용. 글줄이 긴 화면은 왼쪽 위만 크게 보여 주고 오른쪽을 흐리게 끊는다. */
export function peek(app: Pick<Entry, 'id' | 'maker' | 'screen' | 'glassesImage'>): HTMLElement {
  const { text, crop } = app.screen
  // 다른 사람이 올린 앱이 같은 이름이어도 자르지 않는다.
  if (app.maker !== undefined || !LONG_LINES.includes(app.id)) return lens(app)
  const box = lens({ glassesImage: app.glassesImage, screen: { text, crop: { ...crop, w: 280, h: Math.min(crop.h, 150) } } })
  box.classList.add('cut')
  return box
}
