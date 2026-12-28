// 서버와 앱이 함께 쓰는 모양

/** sec가 null이면 남은 시간을 모른다는 뜻이고 note를 그대로 보여 준다 */
export type Train = { line: string; dir: string; toward: string; dest: string; stops: number; sec: number | null; note: string; express: boolean; last: boolean }
export type Arrivals = { trains: Train[]; age: number }
export type Near = { name: string; dist: number }
export type RelayError = 'key' | 'quota' | 'upstream' | 'bad'
