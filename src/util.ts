export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
/** 0~1로 자른다 */
export const clamp01 = (x: number): number => clamp(x, 0, 1)
/** 로지스틱 함수와 그 역(로짓) */
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x))
export const logit = (p: number): number => Math.log(p / (1 - p))
/** id 문자열 순 비교(동률을 깰 때) */
export const byId = (a: string, b: string): number => (a < b ? -1 : 1)
/** 객체인가(배열·null 제외). 저장·LLM 응답처럼 믿을 수 없는 값을 거를 때 */
export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** 표의 키 목록을 키 타입으로 */
export const keysOf = <K extends string>(table: Record<K, unknown>): K[] => Object.keys(table) as K[]

/** 평균(빈 배열은 0) */
export const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
/** 비율을 .xxx로(앞의 0을 뗀다. 음수는 -.xxx) */
export const rate3 = (x: number): string => x.toFixed(3).replace(/^(-?)0/, '$1')
/** 0~1 비율을 정수 백분율로 */
export const pc = (x: number): string => `${Math.round(x * 100)}%`
/** 비어 있지 않은 문장 조각을 공백으로 잇는다 */
export const joinText = (...parts: string[]): string => parts.filter(Boolean).join(' ')
