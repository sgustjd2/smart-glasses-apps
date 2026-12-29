// 폰 화면. 안경이 없어도 버튼으로 끝까지 할 수 있다.
import { CLUES, FLOORS, type Game, isOver, isWon, MAX } from './game.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

export function createPhone(host: { start(): void; choose(pick: 0 | 1): void }) {
  $('start').addEventListener('click', () => host.start())
  for (const i of [0, 1] as const) $(`path-${i}`).addEventListener('click', () => host.choose(i))
  $('app').hidden = false
  return {
    render(game: Game | null) {
      const playing = !!game && !isOver(game)
      $('paths').hidden = !playing
      $('start').hidden = playing
      setText('start', game ? '다시 하기' : '시작')
      setText('where', !game ? '불빛 동굴' : playing ? `${game.floor + 1}층 / ${FLOORS}층` : isWon(game) ? '탈출 성공' : '불빛이 꺼졌습니다')
      setText('light', game ? `불빛 ${game.light}/${MAX}` : '')
      setText('last', !game ? '불빛이 다하기 전에 8층을 내려가세요.' : game.last)
      if (playing) for (const i of [0, 1] as const) setText(`path-${i}`, CLUES[game.paths[i]].name)
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 처음부터 시작합니다.')
    },
  }
}
