// 규칙. 불빛이 다하기 전에 8층을 내려간다. 길의 단서를 보고 둘 중 하나를 고른다.
export const FLOORS = 8
export const START = 6
export const MAX = 6
/** 물소리 길에서 샘을 찾을 확률. 찾으면 GAIN칸 채우고, 아니면 젖어서 SPLASH칸 더 잃는다 */
export const WATER = 0.5
export const GAIN = 3
export const SPLASH = 1
/** 바람 길이 지름길일 확률. 아니면 GUST칸 더 잃는다 */
export const WIND = 0.6
export const GUST = 1

export const CLUES = [
  { name: '물소리', means: '절반은 샘이라 불빛을 3칸 채우고, 아니면 젖어서 1칸 더 잃습니다' },
  { name: '바람', means: '열에 여섯은 두 층을 내려가고, 아니면 1칸 더 잃습니다' },
  { name: '고요함', means: '아무 일도 없이 한 층을 내려갑니다' },
]
export type Clue = 0 | 1 | 2
export type Game = { floor: number; light: number; paths: [Clue, Clue]; pick: 0 | 1; last: string; turns: number }

/** 서로 다른 단서 둘 */
function pathsOf(random: () => number): [Clue, Clue] {
  const a = Math.floor(random() * 3)
  const b = (a + 1 + Math.floor(random() * 2)) % 3
  return [a as Clue, b as Clue]
}

export const newGame = (random: () => number): Game => ({ floor: 0, light: START, paths: pathsOf(random), pick: 0, last: '', turns: 0 })
export const isWon = (g: Game) => g.floor >= FLOORS
export const isOver = (g: Game) => isWon(g) || g.light <= 0

/** 고른 길로 들어간다. 한 번 갈 때마다 불빛이 1칸 준다 */
export function enter(g: Game, random: () => number): Game {
  if (isOver(g)) return g
  const clue = g.paths[g.pick]
  let light = g.light - 1
  let step = 1
  let last = '조용히 내려왔습니다'
  if (clue === 0) {
    if (random() < WATER) { light = Math.min(MAX, light + GAIN); last = `샘을 찾았습니다. 불빛 +${GAIN}` }
    else { light -= SPLASH; last = `발이 젖었습니다. 불빛 -${SPLASH} 더` }
  } else if (clue === 1) {
    if (random() < WIND) { step = 2; last = '지름길! 두 층 내려왔습니다' }
    else { light -= GUST; last = `거센 바람. 불빛 -${GUST} 더` }
  }
  return { floor: Math.min(FLOORS, g.floor + step), light: Math.max(0, light), paths: pathsOf(random), pick: 0, last, turns: g.turns + 1 }
}

/** 저장한 것이 이 규칙에 맞을 때만 이어 한다 */
export function parseGame(raw: string): Game | null {
  try {
    const g = JSON.parse(raw) as Game
    const count = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max
    const clue = (c: unknown) => count(c, 2)
    return count(g.floor, FLOORS) && count(g.light, MAX) && count(g.turns, 99) && count(g.pick, 1) && g.paths?.length === 2 && g.paths.every(clue) && typeof g.last === 'string' ? g : null
  } catch { return null }
}
