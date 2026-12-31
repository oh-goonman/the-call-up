/**
 * 화면 단위 설정: 거리(피트·미터), 속도(mph·km/h), 금액(달러·원), 기온(화씨·섭씨)을 따로 고른다. 게임 안의 값은 늘 미국식으로 저장하고, 보여 줄 때만 바꾼다.
 * 저장된 소식·일정 문장도 달러·섭씨로 남고, 화면에 그릴 때 localize가 지금 단위로 바꾼다.
 */
export type Units = { distance: 'ft' | 'm'; speed: 'mph' | 'kmh'; money: 'usd' | 'krw'; temp: 'f' | 'c' }
export const US_UNITS: Units = { distance: 'ft', speed: 'mph', money: 'usd', temp: 'f' }
const METRIC_UNITS: Units = { distance: 'm', speed: 'kmh', money: 'krw', temp: 'c' }
/** 저장된 값을 읽는다. 항목이 이상하면 미국식. 한꺼번에 고르던 옛 값('us'·'metric')도 받는다 */
export function readUnits(raw: unknown): Units {
  if (raw === 'metric') return { ...METRIC_UNITS }
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return Object.fromEntries((Object.keys(US_UNITS) as (keyof Units)[]).map(k => [k, r[k] === METRIC_UNITS[k] ? METRIC_UNITS[k] : US_UNITS[k]])) as Units
}
let current: Units = US_UNITS
export const setUnits = (u: Units): void => { current = u }

const M_PER_FT = 0.3048, KMH_PER_MPH = 1.609344
/** 원으로 볼 때 쓰는 고정 환율(1달러) */
export const KRW_PER_USD = 1400

const fix = (x: number, digits: number) => (digits ? x.toFixed(digits) : String(Math.round(x)))

/** 거리(피트)의 지금 단위 값 */
export const distNum = (ft: number): number => (current.distance === 'm' ? ft * M_PER_FT : ft)
export const distUnit = (): string => (current.distance === 'm' ? 'm' : 'ft')
/** 거리(피트) → "395 ft" 또는 "120 m". 미터는 피트보다 3배쯤 커서 같은 자릿수면 소수 한 자리를 더 쓴다 */
export const dist = (ft: number, digits = 0): string => `${fix(distNum(ft), current.distance === 'm' && digits === 0 && Math.abs(ft) < 30 ? 1 : digits)} ${distUnit()}`

/** 속도(mph)의 지금 단위 값 */
export const speedNum = (mph: number): number => (current.speed === 'kmh' ? mph * KMH_PER_MPH : mph)
export const speedUnit = (): string => (current.speed === 'kmh' ? 'km/h' : 'mph')
/** 속도(mph) → "95.0 mph" 또는 "152.9 km/h" */
export const speed = (mph: number, digits = 1): string => `${fix(speedNum(mph), digits)} ${speedUnit()}`

/** 기온(섭씨) → "72°F" 또는 "22°C" */
export const temp = (c: number): string => (current.temp === 'c' ? `${Math.round(c)}°C` : `${Math.round(c * 9 / 5 + 32)}°F`)
/** 문장 속 섭씨 기온("21°C", "11~20°C", "13℃")을 지금 단위로 바꾼다. 섭씨면 그대로 */
export function localizeTemp(text: string): string {
  if (current.temp === 'c') return text
  const f = (c: string) => String(Math.round(Number(c) * 9 / 5 + 32))
  return text.replace(/(-?\d+)(?:~(-?\d+))?(?:°C|℃)/g, (_, a: string, b?: string) => `${f(a)}${b ? `~${f(b)}` : ''}°F`)
}

/** 원 금액 문구: 1억 이상은 "10.9억 원", 그 밖은 "3,500만 원" */
function won(krw: number): string {
  if (Math.abs(krw) >= 1e8) return `${+(krw / 1e8).toFixed(1)}억 원`
  return `${Math.round(krw / 1e4).toLocaleString('ko-KR')}만 원`
}
/** 금액(천 달러) → "78만 달러" 또는 "10.9억 원" */
export const money = (k: number): string => (current.money === 'krw' ? won(k * 1000 * KRW_PER_USD) : `${+(k / 10).toFixed(1)}만 달러`)

/** 저장된 문장을 지금 단위로(금액·기온) */
export const localize = (text: string): string => localizeTemp(localizeMoney(text))

/** 문장 속 달러 금액("2,500만 달러", "1.2억 달러")을 지금 단위로 바꾼다. 달러면 그대로 */
export function localizeMoney(text: string): string {
  if (current.money !== 'krw') return text
  return text.replace(/(\d[\d,]*(?:\.\d+)?)(억|만) 달러/g, (_, n: string, unit: string) => won(Number(n.replace(/,/g, '')) * (unit === '억' ? 1e8 : 1e4) * KRW_PER_USD))
}
