// 회의마다 폴더를 하나씩 두고, 녹음이 끝나면 차례로 정리한다.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { appendFile, open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Meeting, Note } from '../src/meeting.ts'
import type { Line } from './speech.ts'

const BYTES_PER_SEC = 32_000
type Saved = Omit<Meeting, 'size' | 'heardAt'> & { notes: Note[] }
type Tools = { transcribe(wav: string, dir: string): Promise<Line[]>; summarize(script: string): Promise<{ title: string; summary: string }> }

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const noteText = (n: Note) => (n.kind === 'agenda' ? `\n== 안건: ${n.text} ==` : n.kind === 'mark' ? `[${clock(n.sec)}] (중요 표시)` : `[${clock(n.sec)}] (여기서 녹음이 ${n.text ? `${n.text} ` : ''}끊김)`)
export function scriptOf(lines: Line[], notes: Note[]): string {
  return [...notes.map((n) => ({ sec: n.sec, text: noteText(n) })), ...lines.map((l) => ({ sec: l.sec, text: `[${clock(l.sec)}] ${l.text}` }))]
    .sort((a, b) => a.sec - b.sec).map((x) => x.text).join('\n').trim()
}

/** 16kHz 16비트 한 채널 */
function wavHeader(size: number): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + size, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22)
  h.writeUInt32LE(16_000, 24); h.writeUInt32LE(BYTES_PER_SEC, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(size, 40)
  return h
}

export function createStore(root: string, tools: Tools) {
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const dirOf = (id: string) => join(root, id)
  const audioOf = (id: string) => join(dirOf(id), 'audio.wav')
  const sizeOf = (id: string) => (existsSync(audioOf(id)) ? statSync(audioOf(id)).size - 44 : 0)
  const read = (id: string): Saved | null => { try { return JSON.parse(readFileSync(join(dirOf(id), 'meeting.json'), 'utf8')) } catch { return null } }
  function write(m: Saved) {
    const file = join(dirOf(m.id), 'meeting.json')
    writeFileSync(`${file}.new`, JSON.stringify(m), { mode: 0o600 })
    renameSync(`${file}.new`, file)
  }
  const update = (id: string, change: Partial<Saved>) => { const m = read(id); if (m) write({ ...m, ...change }) }

  let work: Promise<unknown> = Promise.resolve()
  const queued = new Set<string>()
  function enqueue(id: string) {
    if (queued.has(id)) return
    queued.add(id)
    work = work.then(() => tidy(id)).catch((error) => {
      // 오류 글에 회의 내용이나 경로가 섞일 수 있어 첫 줄만 남긴다.
      console.error('회의 정리 실패', id)
      update(id, { stage: 'failed', error: error.code === 'ENOENT' ? 'uv나 ffmpeg가 설치되어 있는지 확인하세요.' : String(error.message).split('\n')[0].slice(0, 120) })
    }).finally(() => queued.delete(id))
  }
  async function tidy(id: string) {
    const scriptFile = join(dirOf(id), 'script.txt')
    // 요약만 실패했으면 받아쓴 글을 다시 쓴다.
    if (!existsSync(scriptFile)) {
      update(id, { stage: 'transcribing', error: '' })
      const file = await open(audioOf(id), 'r+')
      await file.write(wavHeader(sizeOf(id)), 0, 44, 0)
      await file.close()
      const lines = await tools.transcribe(audioOf(id), dirOf(id))
      const m = read(id)
      if (!m) return
      if (!lines.length) return update(id, { stage: 'failed', error: '말소리를 찾지 못했습니다.' })
      writeFileSync(scriptFile, scriptOf(lines, m.notes), { mode: 0o600 })
    }
    update(id, { stage: 'summarizing', error: '' })
    const done = await tools.summarize(await readFile(scriptFile, 'utf8'))
    update(id, { stage: 'done', ...done })
    rmSync(audioOf(id), { force: true })
  }

  const ids = () => readdirSync(root).filter((x) => /^\d{8}-\d{6}$/.test(x)).sort().reverse()
  // 정리하다 서버가 꺼졌으면 이어서 한다.
  for (const id of ids().reverse()) if (['waiting', 'transcribing', 'summarizing'].includes(read(id)?.stage ?? '')) enqueue(id)

  return {
    list(): Meeting[] {
      return ids().flatMap((id) => { const m = read(id); if (!m) return []; const { notes: _, ...rest } = m; return [{ ...rest, size: sizeOf(id), heardAt: existsSync(audioOf(id)) ? statSync(audioOf(id)).mtimeMs : 0 }] })
    },
    /** offset이 지금 크기와 다르면 넣지 않는다. 언제나 지금 크기를 돌려준다. 이미 끝낸 회의면 null */
    async append(id: string, offset: number, bytes: Buffer): Promise<{ ok: boolean; size: number } | null> {
      const m = read(id)
      if (m && m.stage !== 'recording') return null
      if (!m) {
        mkdirSync(dirOf(id), { recursive: true, mode: 0o700 })
        write({ id, stage: 'recording', title: '', summary: '', error: '', notes: [] })
        writeFileSync(audioOf(id), Buffer.alloc(44), { mode: 0o600 })
      }
      const size = sizeOf(id)
      if (offset !== size) return { ok: false, size }
      await appendFile(audioOf(id), bytes)
      return { ok: true, size: size + bytes.length }
    },
    /** 녹음이 없으면 false */
    finish(id: string, notes: Note[] | null): boolean {
      const m = read(id)
      if (!m) return false
      if (m.stage !== 'recording' && m.stage !== 'failed') return true
      write({ ...m, stage: 'waiting', error: '', notes: notes ?? m.notes })
      enqueue(id)
      return true
    },
    script: (id: string) => { try { return readFileSync(join(dirOf(id), 'script.txt'), 'utf8') } catch { return '' } },
    setSummary: (id: string, summary: string) => update(id, { summary }),
    remove(id: string) { rmSync(dirOf(id), { recursive: true, force: true }) },
    idle: () => work,
  }
}
