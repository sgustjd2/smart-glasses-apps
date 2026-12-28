// 서버와 앱이 함께 쓰는 모양과 통화 목록

/** won은 그 통화 1단위의 원화 값, at은 환율이 정해진 때(밀리초) */
export type Rates = { at: number; won: Record<string, number> }
export type RelayError = 'quota' | 'upstream' | 'bad'
export type Currency = { code: string; name: string; unit: string; zones: string[] }

const europe = (...cities: string[]) => cities.map((c) => `Europe/${c}`)
const america = (...cities: string[]) => cities.map((c) => `America/${c}`)

export const CURRENCIES: Currency[] = [
  { code: 'USD', name: '미국 달러', unit: '달러', zones: [...america('New_York', 'Chicago', 'Denver', 'Los_Angeles', 'Phoenix', 'Anchorage', 'Detroit'), 'Pacific/Honolulu', 'Pacific/Guam', 'Pacific/Saipan'] },
  { code: 'JPY', name: '일본 엔', unit: '엔', zones: ['Asia/Tokyo'] },
  { code: 'CNY', name: '중국 위안', unit: '위안', zones: ['Asia/Shanghai', 'Asia/Urumqi'] },
  { code: 'EUR', name: '유로', unit: '유로', zones: europe('Paris', 'Berlin', 'Rome', 'Madrid', 'Amsterdam', 'Brussels', 'Vienna', 'Lisbon', 'Dublin', 'Athens', 'Helsinki', 'Zagreb', 'Bratislava', 'Ljubljana', 'Luxembourg', 'Malta', 'Tallinn', 'Riga', 'Vilnius', 'Sofia') },
  { code: 'GBP', name: '영국 파운드', unit: '파운드', zones: europe('London') },
  { code: 'CHF', name: '스위스 프랑', unit: '프랑', zones: europe('Zurich') },
  { code: 'HKD', name: '홍콩 달러', unit: '홍콩달러', zones: ['Asia/Hong_Kong'] },
  { code: 'MOP', name: '마카오 파타카', unit: '파타카', zones: ['Asia/Macau'] },
  { code: 'TWD', name: '대만 달러', unit: '대만달러', zones: ['Asia/Taipei'] },
  { code: 'THB', name: '태국 바트', unit: '바트', zones: ['Asia/Bangkok'] },
  { code: 'VND', name: '베트남 동', unit: '동', zones: ['Asia/Ho_Chi_Minh', 'Asia/Saigon'] },
  { code: 'PHP', name: '필리핀 페소', unit: '페소', zones: ['Asia/Manila'] },
  { code: 'SGD', name: '싱가포르 달러', unit: '싱가포르달러', zones: ['Asia/Singapore'] },
  { code: 'MYR', name: '말레이시아 링깃', unit: '링깃', zones: ['Asia/Kuala_Lumpur', 'Asia/Kuching'] },
  { code: 'IDR', name: '인도네시아 루피아', unit: '루피아', zones: ['Asia/Jakarta', 'Asia/Makassar'] },
  { code: 'INR', name: '인도 루피', unit: '루피', zones: ['Asia/Kolkata', 'Asia/Calcutta'] },
  { code: 'AED', name: 'UAE 디르함', unit: '디르함', zones: ['Asia/Dubai'] },
  { code: 'AUD', name: '호주 달러', unit: '호주달러', zones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide'] },
  { code: 'NZD', name: '뉴질랜드 달러', unit: '뉴질랜드달러', zones: ['Pacific/Auckland'] },
  { code: 'CAD', name: '캐나다 달러', unit: '캐나다달러', zones: america('Toronto', 'Vancouver', 'Edmonton', 'Winnipeg', 'Halifax') },
]

/** 폰의 시간대로 지금 있는 나라의 통화를 고른다. 모르면(한국 포함) undefined */
export const byZone = (zone: string) => CURRENCIES.find((c) => c.zones.includes(zone))
/** 고른 통화가 있으면 그것, 없으면 시간대, 그것도 모르면 첫 통화 */
export const chosen = (pick: string, zone: string): Currency => CURRENCIES.find((c) => c.code === pick) ?? byZone(zone) ?? CURRENCIES[0]
