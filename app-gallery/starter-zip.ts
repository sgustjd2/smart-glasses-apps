// 시작 템플릿(template/)을 starter.zip으로 묶어 빌드 결과에 넣는다. git이 아는 파일만 넣어 node_modules 같은 것이 섞이지 않는다.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'
import type { Plugin } from 'vite'

export function zip(files: [name: string, data: Buffer][]) {
  const parts: Buffer[] = []
  const entries: Buffer[] = []
  let offset = 0
  for (const [name, data] of files) {
    const path = Buffer.from(name)
    const packed = deflateRawSync(data)
    // 이름이 UTF-8임을 알리는 표시(0x800), 압축 방식 8(deflate), 날짜는 2026-01-01로 고정해 같은 내용이면 같은 파일이 된다.
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(0x800, 2)
    common.writeUInt16LE(8, 4)
    common.writeUInt16LE(0x5c21, 8)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(packed.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(path.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, path, packed])
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    entries.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), common, tail, path]))
    parts.push(local)
    offset += local.length
  }
  const directory = Buffer.concat(entries)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, directory, end])
}

export const starterZip = (): Plugin => ({
  name: 'starter-zip',
  generateBundle() {
    const names = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', 'template'], { encoding: 'utf8' }).split('\0').filter(Boolean)
    this.emitFile({ type: 'asset', fileName: 'starter.zip', source: zip(names.map((name) => [name.replace(/^template/, 'my-g2-app'), readFileSync(name)])) })
  },
})
