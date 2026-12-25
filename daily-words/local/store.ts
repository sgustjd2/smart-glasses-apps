// 만든 단어를 이 컴퓨터의 파일에 두고, 앱이 가진 것이 적어지면 미리 만들어 둔다.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Lang, Word } from '../src/words.ts'

/** 언어마다 앱에 아직 보내지 않은 단어를 이만큼 만들어 둔다 */
const STOCK = 10
/** 새 단어가 나오지 않는 묶음이 이만큼 이어지면 쉰다 */
const TRIES = 4
const REST_MS = 30 * 60_000

/** words 만든 단어 모두, turn 언어마다 몇 번째 묶음인지 */
type Saved = { words: Word[]; turn: Record<Lang, number> }
export type Make = (lang: Lang, turn: number, known: Set<string>) => Promise<Word[]>

export function createStore(file: string, make: Make, now = Date.now) {
  let saved: Saved = { words: [], turn: { ja: 0, en: 0 } }
  try { saved = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  function save() {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(`${file}.new`, JSON.stringify(saved), { mode: 0o600 })
    renameSync(`${file}.new`, file)
  }

  let work: Promise<void> | null = null
  const restUntil: Record<Lang, number> = { ja: 0, en: 0 }
  const left = (lang: Lang, had: Set<string>) => saved.words.filter((w) => w.lang === lang && !had.has(w.id)).length
  /** 단어를 만들어야 하는 언어. 적게 남은 것부터 */
  const lack = (langs: Lang[], had: Set<string>): Lang | undefined => langs.filter((lang) => now() >= restUntil[lang] && left(lang, had) < STOCK).sort((a, b) => left(a, had) - left(b, had))[0]
  async function fill(langs: Lang[], had: Set<string>) {
    let empty = 0
    for (let lang = lack(langs, had); lang; lang = lack(langs, had)) {
      let made: Word[] = []
      try { made = await make(lang, saved.turn[lang], new Set(saved.words.map((w) => w.id))) } catch (error) {
        console.error('단어 만들기 실패:', (error as Error).message)
        restUntil[lang] = now() + 60_000
        continue
      }
      saved = { words: [...saved.words, ...made], turn: { ...saved.turn, [lang]: saved.turn[lang] + 1 } }
      save()
      empty = made.length ? 0 : empty + 1
      if (empty >= TRIES) { restUntil[lang] = now() + REST_MS; empty = 0 }
    }
  }
  return {
    /** had 앱에 이미 있는 단어의 id. 언어마다 want개까지 새 단어를 주고, 모자라면 뒤에서 만든다 */
    take(langs: Lang[], had: Set<string>, want: number): { words: Word[]; making: boolean } {
      const words = langs.flatMap((lang) => saved.words.filter((w) => w.lang === lang && !had.has(w.id)).slice(0, want))
      const after = new Set([...had, ...words.map((w) => w.id)])
      if (!work && lack(langs, after)) work = fill(langs, after).finally(() => { work = null })
      return { words, making: !!work }
    },
    idle: () => work ?? Promise.resolve(),
  }
}
