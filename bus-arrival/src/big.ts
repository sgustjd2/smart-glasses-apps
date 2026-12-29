// 크게 보여 줄 값. 그림은 scene.ts가 그린다.

/** value는 크게, notes는 곁에 작게 */
export type Big = { title?: string; value: string; notes: string[]; font?: string }

/** 숫자와 글자를 나눈다. '1시간 23분' → 1, 시간 , 23, 분 */
export const pieces = (value: string) => value.match(/[\d,.:]+|[^\d,.:]+/g) ?? []
