import { normal, type Rng } from './rng'
import type { Climate, Team } from '../data/teams'

export type Weather = { tempC: number; windOut: number; rain: boolean; indoor: boolean }

const MONTH_TEMP: Record<number, number> = { 3: 8, 4: 11, 5: 16, 6: 22, 7: 25, 8: 24, 9: 20, 10: 13, 11: 9 }
const CLIMATE_ADJ: Record<Climate, number> = { cold: 0, mild: 3, hot: 7 }
export const INDOOR: Weather = { tempC: 22, windOut: 0, rain: false, indoor: true }

export function rollWeather(rng: Rng, team: Team, month: number, rainRate = 0.06): Weather {
  if (team.roof !== 'open') return { ...INDOOR }
  return {
    tempC: Math.round(normal(rng, (MONTH_TEMP[month] ?? 20) + CLIMATE_ADJ[team.climate], 4)),
    windOut: rng.next() * 2 - 1,
    rain: rng.next() < rainRate,
    indoor: false,
  }
}

export const hrMultiplier = (w: Weather): number => (w.indoor ? 1 : 1 + 0.01 * (w.tempC - 22) + 0.1 * w.windOut)
