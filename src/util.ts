export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
/** id 문자열 순 비교(동률을 깰 때) */
export const byId = (a: string, b: string): number => (a < b ? -1 : 1)
/** 객체인가(배열·null 제외). 저장·LLM 응답처럼 믿을 수 없는 값을 거를 때 */
export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** 표의 키 목록을 키 타입으로 */
export const keysOf = <K extends string>(table: Record<K, unknown>): K[] => Object.keys(table) as K[]
