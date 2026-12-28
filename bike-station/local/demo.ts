// 키 없이 화면을 볼 때 쓰는 가상 데이터. 이름과 수는 지어낸 것이다.
const rack = (n: number, name: string, bikes: number, lat: number, lon: number) =>
  ({ stationId: `DEMO-${n}`, stationName: `${n}. ${name}`, parkingBikeTotCnt: String(bikes), rackTotCnt: '10', stationLatitude: String(lat), stationLongitude: String(lon) })

export const DEMO_ROWS = [
  rack(1, '시청역 1번 출구', 7, 37.5663, 126.9775),
  rack(2, '덕수궁 돌담길 입구', 0, 37.5655, 126.9760),
  rack(3, '서울도서관 앞', 12, 37.5668, 126.9785),
  rack(4, '강남역 5번 출구', 3, 37.4975, 127.0270),
]

export const demoFetch = async () => new Response(JSON.stringify({ rentBikeStatus: { RESULT: { CODE: 'INFO-000' }, row: DEMO_ROWS } }))
