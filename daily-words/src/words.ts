// 서버와 앱이 함께 쓰는 단어의 모양
export type Lang = 'ja' | 'en'
/** reading 일본어의 히라가나 읽기. 영어는 빈 글 */
export type Word = { id: string; lang: Lang; word: string; reading: string; meaning: string; example: string; translation: string }

export const LANGS: Record<Lang, string> = { ja: '일본어', en: '영어' }
export const idOf = (lang: Lang, word: string) => `${lang}:${word.normalize('NFKC').trim().toLowerCase()}`
/** 가타카나를 히라가나로 바꾸고 가나가 아닌 것은 뺀다 */
export const hiragana = (s: string) => s.normalize('NFKC').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[^ぁ-ゖー]/g, '')
