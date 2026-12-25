// 유튜브 키 없이 화면을 시험할 때 쓰는 가상 방송. 이름과 글은 지어낸 것이다.
const NAMES = ['하늘보리', '새벽라면', 'mint_cat', '구름빵', '느린거북', 'night_owl', '감자튀김']
const TEXTS = ['안녕하세요!', '오늘 방송 기다렸어요', '소리가 조금 작아요', '방금 그 부분 다시 보여 주세요', 'ㅋㅋㅋㅋㅋ', '이 노래 제목이 뭐예요?', '저는 두 번째 방법이 더 쉬운 것 같은데 처음 배우는 사람한테는 어떤 순서로 보는 게 좋을까요?', '👏👏👏', '내일도 하시나요?', '설명이 이해하기 쉬워요']
let n = 0
const item = () => {
  const i = n++
  const displayName = NAMES[(i * 3) % NAMES.length]
  if (i % 17 === 9) return { snippet: { type: 'superChatEvent', superChatDetails: { amountDisplayString: '₩5,000', userComment: '항상 잘 보고 있습니다' } }, authorDetails: { displayName } }
  return { snippet: { type: 'textMessageEvent', displayMessage: TEXTS[i % TEXTS.length] }, authorDetails: { displayName } }
}
export async function demoFetch(url: string): Promise<Response> {
  const { pathname } = new URL(url)
  return Response.json(pathname.endsWith('/channels') ? { items: [{ id: 'UCdemo' }] }
    : pathname.endsWith('/search') ? { items: [{ id: { videoId: 'demo-video1' } }] }
      : pathname.endsWith('/videos') ? { items: [{ snippet: { title: '저녁 공부 방송' }, liveStreamingDetails: { activeLiveChatId: 'demo' } }] }
        : { nextPageToken: String(n), pollingIntervalMillis: 5000, items: Array.from({ length: n ? 1 + (n % 4) : 8 }, item) })
}
