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

/** 별점. 채운 별이 점수다. */
export const starRow = (count: number) =>
  el('span', { className: 'stars', role: 'img', ariaLabel: `5점 만점에 ${count}점` }, ...[1, 2, 3, 4, 5].map((n) => el('i', { className: n <= count ? 'on' : '' })))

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
