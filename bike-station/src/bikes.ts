// 서버와 앱이 함께 쓰는 모양

export type Station = { id: string; name: string }
/** bikes가 null이면 자전거 수를 모른다는 뜻이다. 0대와 다르다 */
export type Count = Station & { bikes: number | null }
export type Near = Count & { dist: number }
export type RelayError = 'key' | 'quota' | 'upstream' | 'bad'
