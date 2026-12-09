import type { Level } from '../data/teams'
import type { Position } from '../sim/types'

export const SEASON_START = { month: 3, day: 27 }
export const GAMES_PER_LEVEL: Record<Level, number> = { MLB: 162, AAA: 150, AA: 138, 'A+': 120, A: 120, ROK: 60 }
export const SERIES_LEN = 3
export const SERIES_COUNT = 54
export const ROK_FIRST_SERIES = 18
export const ALLSTAR_AFTER_SERIES = 31
export const isTravelAfter = (k: number): boolean => k % 5 === 1 || k % 5 === 3

// 임시 규칙(계획 4가 교체): 모든 구단·레벨 명단은 26명 고정
export const ROSTER_SIZE = 26
export const HITTER_SLOTS: Position[] = ['C', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'SS', 'CF', '3B']
export const PITCHER_COUNT = 13
export const ROTATION_SIZE = 5

export const POSITION_KO: Record<Exclude<Position, 'P'>, string> = {
  C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자',
}
