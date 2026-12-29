// 안경 화면. 길 두 개는 그림으로, 고른 표시는 글로만 둔다. 고를 때 그림을 다시 보내지 않기 위해서다.
import type { Box, Layout, Pic } from '../../subway-arrival/src/scene.ts'
import { CLUES, type Clue, FLOORS, type Game, isOver, isWon, MAX } from './game.ts'

/** 조작이 없으면 화면을 치워 앞을 가리지 않는다 */
export const HIDE_MS = 60_000
export type View = { layout: Layout; plain: Layout }

export const dots = (light: number) => '●'.repeat(light) + '○'.repeat(MAX - light)

type Op = Pic['ops'][number]
const wave = (y: number): Op[] => [0, 1, 2, 3].map((i) => ['line', 80 + i * 30, y + (i % 2 ? -8 : 8), 110 + i * 30, y + (i % 2 ? 8 : -8), 4])
/** 단서마다 선으로 그린 그림. 면을 채우지 않아 앞이 덜 가린다 */
const ICONS: Op[][] = [
  [...wave(48), ...wave(72), ...wave(96)],
  [['line', 70, 50, 180, 50, 4], ['arc', 180, 38, 12, 0.75, 1.5, 4], ['line', 90, 74, 210, 74, 4], ['line', 70, 98, 160, 98, 4], ['arc', 160, 110, 12, 0, 0.75, 4]],
  [['circle', 92, 74, 7], ['circle', 140, 74, 7], ['circle', 188, 74, 7]],
]
/** 동굴 입구 모양의 테두리와 단서 */
const pathPic = (clue: Clue, x: number): Pic => ({
  x, y: 48, w: 280, h: 144,
  ops: [['line', 43, 142, 43, 76, 3], ['arc', 140, 100, 100, 0.79, 1.21, 3], ['line', 237, 76, 237, 142, 3], ...ICONS[clue]],
})

const box = (y: number, text: string, color = 4, x = 8, w = 560, h = 35): Box => ({ x, y, w, h, text, color })

function screen(key: string, boxes: Box[], pics: Pic[] = [], plain: Box[] = boxes): View {
  return { layout: { key, boxes, pics }, plain: { key: `${key}|text`, boxes: plain } }
}

export function glassesView(game: Game | null, hidden: boolean): View {
  if (hidden) return screen('hidden', [box(4, '누르면 이어서', 2)])
  if (!game) return screen('title', [box(4, '불빛 동굴', 2), box(98, '불빛이 다하기 전에 8층을 내려가세요'), box(148, '누르면 시작', 2)])
  if (isOver(game)) {
    const won = isWon(game)
    return screen('end', [box(4, won ? '탈출 성공' : '불빛이 꺼졌습니다', 4), box(98, game.last, 2), box(139, won ? `${game.turns}번 만에 · 남은 불빛 ${game.light}칸` : `${game.floor}층까지 내려갔습니다`), box(214, '누르면 다시 하기', 2)])
  }
  const title = box(4, `${game.floor + 1}층 / ${FLOORS}층 · 불빛 ${dots(game.light)}`, 2)
  const labels = game.paths.map((clue, i) => box(200, `${game.pick === i ? '> ' : '   '}${CLUES[clue].name}`, game.pick === i ? 4 : 2, 8 + i * 288, 272))
  const note = box(250, game.last || '밀어서 고르고, 눌러서 들어갑니다', 2)
  // 그림을 못 보낼 때는 글만으로 끝까지 할 수 있게 길 이름을 가운데에 둔다.
  return screen(`room|${game.turns}`, [title, ...labels, note], game.paths.map((c, i) => pathPic(c, 4 + i * 288)), [title, ...labels.map((b) => ({ ...b, y: 120 })), note])
}
