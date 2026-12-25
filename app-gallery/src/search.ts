import { defaultInstall, INSTALLS } from './installs.ts'
import type { State } from './state.ts'
import type { App } from './types.ts'

const plain = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, '')

/** 띄어쓰기로 나눈 말이 모두 들어 있는 앱을 고른다. */
export function search<T extends App>(apps: T[], query: string, category: string): T[] {
  const words = query.split(/\s+/).map(plain).filter(Boolean)
  return apps.filter((app) => {
    if (category && app.category !== category) return false
    const text = plain([app.name, app.summary, app.category, INSTALLS[defaultInstall(app).kind].short, ...app.usage].join(' '))
    return words.every((word) => text.includes(word))
  })
}

export type Sort = '' | 'downloads' | 'favorites'

/** 많은 순서로 놓는다. 수가 같으면 원래 순서다. */
export function sortApps<T extends App>(apps: T[], counts: State['counts'], sort: Sort): T[] {
  return sort ? apps.toSorted((a, b) => (counts[b.id]?.[sort] ?? 0) - (counts[a.id]?.[sort] ?? 0)) : apps
}

/** 모든 앱 가운데 몇 위인지. 아무도 누르지 않은 앱에는 순위가 없다. */
export function rank(apps: App[], counts: State['counts'], sort: Sort, app: App): number | undefined {
  const own = sort && counts[app.id]?.[sort]
  if (own) return 1 + apps.filter((other) => (counts[other.id]?.[sort as 'downloads'] ?? 0) > own).length
}
