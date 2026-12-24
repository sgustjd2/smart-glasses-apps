// 강의안을 두 앱이 저장하는 모양으로 바꾼다.
import { MAX_MINUTES } from './convert.ts'
import type { Section } from './protocol.ts'

export const isMinutes = (v: number | null): v is number => v !== null && Number.isInteger(v) && v >= 1 && v <= MAX_MINUTES

/** 강의 타이머의 구간. 잘못된 시간이 하나라도 있으면 타이머가 저장된 구간을 모두 버리므로 null을 준다. */
export function toTimerSections(sections: Section[]): { name: string; minutes: number }[] | null {
  const result = sections.flatMap(({ name, minutes }) => (isMinutes(minutes) ? [{ name, minutes }] : []))
  return result.length && result.length === sections.length ? result : null
}

/** 강의 프롬프터의 대본 */
export const toPrompterScript = (sections: Section[]) =>
  sections.map((s) => [s.name, s.script].filter(Boolean).join('\n')).join('\n\n')
