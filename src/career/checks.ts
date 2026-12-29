/**
 * 판정 근거 체크리스트. 통보 문장 뒤에 줄마다 표식을 붙여 저장하고 화면에서 목록으로 그린다.
 * ✓ 나에게 유리한 사실, ✕ 불리한 사실, · 어느 쪽도 아닌 사실. 표식이 없는 줄은 보통 문장이다(예전 저장은 모두 그렇다).
 */
export type Mark = '✓' | '✕' | '·'

/** 끝의 '입니다.'와 마침표를 떼어 항목으로 만든다 */
export const check = (mark: Mark, text: string): string => `${mark} ${text.replace(/(입니다)?\.$/, '')}`
/** 문장 뒤에 근거를 줄로 붙인다. 빈 것은 뺀다 */
export const withChecks = (...parts: string[]): string => parts.filter(Boolean).join('\n')

export const markOf = (line: string): Mark | null => (/^[✓✕·] /.test(line) ? (line[0] as Mark) : null)
/** 근거를 뺀 본문(커리어 기록처럼 결정만 남기는 곳) */
export const headOf = (text: string): string => text.split('\n').filter(line => !markOf(line)).join(' ')

/** 줄바꿈 없이 저장된 옛 통보를 다시 나눈다. 문장 중간의 ✓·✕는 그런 저장에만 있다 */
export const splitChecks = (text: string): string =>
  /\S [✓✕] /.test(text) ? text.replace(/ (?=[✓✕·] |다음 점검은 )/g, '\n') : text

/** 본문에서 대사를 빼고 공백을 정리한다. 줄바꿈은 체크리스트의 항목 구분이라 남긴다 */
export const withoutLine = (text: string, line: string): string => text.replace(line, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim()
