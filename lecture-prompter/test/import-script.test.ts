// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate'
import { expect, test } from 'vitest'
import { decodeText, readPptxNotes, readScriptFile } from '../src/import-script'

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels = (...r: [string, string, string][]) => strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.map(([id, t, to]) => `<Relationship Id="${id}" Type="${REL}/${t}" Target="${to}"/>`).join('')}</Relationships>`)
const note = (...lines: string[]) => strToU8(`<p:notes ${NS}><p:cSld><p:spTree>
<p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody>${lines.map(l => `<a:p>${l.split('|').map(t => `<a:r><a:t>${t}</a:t></a:r>`).join('')}</a:p>`).join('')}</p:txBody></p:sp>
<p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum" idx="5"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:fld><a:t>7</a:t></a:fld></a:p></p:txBody></p:sp>
</p:spTree></p:cSld></p:notes>`)
const slide = strToU8(`<p:sld ${NS}/>`)

test('pptx 발표자 노트를 파일 번호가 아닌 슬라이드 순서로 읽는다', () => {
  const zip = zipSync({
    'ppt/presentation.xml': strToU8(`<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': rels(['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml'], ['rId4', 'slide', 'slides/slide3.xml']),
    'ppt/slides/slide1.xml': slide, 'ppt/slides/slide2.xml': slide, 'ppt/slides/slide3.xml': slide,
    'ppt/slides/_rels/slide1.xml.rels': rels(['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml']),
    'ppt/slides/_rels/slide2.xml.rels': rels(['rId1', 'notesSlide', '../notesSlides/notesSlide2.xml']),
    'ppt/notesSlides/notesSlide1.xml': note('두 번째 장입니다.'),
    'ppt/notesSlides/notesSlide2.xml': note('안녕|하세요.', '첫 장 &amp; 인사'),
  })
  expect(readPptxNotes(zip)).toBe('안녕하세요.\n첫 장 & 인사\n\n두 번째 장입니다.')
})
test('노트가 없는 pptx는 이유를 알린다', () => {
  const zip = zipSync({ 'ppt/presentation.xml': strToU8(`<p:presentation ${NS}/>`) })
  expect(() => readPptxNotes(zip)).toThrow('발표자 노트가 없습니다')
})
test('메모장의 옛 한글 형식도 읽는다', () => {
  expect(decodeText(new Uint8Array([0xb0, 0xa1, 0xb3, 0xaa]))).toBe('가나')
  expect(decodeText(strToU8('가나'))).toBe('가나')
})
test('Notion Markdown 기호를 지운다', async () => {
  expect((await readScriptFile(new File(['# 제목\n\n- **굵게** 쓴 [링크](https://a.b)\n- [ ] 할 일\n> 인용\n---\n3 * 4 = 12'], 'a.md'))).replace(/\n+/g, '\n')).toBe('제목\n굵게 쓴 링크\n할 일\n인용\n3 * 4 = 12')
})
test('txt 파일은 정리하지 않는다', async () => {
  expect(await readScriptFile(new File(['# 도입 (10분)'], 'a.txt'))).toBe('# 도입 (10분)')
})
