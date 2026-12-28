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

export type Sort = '' | 'updated' | 'downloads' | 'favorites' | 'rating'

/** 평균 별점을 순서를 정하는 수에 합친다. */
export const scores = (state: Pick<State, 'counts' | 'stars'> | null): State['counts'] => {
  const all: State['counts'] = { ...state?.counts }
  for (const [id, { average }] of Object.entries(state?.stars ?? {})) all[id] = { ...(all[id] ?? { favorites: 0, downloads: 0 }), rating: average }
  return all
}

/** 많은 순서로 놓는다. 수가 같으면 원래 순서다. */
export function sortApps<T extends App>(apps: T[], counts: State['counts'], sort: Sort): T[] {
  if (!sort) return apps
  const value = (app: T) => (sort === 'updated' ? app.updated : counts[app.id]?.[sort]) ?? 0
  return apps.toSorted((a, b) => value(b) - value(a))
}

/** 모든 앱 가운데 몇 위인지. 아무도 누르지 않은 앱에는 순위가 없다. */
export function rank(apps: App[], counts: State['counts'], sort: Sort, app: App): number | undefined {
  if (!sort || sort === 'updated') return
  const own = counts[app.id]?.[sort]
  if (own) return 1 + apps.filter((other) => (counts[other.id]?.[sort] ?? 0) > own).length
}
