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
export const ROSTER_FORTY = 40
export const ACTIVE_SIZE = 26
export const PITCHER_ACTIVE_MAX = 13
export const IL_MIN_DAYS = { hitter: 10, pitcher: 15 } as const
export const IL_LONG_DAYS = 60                // 남은 일수가 이 이상이면 60일 IL(40인에서 빠짐)
export const SERVICE_DAYS_PER_YEAR = 172
export const OPTION_YEARS = 3
export const OPTION_MINOR_DAYS = 20           // 한 해 이 일수 이상 마이너 = 옵션 1년분 소진
export const CONSENT_SERVICE_YEARS = 5        // 서비스 연차가 이 이상이면 마이너 강등에 본인 동의 필요
export const HITTER_SLOTS: Position[] = ['C', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'SS', 'CF', '3B']
export const PITCHER_COUNT = 13
export const ROTATION_SIZE = 5

export const POSITION_KO: Record<Exclude<Position, 'P'>, string> = {
  C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자',
}
export const DFA_DAYS = 7
export const TRADE_DEADLINE = { month: 7, day: 31 }
export const GM_INTERVAL_DAYS = 14
export const GM_SWAP_MARGIN = 3
export const GM_DFA_MARGIN = 6
export const CLAIM_MARGIN = 2
export const TRADE_MARGIN = 1.5
export const TRADES_PER_CHECK = 6
