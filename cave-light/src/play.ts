// 조작을 게임에 옮긴다. 치운 화면에서의 첫 조작은 다시 보이기만 한다.
import { enter, type Game, isOver, newGame } from './game.ts'
import { HIDE_MS } from './view.ts'

export function createPlay(deps: { random: () => number; now: () => number; changed: (game: Game | null) => void }, saved: Game | null = null) {
  let game = saved
  let touchedAt = deps.now()
  const hidden = () => deps.now() - touchedAt >= HIDE_MS

  /** 치워져 있었으면 다시 보이기만 하고 false */
  function touch() {
    const was = hidden()
    touchedAt = deps.now()
    if (was) deps.changed(game)
    return !was
  }
  function set(next: Game) { game = next; deps.changed(game) }

  return {
    get game() { return game },
    hidden,
    tap() {
      if (!touch()) return
      set(!game || isOver(game) ? newGame(deps.random) : enter(game, deps.random))
    },
    swipe(pick: 0 | 1) {
      if (touch() && game && !isOver(game)) set({ ...game, pick })
    },
    /** 폰의 버튼. 고르고 바로 들어간다. 화면을 보고 누르므로 치움과 상관없다 */
    choose(pick: 0 | 1) {
      touchedAt = deps.now()
      if (game && !isOver(game)) set(enter({ ...game, pick }, deps.random))
    },
    restart() { touchedAt = deps.now(); set(newGame(deps.random)) },
  }
}
