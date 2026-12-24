// 노션 읽기. 읽는 요청만 있으며 받은 내용을 저장하거나 출력하지 않는다.
import { type Block, needsChildren } from '../src/convert.ts'
import type { LectureItem } from '../src/protocol.ts'

const API = 'https://api.notion.com/v1'
const VERSION = '2026-12-01'
const MAX_REQUESTS = 150 // 강의안 하나에 쓰는 요청 수. 노션 제한은 1분에 180번이다
const MAX_LIST_PAGES = 3
const TRIES = 3
const MAX_WAIT_SECONDS = 10

export type NotionErrorCode = 'token' | 'not_found' | 'busy' | 'too_big' | 'notion'
export class NotionError extends Error {
  code: NotionErrorCode
  constructor(code: NotionErrorCode) {
    super(code)
    this.code = code
  }
}

type Page = { id: string; in_trash?: boolean; last_edited_time?: string; properties?: Record<string, { type?: string; title?: { plain_text?: string }[] }> }
type List<T> = { results: T[]; has_more: boolean; next_cursor: string | null }
type Options = { token: string; fetch?: typeof fetch; wait?: (ms: number) => Promise<unknown> }

export type Notion = ReturnType<typeof createNotion>

// 데이터베이스 안의 페이지는 제목 칸의 이름이 다를 수 있어 종류로 찾는다.
const titleOf = (page: Page) =>
  Object.values(page.properties ?? {}).find((v) => v?.type === 'title')?.title?.map((t) => t.plain_text ?? '').join('').trim() ?? ''

export function createNotion({ token, fetch: send = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Options) {
  async function request<T>(path: string, body?: object): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      let res: Response
      try {
        res = await send(API + path, {
          method: body ? 'POST' : 'GET',
          headers: { authorization: `Bearer ${token}`, 'notion-version': VERSION, ...(body && { 'content-type': 'application/json' }) },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(15_000),
        })
        if (res.ok) return (await res.json()) as T
      } catch {
        throw new NotionError('notion')
      }
      if (res.status === 401 || res.status === 403) throw new NotionError('token')
      if (res.status === 404) throw new NotionError('not_found')
      if (res.status !== 429 && res.status !== 529) throw new NotionError('notion')
      const seconds = Number(res.headers.get('retry-after')) || attempt
      if (attempt >= TRIES || seconds > MAX_WAIT_SECONDS) throw new NotionError('busy')
      await wait(seconds * 1000)
    }
  }

  return {
    async list(): Promise<LectureItem[]> {
      const items: LectureItem[] = []
      let cursor: string | null = null
      for (let n = 0; n < MAX_LIST_PAGES; n++) {
        const page: List<Page> = await request('/search', {
          filter: { property: 'object', value: 'page' },
          sort: { timestamp: 'last_edited_time', direction: 'descending' },
          page_size: 100,
          ...(cursor && { start_cursor: cursor }),
        })
        for (const p of page.results) {
          if (!p.in_trash) items.push({ id: p.id.replaceAll('-', ''), title: titleOf(p), editedAt: p.last_edited_time ?? null })
        }
        cursor = page.has_more ? page.next_cursor : null
        if (!cursor) break
      }
      return items
    },

    async read(id: string): Promise<{ title: string; blocks: Block[] }> {
      let requests = 0
      const get = <T>(path: string) => {
        if (++requests > MAX_REQUESTS) throw new NotionError('too_big')
        return request<T>(path)
      }

      async function children(parent: string): Promise<Block[]> {
        const blocks: Block[] = []
        let cursor: string | null = null
        do {
          const query: string = cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''
          const page: List<Block> = await get(`/blocks/${parent}/children?page_size=100${query}`)
          blocks.push(...page.results)
          cursor = page.has_more ? page.next_cursor : null
        } while (cursor)
        for (const b of blocks) {
          if (!b.has_children || !needsChildren(b)) continue
          try {
            b.children = await children(String(b.id))
          } catch (error) {
            // 원본이 연결되지 않은 다른 페이지에 있는 경우다. 그 밖의 실패는 잘린 대본이 되지 않게 전체를 멈춘다.
            if (b.type !== 'synced_block' || !(error instanceof NotionError) || error.code !== 'not_found') throw error
            b.unreadable = true
          }
        }
        return blocks
      }

      const page = await get<Page>(`/pages/${id}`)
      if (page.in_trash) throw new NotionError('not_found')
      return { title: titleOf(page) || '제목 없는 강의안', blocks: await children(id) }
    },
  }
}
