// 저장하는 곡과 순서
import { type Lyrics, parseLyrics } from './lyrics.ts'

/** times: 폰에서 맞춘 박자. 소절마다 시작하는 때(ms) */
export type Song = { id: number; title: string; text: string; times: number[] | null }
export type AppState = { songs: Song[] }
export const EMPTY: AppState = { songs: [] }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v?.songs)) throw new Error('저장된 내용을 읽을 수 없음')
  return { songs: v.songs }
}
const change = (s: AppState, id: number, f: (x: Song) => Song): AppState => ({ songs: s.songs.map((x) => (x.id === id ? f(x) : x)) })

/** 폰에서 맞춘 박자가 있으면 가사에 적힌 시각보다 먼저 쓴다 */
export function readSong(song: Song): Lyrics {
  const lyrics = parseLyrics(song.text)
  return song.times?.length === lyrics.lines.length ? { ...lyrics, times: song.times } : lyrics
}
const sameLines = (a: string, b: string) => JSON.stringify(parseLyrics(a).lines.map((l) => l.text)) === JSON.stringify(parseLyrics(b).lines.map((l) => l.text))

/** id가 null이면 맨 뒤에 넣는다. 소절이 바뀌면 맞춰 둔 박자를 지운다 */
export function saveSong(s: AppState, id: number | null, title: string, text: string): { state: AppState; id: number } {
  if (id !== null) return { state: change(s, id, (x) => ({ ...x, title, text, times: sameLines(x.text, text) ? x.times : null })), id }
  const next = s.songs.reduce((max, x) => Math.max(max, x.id), 0) + 1
  return { state: { songs: [...s.songs, { id: next, title, text, times: null }] }, id: next }
}
/** 고치면 맞춰 둔 박자가 지워지는지 */
export const losesTimes = (song: Song | undefined, text: string) => !!song?.times && !sameLines(song.text, text)
export const setTimes = (s: AppState, id: number, times: number[] | null) => change(s, id, (x) => ({ ...x, times }))
export const deleteSong = (s: AppState, id: number): AppState => ({ songs: s.songs.filter((x) => x.id !== id) })
export function moveSong(s: AppState, id: number, by: 1 | -1): AppState {
  const from = s.songs.findIndex((x) => x.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= s.songs.length) return s
  const songs = [...s.songs]
  ;[songs[from], songs[to]] = [songs[to], songs[from]]
  return { songs }
}
