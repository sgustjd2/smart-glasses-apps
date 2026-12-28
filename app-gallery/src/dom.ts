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

/** 목록의 작은 그림. 그림을 줄이면 글자가 흐리고 잘려, 화면의 글 첫 두 줄을 또렷하게 적는다. 이름 옆이라 읽어 주지 않는다. */
export function peek({ screen: { text } }: Pick<Entry, 'screen'>): HTMLElement {
  return el('div', { className: 'peek', ariaHidden: 'true' }, ...text.split('\n').slice(0, 2).map((line) => el('span', {}, line)))
}
