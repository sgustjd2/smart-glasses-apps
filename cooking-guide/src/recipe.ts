// 붙여넣은 레시피에서 이름, 재료, 조리 단계를 찾는다. 화면과 저장을 모른다.
import { type Duration, findDurations } from './duration.ts'
import { circledNumber, plain } from './text.ts'

export type Step = { text: string; timers: Duration[] }
export type Recipe = {
  title: string
  ingredients: string[]
  steps: Step[]
  /** 재료도 단계도 아니라고 본 줄. 소리 없이 버리지 않고 폰에서 보여 준다 */
  skipped: string[]
}

const INGREDIENTS = /^(?:(?:필수|기본|주|부|선택|메인|요리|준비)\s*)?(?:재료|준비물|양념장?|양념\s*재료|소스|육수|고명|밑간|반죽)(?:\s*재료)?(?:\s*\([^)]*\))?$/
const INGREDIENTS_INLINE = /^((?:필수|주|부|선택)?\s*(?:재료|양념장?|소스))\s*:\s*(.+)$/
const STEPS = /^(?:만드는\s*(?:법|방법|순서|과정)|만들기|(?:조리|요리)\s*(?:법|방법|순서|과정)|순서|방법|과정)(?:\s*\([^)]*\))?$/
const TIPS = /^(?:요리\s*|꿀)?(?:팁|tips?|참고|메모|보관\s*(?:법|방법)?)$/i
const INFO = /^(?:(?:조리|준비|요리|소요|총)\s*시간|분량|난이도|인분|칼로리)\s*:?\s*\S.{0,20}$/
const NUMBERED = [
  /^step\s*\.?\s*(\d{1,2})(?!\d)\s*[.:)]?\s*(.*)$/i,
  /^(\d{1,2})\s*단계\s*[.:)]?\s*(.*)$/,
  /^\((\d{1,2})\)\s*(.*)$/,
  /^(\d{1,2})[.)]\s*(?!\d)(.*)$/,
  /^(\d{1,2})()$/,
]

/** 굵게, 제목 표시, 링크 같은 마크다운 기호를 뺀다 */
const unmark = (line: string) => line
  .replace(/^#{1,6}\s+/, '')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/(\*{1,3}|~~|`+)(\S|\S.*?\S)\1/g, '$2')
  .trim()

const bullet = (line: string) => line.replace(/^(?:[-*+•◦▪‣·●○■□▶]\s*)(?=\S)/, '')
/** [재료], 【재료】, ■ 재료: 를 모두 '재료'로 본다 */
const heading = (line: string) => bullet(line).replace(/^[[<(【「]\s*(.*?)\s*[\]>)】」]\s*:?$/, '$1').replace(/\s*:\s*$/, '').trim()

function numbered(line: string): string | null {
  for (const pattern of NUMBERED) {
    const text = pattern.exec(line)?.[2]
    if (text !== undefined) return text.trim()
  }
  return null
}

export function parseRecipe(raw: string): Recipe {
  const lines = raw.split(/\r\n|[\n\r\u2028\u2029]/).map((line) => {
    // 1️⃣은 번호로 바꾸고, 줄 앞의 장식 이모지는 뗀다.
    const text = line.replace(/(\d)\ufe0f?\u20e3/g, '$1. ').replace(/🔟/gu, '10. ')
      .replace(/^(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]|\s)+/u, '').trim()
    const n = circledNumber(text)
    return unmark(plain(n ? `${n}. ${text.slice(1)}` : text).replace(/\s+/g, ' ').trim())
  }).filter((line) => line && !/^[-=_*~]{3,}$/.test(line))

  const hasStepHeading = lines.some((line) => STEPS.test(heading(line)))
  const hasHeading = hasStepHeading || lines.some((line) => INGREDIENTS.test(heading(line)) || INGREDIENTS_INLINE.test(bullet(line)))
  const ingredients: string[] = []
  const skipped: string[] = []
  const texts: string[] = []
  let title = ''
  let mode: 'head' | 'ingredients' | 'steps' | 'tips' = 'head'
  let counting = false

  // 제목도 번호도 없으면 한 줄을 한 단계로 본다. 첫 줄이 문장이 아니면 요리 이름이다.
  if (!hasHeading && !lines.some((line) => numbered(line) !== null)) {
    if (lines.length > 2 && lines[0].length <= 25 && !/[.!다요]$/.test(lines[0])) title = lines.shift()!
    mode = 'steps'
  }

  for (const line of lines) {
    const name = heading(line)
    if (STEPS.test(name)) { mode = 'steps'; counting = false; continue }
    // 단계를 읽는 중의 '양념' 한 줄은 재료 제목일 수도, 단계일 수도 있다. 번호로 세는 중이면 단계 글로 둔다.
    if (INGREDIENTS.test(name) && !(mode === 'steps' && counting)) {
      mode = 'ingredients'
      if (ingredients.length || !/재료|준비물/.test(name)) ingredients.push(`[${name}]`)
      continue
    }
    if (TIPS.test(name) && mode !== 'head') { mode = 'tips'; continue }
    if (INFO.test(line) && (mode !== 'steps' || !texts.length)) { skipped.push(line); continue }
    const inline = INGREDIENTS_INLINE.exec(bullet(line))
    if (inline && mode !== 'steps') {
      mode = 'ingredients'
      if (!/재료/.test(inline[1])) ingredients.push(`[${inline[1].trim()}]`)
      ingredients.push(inline[2])
      continue
    }

    const text = numbered(line)
    // 단계 제목이 없는 글은 첫 번호부터 단계로 본다. 제목이 있으면 재료에 붙은 번호일 수 있다.
    if (text !== null && !hasStepHeading && mode !== 'steps' && mode !== 'tips') mode = 'steps'
    if (mode === 'head') {
      if (title) skipped.push(line)
      else title = name
    } else if (mode === 'ingredients') ingredients.push(bullet(line))
    else if (mode === 'tips') skipped.push(line)
    else if (text !== null) {
      counting = true
      texts.push(text)
    } else if (counting) texts.push(`${texts.pop()}\n${line}`.trim())
    else texts.push(bullet(line))
  }
  return { title, ingredients, skipped, steps: texts.filter(Boolean).map((text) => ({ text, timers: findDurations(text) })) }
}
