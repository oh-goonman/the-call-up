import { normal, type Rng } from './rng'
import { speed } from '../units'
import type { Climate, Team } from '../data/teams'

/**
 * windMph·windDir: 바람 세기와 부는 쪽(구장 기준 각도: 0° 좌측 파울 라인 쪽, 45° 중견수 쪽(순풍), 90° 우측 파울 라인 쪽, 225° 홈 쪽(역풍)).
 * windOut은 중견수 방향 성분을 −1~1로 둔 옛 값(호환용). windMph가 없으면 windOut으로 순풍·역풍만 있는 바람으로 본다.
 */
export type Weather = { tempC: number; windOut: number; rain: boolean; indoor: boolean; windMph?: number; windDir?: number }

const MONTH_TEMP: Record<number, number> = { 3: 8, 4: 11, 5: 16, 6: 22, 7: 25, 8: 24, 9: 20, 10: 13, 11: 9 }
const CLIMATE_ADJ: Record<Climate, number> = { cold: 0, mild: 3, hot: 7 }
export const INDOOR: Weather = { tempC: 22, windOut: 0, rain: false, indoor: true }
/** 실외 바람의 최대 세기(mph). 0~최대 사이에서 고르고, 방향은 아무 쪽이나 */
export const WIND_MAX = 8
/** 세기·방향으로 바람을 만들고 옛 값(windOut: 중견수 방향 성분 ÷ 5 mph)을 함께 채운다 */
export const windOf = (mph: number, dir: number): Pick<Weather, 'windMph' | 'windDir' | 'windOut'> =>
  ({ windMph: Math.round(mph * 10) / 10, windDir: Math.round(dir), windOut: Math.max(-1, Math.min(1, (mph * Math.cos(((dir - 45) * Math.PI) / 180)) / 5)) })
/** 화면용 바람 설명: 세기와 순풍·역풍, 좌우 방향 */
export function windText(w: Weather): string {
  if (w.indoor) return '바람 없음'
  const mph = w.windMph ?? Math.abs(w.windOut) * 5, dir = w.windMph !== undefined ? (w.windDir ?? 45) : w.windOut >= 0 ? 45 : 225
  if (mph < 1) return '바람 거의 없음'
  const r = ((dir - 45) * Math.PI) / 180, out = mph * Math.cos(r), side = mph * Math.sin(r)
  const parts = [Math.abs(out) >= 1 ? (out > 0 ? '외야로(순풍)' : '홈 쪽으로(역풍)') : '', Math.abs(side) >= 1 ? (side > 0 ? '좌→우' : '우→좌') : ''].filter(Boolean)
  return `바람 ${speed(mph, 0)} ${parts.join('·')}`
}

export function rollWeather(rng: Rng, team: Team, month: number, rainRate = 0.06): Weather {
  if (team.roof !== 'open') return { ...INDOOR }
  return {
    ...windOf(rng.next() * WIND_MAX, rng.next() * 360),
    tempC: Math.round(normal(rng, (MONTH_TEMP[month] ?? 20) + CLIMATE_ADJ[team.climate], 4)),
    rain: rng.next() < rainRate,
    indoor: false,
  }
}

export const hrMultiplier = (w: Weather): number => (w.indoor ? 1 : 1 + 0.01 * (w.tempC - 22) + 0.1 * w.windOut)
