import { read } from './account.ts'
import { APPS } from './apps.ts'
import { toApp } from './draft.ts'
import { SCREENS, type Screen } from './screens.ts'
import type { Published } from './state.ts'
import type { App } from './types.ts'

/** 화면에 보일 앱 하나 */
export type Entry = App & {
  screen: Screen
  glassesImage: string
  phoneImage: string
  /** 앱을 올린 사람. 사이트에 처음부터 있던 앱에는 없다 */
  maker?: string
}

export const BUILT_IN: Entry[] = APPS.map((app) => ({
  ...app,
  screen: SCREENS[app.id],
  glassesImage: `images/${app.id}-glasses.png`,
  phoneImage: app.phone && `images/${app.id}-phone.png`,
}))

export const imageUrl = ({ id, rev }: Published, kind: 'glasses' | 'phone', draft: boolean) => `/api/images/${id}/${kind}?rev=${rev}${draft ? '&draft' : ''}`

/** draft는 아직 승인받지 않은 신청인지 */
export const toEntry = (item: Published, draft = false): Entry => ({
  ...toApp(item.id, item.login, item.data, item.phone),
  screen: item.data.screen,
  glassesImage: imageUrl(item, 'glasses', draft),
  phoneImage: item.phone ? imageUrl(item, 'phone', draft) : '',
  maker: item.login,
  updated: item.updated ?? undefined,
})

/** 다른 사람이 올려 공개된 앱. 받지 못하면 null */
export const loadShared = async () => (await read<Published[]>('apps'))?.map((item) => toEntry(item)) ?? null
