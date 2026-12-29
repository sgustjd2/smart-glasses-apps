// 곡 순서와, 안경에 띄울 글.
import { type Line, lineAt } from './lyrics.ts'
export type Track = { name: string }
/** ready가 false면 폰에서 한 번 눌러야 소리가 난다. broken은 틀 수 없는 파일 */
export type Playing = { tracks: Track[]; index: number; on: boolean; at: number; length: number; problem: '' | 'blocked' | 'broken'; lyrics?: Line[]; note?: string }
export const EMPTY: Playing = { tracks: [], index: 0, on: false, at: 0, length: 0, problem: '' }

export const titleOf = (fileName: string) => fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim() || '제목 없음'
export const byName = (a: Track, b: Track) => a.name.localeCompare(b.name, 'ko', { numeric: true })
/** 끝에서 넘기면 처음으로 */
export const step = (index: number, by: number, count: number) => (count ? (index + by + count) % count : 0)

export function clock(sec: number): string {
  const s = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const BAR = 20
export function bar(at: number, length: number): string {
  const done = length > 0 ? Math.min(BAR, Math.round((at / length) * BAR)) : 0
  return '━'.repeat(done) + '─'.repeat(BAR - done)
}

export type Lyric = { before: string; now: string; after: string }
/** 가사의 지금 줄과 앞뒤 줄. 간주처럼 빈 줄은 점으로 둔다 */
export function lyricOf({ lyrics, at }: Playing): Lyric | undefined {
  if (!lyrics?.length) return undefined
  const i = lineAt(lyrics, at)
  const text = (n: number) => (lyrics[n] ? lyrics[n].text || '· · ·' : ' ')
  return { before: i > 0 ? text(i - 1) : ' ', now: i < 0 ? '· · ·' : text(i), after: text(i + 1) }
}

export type GlassesView = { status: string; title: string; time: string; next: string; hint: string; on: boolean; lyric?: Lyric }

export function glassesView(p: Playing): GlassesView {
  const track = p.tracks[p.index]
  if (!track) return { status: '음악 리모컨', title: '폰에서 음악 파일을 골라 주세요', time: ' ', next: ' ', hint: '두 번 누르면 종료', on: false }
  const count = `${p.index + 1}/${p.tracks.length}`
  const status = p.problem === 'blocked' ? '폰에서 재생을 한 번 눌러 주세요' : p.problem === 'broken' ? `틀 수 없는 파일 · ${count}` : `${p.on ? '재생 중' : '멈춤'} · ${count}`
  const lyric = p.problem ? undefined : lyricOf(p)
  return {
    lyric,
    // 가사가 있으면 제목을 위 줄로 올린다.
    status: lyric ? `${p.on ? '' : '멈춤 · '}${count} · ${titleOf(track.name)}` : status,
    title: titleOf(track.name),
    time: `${bar(p.at, p.length)} ${clock(p.at)} / ${clock(p.length)}`,
    next: p.tracks.length > 1 ? `다음 · ${titleOf(p.tracks[step(p.index, 1, p.tracks.length)].name)}` : ' ',
    hint: `누르면 ${p.on ? '멈춤' : '재생'} · 밀면 다음, 이전`,
    on: p.on,
  }
}
