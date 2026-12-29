// 폰 화면. 듣기를 누르고, 들은 말을 다시 읽는다.
import type { Caption, Phase } from './caption.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
const clock = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}

export function createPhone(host: { tap(): void; clear(): void }) {
  $('listen').addEventListener('click', () => host.tap())
  $('clear').addEventListener('click', () => host.clear())
  $('app').hidden = false
  let shown: Caption[] | undefined
  return {
    render(phase: Phase, captions: Caption[]) {
      setText('listen', phase.name === 'listen' ? '그만 듣고 글로' : '듣기')
      $<HTMLButtonElement>('listen').disabled = phase.name === 'hear'
      setText('status', phase.name === 'listen' ? '안경 마이크로 듣고 있습니다.' : phase.name === 'hear' ? '글로 바꾸는 중입니다.' : phase.name === 'note' ? phase.text : '')
      $('empty').hidden = captions.length > 0
      $('clear').hidden = !captions.length
      $('list').hidden = !captions.length
      if (captions === shown) return
      shown = captions
      $('list').replaceChildren(...captions.map((c) => make('li', 'item', make('div', 'item-main', make('div', 'sub num', clock(c.at)), make('div', '', c.text)))))
    },
  }
}
