// 저장된 문장과 사용자가 추가한 문장. 저장 형식도 여기서 정한다.
// 기본 문장의 번역과 읽는 법은 Claude가 썼고, 일본어·영어를 쓰는 사람이 검수하지 않았다.
import { pronounce } from './kana.ts'

export type Lang = 'ja' | 'en'
export const LANG_NAME: Record<Lang, string> = { ja: '일본어', en: '영어' }

/** 안경에 띄울 문장 하나. pron이 null이면 발음을 모른다. 영어는 발음을 적지 않는다 */
export type Card = { lang: Lang; ko: string; text: string; pron: string | null }

export type Mine = { id: string; lang: Lang; ko: string; text: string; reading: string }
export type Settings = { lang: Lang; rate: number; mine: Mine[]; removed: string[] }

export const RATES = [0.6, 0.8, 1] as const
export const defaultSettings = (): Settings => ({ lang: 'ja', rate: 0.8, mine: [], removed: [] })

/** 이름, 그리고 [번호, 한국어, 일본어, 읽는 법, 영어]. 번호는 삭제 기록에 쓰므로 바꾸지 않는다 */
type BuiltIn = [id: string, ko: string, ja: string, reading: string, en: string]
export const BUILT_IN: [name: string, phrases: BuiltIn[]][] = [
  ['식당', [
    ['f1', '두 명이에요', '二人です', 'ふたり|です', 'A table for two, please.'],
    ['f2', '메뉴판 주세요', 'メニューをください', 'メニュー|を ください', 'Can I have the menu, please?'],
    ['f3', '이걸로 주세요', 'これをください', 'これ|を ください', 'I\'ll have this one, please.'],
    ['f4', '추천 메뉴가 뭐예요?', 'おすすめは何ですか？', 'おすすめ|は なん|です|か？', 'What do you recommend?'],
    ['f5', '안 맵게 해 주세요', '辛くしないでください', 'からく しない|で ください', 'Not spicy, please.'],
    ['f6', '물 좀 주세요', 'お水をください', 'おみず|を ください', 'Can I have some water, please?'],
    ['f7', '계산해 주세요', 'お会計をお願いします', 'おかいけい|を / おねがい します', 'Can I have the bill, please?'],
  ]],
  ['교통', [
    ['t1', '이 전철 신주쿠에 가나요?', 'この電車は新宿に行きますか？', 'この でんしゃ|は / しんじゅく|に いきますか？', 'Does this train go to Shinjuku?'],
    ['t2', '표는 어디서 사나요?', '切符はどこで買えますか？', 'きっぷ|は どこ|で かえますか？', 'Where can I buy a ticket?'],
    ['t3', '어디서 갈아타나요?', 'どこで乗り換えますか？', 'どこ|で のりかえますか？', 'Where do I change trains?'],
    ['t4', '이 주소로 가 주세요', 'この住所までお願いします', 'この じゅうしょ|まで / おねがい します', 'Please take me to this address.'],
    ['t5', '여기서 내려 주세요', 'ここで降ろしてください', 'ここ|で おろして ください', 'Please let me off here.'],
    ['t6', '막차는 몇 시예요?', '終電は何時ですか？', 'しゅうでん|は なんじ|です|か？', 'What time is the last train?'],
  ]],
  ['숙소', [
    ['h1', '체크인하려고요', 'チェックインをお願いします', 'チェックイン|を おねがい します', 'I\'d like to check in, please.'],
    ['h2', '예약했어요', '予約しています', 'よやく して います', 'I have a reservation.'],
    ['h3', '짐을 맡길 수 있나요?', '荷物を預かってもらえますか？', 'にもつ|を / あずかって もらえますか？', 'Can I leave my luggage here?'],
    ['h4', '와이파이 비밀번호가 뭐예요?', 'Wi-Fiのパスワードは何ですか？', 'ワイファイ|の パスワード|は / なん|です|か？', 'What\'s the Wi-Fi password?'],
    ['h5', '수건을 더 주세요', 'タオルをもう少しください', 'タオル|を / もう すこし ください', 'Can I have more towels, please?'],
    ['h6', '체크아웃은 몇 시까지예요?', 'チェックアウトは何時までですか？', 'チェックアウト|は / なんじ|まで|です|か？', 'What time is checkout?'],
  ]],
  ['쇼핑', [
    ['s1', '이거 얼마예요?', 'これはいくらですか？', 'これ|は いくら|です|か？', 'How much is this?'],
    ['s2', '입어 봐도 돼요?', '試着してもいいですか？', 'しちゃく して|も いい|です|か？', 'Can I try this on?'],
    ['s3', '더 큰 사이즈 있어요?', 'もっと大きいサイズはありますか？', 'もっと おおきい サイズ|は / ありますか？', 'Do you have a bigger size?'],
    ['s4', '카드 되나요?', 'カードは使えますか？', 'カード|は つかえますか？', 'Do you take cards?'],
    ['s5', '면세 되나요?', '免税できますか？', 'めんぜい できますか？', 'Is this tax-free?'],
    ['s6', '그냥 둘러보는 중이에요', '見ているだけです', 'みて いる だけ|です', 'I\'m just looking, thanks.'],
  ]],
  ['길 묻기', [
    ['d1', '실례합니다', 'すみません', 'すみません', 'Excuse me.'],
    ['d2', '역이 어디예요?', '駅はどこですか？', 'えき|は どこ|です|か？', 'Where is the station?'],
    ['d3', '화장실이 어디예요?', 'トイレはどこですか？', 'トイレ|は どこ|です|か？', 'Where is the restroom?'],
    ['d4', '걸어서 얼마나 걸려요?', '歩いてどのくらいかかりますか？', 'あるいて / どの くらい かかりますか？', 'How long does it take on foot?'],
    ['d5', '지도에서 알려 주세요', '地図で教えてください', 'ちず|で おしえて ください', 'Can you show me on the map?'],
    ['d6', '이 근처에 편의점 있어요?', 'この近くにコンビニはありますか？', 'この ちかく|に / コンビニ|は ありますか？', 'Is there a convenience store near here?'],
  ]],
  ['도움 요청', [
    ['e8', '살려 주세요!', '助けてください！', 'たすけて ください！', 'Help!'],
    ['e1', '좀 거들어 주세요', '手伝ってください', 'てつだって ください', 'Can you give me a hand, please?'],
    ['e2', '길을 잃었어요', '道に迷いました', 'みち|に まよいました', 'I\'m lost.'],
    ['e3', '지갑을 잃어버렸어요', '財布をなくしました', 'さいふ|を なくしました', 'I lost my wallet.'],
    ['e4', '한국어 하는 분 있나요?', '韓国語が話せる人はいますか？', 'かんこくご|が はなせる ひと|は / いますか？', 'Does anyone speak Korean?'],
    ['e5', '천천히 말해 주세요', 'ゆっくり話してください', 'ゆっくり はなして ください', 'Please speak slowly.'],
    ['e6', '일본어를 못해요', '日本語が話せません', 'にほんご|が はなせません', 'I don\'t speak Japanese.'],
    ['e7', '고맙습니다', 'ありがとうございます', 'ありがとう ございます', 'Thank you very much.'],
  ]],
]
export const MINE_GROUP = '내 문장'

export type Phrase = Card & { id: string }
export type Group = { name: string; phrases: Phrase[] }

export const mineCard = (m: Omit<Mine, 'id'>): Card => ({
  lang: m.lang, ko: m.ko, text: m.text, pron: m.lang === 'ja' ? pronounce(m.text, m.reading) : null,
})

/** 고른 언어로 쓸 문장을 묶음별로 돌려준다. 비어 있는 묶음은 뺀다 */
export function groupsOf({ lang, mine, removed }: Settings): Group[] {
  const groups = BUILT_IN.map(([name, phrases]) => ({
    name,
    phrases: phrases.filter(([id]) => !removed.includes(id)).map(([id, ko, ja, reading, en]): Phrase => (
      lang === 'ja' ? { id, lang, ko, text: ja, pron: pronounce(ja, reading) } : { id, lang, ko, text: en, pron: null }
    )),
  }))
  const own = mine.filter((m) => m.lang === lang).map((m): Phrase => ({ id: m.id, ...mineCard(m) }))
  return [{ name: MINE_GROUP, phrases: own }, ...groups].filter((g) => g.phrases.length)
}

const isText = (v: unknown): v is string => typeof v === 'string'

export function parseSettings(raw: string): Settings {
  const base = defaultSettings()
  let v: Partial<Settings> | null
  try {
    v = JSON.parse(raw)
  } catch {
    return base
  }
  if (!v || typeof v !== 'object') return base
  return {
    lang: v.lang === 'en' ? 'en' : 'ja',
    rate: RATES.find((r) => r === v.rate) ?? base.rate,
    mine: Array.isArray(v.mine)
      ? v.mine.filter((m) => m && [m.id, m.ko, m.text, m.reading].every(isText) && (m.lang === 'ja' || m.lang === 'en'))
      : [],
    removed: Array.isArray(v.removed) ? v.removed.filter(isText) : [],
  }
}
