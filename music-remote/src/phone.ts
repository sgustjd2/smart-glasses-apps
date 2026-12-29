// 폰 화면. 파일 고르기, 재생 버튼, 곡 목록.
import { clock, lyricOf, type Playing, titleOf } from './music.ts'
import type { createPlayer } from './player.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

export function createPhone(player: ReturnType<typeof createPlayer>) {
  const input = $<HTMLInputElement>('files')
  $('choose').addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    void player.choose([...(input.files ?? [])])
    // 같은 파일을 다시 골라도 알 수 있게 비운다.
    input.value = ''
  })
  $('toggle').addEventListener('click', () => player.toggle())
  $('prev').addEventListener('click', () => player.prev())
  $('next').addEventListener('click', () => player.next())
  let painted: unknown

  return {
    render(p: Playing) {
      const track = p.tracks[p.index]
      $('now').hidden = !track
      $('choose').className = track ? 'btn btn-text' : 'btn btn-primary'
      setText('choose', track ? '다시 고르기' : '음악 파일 고르기')
      setText('title', track ? titleOf(track.name) : '')
      setText('time', track ? `${clock(p.at)} / ${clock(p.length)}` : '')
      const lyric = track ? lyricOf(p) : undefined
      $('lyrics').hidden = !lyric
      setText('lyric-before', lyric?.before ?? '')
      setText('lyric-now', lyric?.now ?? '')
      setText('lyric-after', lyric?.after ?? '')
      setText('toggle', p.on ? '멈춤' : '재생')
      setText('hint', p.problem === 'broken' ? '이 파일은 틀 수 없습니다. 다음 곡을 눌러 주세요.' : p.problem === 'blocked' ? '재생을 한 번 눌러 주세요.' : '')
      setText('note', p.note ?? '')
      // 1초마다 불리므로 목록은 곡이 바뀔 때만 다시 그린다.
      const key = `${p.index}|${p.tracks.map((t) => t.name).join('|')}`
      if (key === painted) return
      painted = key
      $('tracks').replaceChildren(...p.tracks.map((t, i) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'pick'
        button.textContent = titleOf(t.name)
        button.addEventListener('click', () => player.pick(i))
        const row = document.createElement('li')
        row.className = 'item'
        row.setAttribute('aria-current', String(i === p.index))
        row.append(button)
        return row
      }))
    },
  }
}
