// 폰에서 고른 파일을 하나의 audio로 튼다. 파일은 폰 밖으로 나가지 않고 저장하지도 않는다.
import { decode, keyOf, type Line, parseLrc } from './lyrics.ts'
import { byName, EMPTY, type Playing, step } from './music.ts'
import { findLyrics } from './search.ts'

export type Mark = { name: string; at: number }

export function createPlayer(changed: () => void, audio = new Audio(), find = findLyrics) {
  let files: File[] = []
  let index = 0
  let problem: Playing['problem'] = ''
  let url = ''
  const lyrics = new Map<string, Line[]>()
  let note = ''
  /** 곡마다 찾은 결과. error는 그 곡을 다시 열 때 또 찾는다 */
  const searched = new Map<string, 'asking' | 'found' | 'none' | 'error'>()
  /** 지난번에 듣던 곡과 위치 */
  let last: Mark | undefined

  /** 곡의 길이를 알아야 맞는 가사를 고를 수 있어, 길이를 읽은 뒤에 부른다 */
  async function search() {
    const file = files[index]
    if (!file || !Number.isFinite(audio.duration) || !(audio.duration > 0)) return
    const key = keyOf(file.name)
    if (lyrics.has(key) || searched.has(key)) return
    searched.set(key, 'asking')
    changed()
    try {
      const lines = await find(file.name, audio.duration)
      // 그사이 가사 파일을 골랐으면 그것을 둔다.
      if (lines && !lyrics.has(key)) { lyrics.set(key, lines); searched.set(key, 'found') }
      else searched.set(key, 'none')
    } catch {
      searched.set(key, 'error')
    }
    changed()
  }
  const SEARCH_NOTE = { asking: '가사 찾는 중', found: '가사 출처: LRCLIB', none: '가사를 찾지 못했습니다', error: '가사를 찾지 못했습니다. 인터넷을 확인해 주세요' }

  function load(next: number) {
    index = next
    if (files[index] && searched.get(keyOf(files[index].name)) === 'error') searched.delete(keyOf(files[index].name))
    problem = ''
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(files[index])
    audio.src = url
  }
  /** 폰이 화면을 누르지 않은 재생을 막을 수 있다 */
  function play() {
    problem = ''
    void audio.play().catch((error: Error) => {
      problem = error.name === 'NotAllowedError' ? 'blocked' : error.name === 'AbortError' ? '' : 'broken'
      changed()
    })
  }
  function go(by: number, start: boolean) {
    if (!files.length) return
    load(step(index, by, files.length))
    if (start) play()
    changed()
  }

  audio.addEventListener('loadedmetadata', () => { void search() })
  for (const name of ['play', 'pause', 'loadedmetadata', 'timeupdate']) audio.addEventListener(name, changed)
  audio.addEventListener('ended', () => go(1, true))
  audio.addEventListener('error', () => { problem = 'broken'; changed() })

  return {
    /** 가사 파일만 고르면 듣던 곡은 그대로 두고 가사만 더한다 */
    async choose(picked: File[]) {
      const songs = picked.filter((f) => !/\.lrc$/i.test(f.name))
      if (songs.length) {
        audio.pause()
        files = songs.sort(byName)
        const resume = files.findIndex((f) => keyOf(f.name) === last?.name)
        load(Math.max(0, resume))
        if (resume >= 0) audio.currentTime = last!.at
        changed()
      }
      const sheets = picked.filter((f) => /\.lrc$/i.test(f.name))
      // 가사가 안 나오는 까닭을 알 수 있게 한다.
      let untimed = 0
      let alone = 0
      for (const file of sheets) {
        const lines = parseLrc(decode(await file.arrayBuffer()))
        if (!lines.length) untimed++
        else {
          lyrics.set(keyOf(file.name), lines)
          searched.delete(keyOf(file.name))
          if (!files.some((f) => keyOf(f.name) === keyOf(file.name))) alone++
        }
      }
      note = [untimed ? `시각이 없는 가사 파일 ${untimed}개` : '', alone ? `이름이 같은 곡이 없는 가사 파일 ${alone}개` : ''].filter(Boolean).join(' · ')
      changed()
    },
    /** 앱을 다시 열어 같은 파일을 고르면 이어 듣는다 */
    restore(mark: Mark) { last = mark },
    mark: (): Mark | undefined => (files.length ? { name: keyOf(files[index].name), at: Math.floor(audio.currentTime / 5) * 5 } : undefined),
    toggle() {
      if (!files.length) return
      if (audio.paused) play()
      else audio.pause()
    },
    next: () => go(1, !audio.paused),
    prev: () => go(-1, !audio.paused),
    pick(at: number) { if (files[at]) { load(at); play(); changed() } },
    state(): Playing {
      if (!files.length) return { ...EMPTY, note }
      const key = keyOf(files[index].name)
      const found = searched.get(key)
      return { tracks: files, index, on: !audio.paused, at: audio.currentTime, length: audio.duration || 0, problem, lyrics: lyrics.get(key), note: [note, found && SEARCH_NOTE[found]].filter(Boolean).join(' · ') }
    },
  }
}
