import type { Level, Nationality } from '../data/teams'
import { leagueById, type LeagueId } from '../data/leagues'
import type { Position } from '../sim/types'

export const SEASON_START = { month: 3, day: 27 }
/** 개방 구장 경기 하나의 확률. ppd 경기 전 순연, stop 경기 중 중단. legacy는 달력 2 이전 저장의 올해 시즌 */
export const RAIN = { ppd: 0.015, stop: 0.01, legacy: 0.06 }
export const MINOR_DOUBLEHEADER_INNINGS = 7
export const GAMES_PER_LEVEL: Record<Level, number> = { MLB: 162, AAA: 150, AA: 138, 'A+': 132, A: 132, ROK: 60 }
export const SERIES_LEN = 3
export const SERIES_COUNT = 54
export const ROK_FIRST_SERIES = 18
export const ALLSTAR_AFTER_SERIES = 31
export const isTravelAfter = (k: number): boolean => k % 5 === 1 || k % 5 === 3

// 임시 규칙(계획 4가 교체): 모든 구단·레벨 명단은 26명 고정
export const ROSTER_FORTY = 40
export const ACTIVE_SIZE = 26
export const TRAVEL_MIN_HOURS = 2 // MLB 경기장이 이만큼 이상 시차가 나는 곳으로 바뀌면
export const TRAVEL_FATIGUE = 5
/** 감독은 from부터 확률적으로 야수를 쉬게 한다(lineup의 REST_FATIGUE면 반드시). core는 전력 핵심인 내 선수 */
export const REST = { from: 60, catcher: 45 }
/** 정기 휴식: N경기에 한 번 쉰다. N은 선수마다 범위 안에서 정해진다. 나이 든 선수는 더 자주, 내 핵심 선수는 덜 쉰다 */
export const REST_PLAN = { period: [20, 40], catcher: [8, 16], oldAge: 33, older: 0.8, core: 1.3 }
export const AUTO_REST_FATIGUE = 70 // 빠르게 넘길 때 그날 쌓일 피로(훈련 + 경기 예상)를 더해 이 값에 닿으면 훈련 대신 쉰다
export const AUTO_GAME_FATIGUE = 6 // 빠르게 넘길 때 경기 하나로 쌓일 것으로 보는 피로
export const SEPTEMBER = 9 // 9월부터 정규시즌 끝까지 투수·야수 1명씩 확장
export const IL_MIN_DAYS = { hitter: 10, pitcher: 15 } as const
/** 부상 확률을 시점별로 나눈 몫. 훈련하지 않는 AI 선수는 경기 중·경기 후 몫을 다 가진다 */
export const INJURY_SHARE = { game: 0.45, after: 0.35, training: 0.15, aiGame: 0.6, aiAfter: 0.4 } as const
/** AI 선수의 경기 중·경기 후 부상 확률 배수: 메이저 IL 등록이 실제(한 시즌 약 780회)에 맞게. 내 선수의 부상 빈도는 따로 둔다 */
export const AI_INJURY_SCALE = 3
/** AI 선수의 출전과 상관없는 하루 부상 위험 배수(연습·몸 관리 중의 부상). 경기 중·경기 후 부상만 있으면 많이 뛰는 주전에게 몰려서 나눈다 */
export const AI_DAILY_RISK = 3
export const CAMP_AI_RISK = 3                 // 다른 구단의 캠프 부상 배수. 구단당 한 주 0.4명(내 구단 캠프 경기의 실측)
export const REHAB_MIN_DAYS = 11             // 이 이상 다치면 나은 뒤 한 단계 아래에서 재활 경기
export const REHAB_DAYS = { hitter: 7, pitcher: 14 } as const
export const IL_LONG_DAYS = 60                // 남은 일수가 이 이상이면 60일 IL(40인에서 빠짐)
export const SERVICE_DAYS_PER_YEAR = 172
export const OPTION_YEARS = 3
export const OPTION_MINOR_DAYS = 20           // 한 해 이 일수 이상 마이너 = 옵션 1년분 소진
export const OPTION_ASSIGNMENTS_MAX = 5
export const OPTION_RECALL_DAYS = { hitter: 10, pitcher: 15 } as const
export const HITTER_SLOTS: Position[] = ['C', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'SS', 'CF', '3B']
export const PITCHER_COUNT = 13
export const INFIELD: Position[] = ['1B', '2B', '3B', 'SS']
export const OUTFIELD: Position[] = ['LF', 'CF', 'RF', 'DH']
/** 클럽마다 반드시 두는 야수 자리. 여기에 내야 1, 외야·지명타자 1을 더하고 남는 자리는 포수가 아닌 아무 자리(대표팀은 HITTER_SLOTS 그대로) */
export const CORE_SLOTS: Position[] = ['C', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH']
/** 레벨별로 26명(HITTER_SLOTS + 투수 13명) 위에 더 두는 인원. 야수 포지션은 팀마다 다르다 */
export const EXTRA_SLOTS = { MLB: { hit: 0, pit: 0 }, AAA: { hit: 1, pit: 1 }, AA: { hit: 1, pit: 1 }, 'A+': { hit: 2, pit: 2 }, A: { hit: 2, pit: 2 }, ROK: { hit: 4, pit: 5 } }
export const ROTATION_SIZE = 5
/** 선발 투수의 자리 가치(능력 척도, 보직 가치 PEN.value와 같은 자리에 더한다). 선발은 불펜보다 이닝을 몇 배 던지고, 체력이 선발 자격(로테이션은 체력 상위 ROTATION_SIZE명)을 만든다 */
export const STARTER_VALUE = 2

export const POSITION_KO: Record<Exclude<Position, 'P'>, string> = {
  C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자',
}
export const POSITION_OFFER_GAP = 30 // 시즌 중 감독의 포지션 권유 간격(일)
export const LEARN_MAX = 2, LEARN_DONE = 45, LEARN_BASE = 20, LEARN_SIMILAR = 0.4  // 동시에 익히는 구종 수, 다 익힌 것으로 보는 숙련도, 새 구종 시작 숙련도(20 + 같은 계열 최고의 40%)
export const PITCH_OFFER_GAP = 30 // 시즌 중 코치의 구종 제안 간격(일)
export const CONVERT_SKILL = 40      // 포지션을 바꿨을 때의 시작 숙련도
export const ABANDONED_SKILL = 60    // 포지션을 바꿔 버린 자리는 이 값까지 낮아진다(훈련·선발에서 빠짐)
export const EXPAND_START_CAP = 60   // 확대는 가까운 자리라도 이 값부터 익힌다
/** 레벨별 팀 운영 방침: 선발 몫을 팀 성적·선수 육성·상위 레벨 준비에 나누는 비중(합 1). 포스트시즌은 팀 성적만 본다 */
export const LEVEL_GOALS: Record<Level, { team: number; dev: number; prep: number }> = {
  MLB: { team: 0.85, dev: 0.15, prep: 0 }, AAA: { team: 0.2, dev: 0.25, prep: 0.55 }, AA: { team: 0.15, dev: 0.5, prep: 0.35 },
  'A+': { team: 0.1, dev: 0.65, prep: 0.25 }, A: { team: 0.05, dev: 0.8, prep: 0.15 }, ROK: { team: 0.05, dev: 0.9, prep: 0.05 },
}
/** 경기 운영의 육성 방침. 키우는 선발의 투구 수, 감독 색이 옅은 만큼 따르는 구단 공통 투구 수, 키우는 주자의 도루 적극성과 그 대상 주력,
 *  마이너에서 키우는 불펜 투수가 연달아 나서는 날의 상한(보통은 3일) */
export const DEV_OPS = { pitches: 85, neutralPitches: 97, steal: 70, speed: 55, penStreak: 2 }
/** 감독(LLM)의 선발 투구 수 한도가 규칙 값에서 벗어날 수 있는 폭 */
export const CALL_PITCH_SPAN = 10
export const DEV_AGE = 25             // 육성 몫을 받는 나이 상한
export const FORTY_PREP_BONUS = 3     // 상위 준비 평가에서 40인 명단 선수에게 더하는 점수
/** 내 선수의 덜 익은 주 포지션·연습 자리에 최소한 돌아가는 선발 몫, 그리고 선발 없이 지나는 경기 수의 상한(건강하면 벤치에만 두지 않는다) */
export const MY_TURN = { learning: 0.4, practice: 0.2, idleGames: 4, youngIdleGames: 2 }   // youngIdleGames: 마이너의 DEV_AGE 이하(3경기에 1번)
export const BACKUP_GAP = 3          // 화면의 오버롤 차이가 이 안이면 backup 보장
export const GAME_SKILL_GAIN = 0.5   // 선발 한 경기에 오르는 숙련도(화면에는 정수만 보인다)
export const TRAIN_SKILL_GAIN = 1.0  // 수비 훈련 한 번에 오르는 숙련도(숙련도가 낮을 때. 높을수록 trainTaper만큼 줄어든다)
export const FOCUS_EXP = 5       // 비시즌 약점 과제: 훈련 하루마다 그 능력치에 더 쌓이는 경험치(한 겨울 약 +1점)
export const TRAIN_PITCH_GAIN = 1.0  // 투구 훈련 한 번에 고른 계열 구종들의 숙련도가 오르는 양(같음)
export const TRAIN_TAPER_FROM = 40    // 이 숙련도부터 훈련 효과가 줄기 시작한다
/** 훈련 효과의 감쇠: 숙련도가 TRAIN_TAPER_FROM 이하면 1배, 그 위로는 상한(100)에 가까울수록 줄어 100에서는 0.1배. 한 비시즌(40번)이면 50이 70대 중반(약 74)이 된다 */
export const trainTaper = (v: number): number => (v <= TRAIN_TAPER_FROM ? 1 : Math.max(0.1, (100 - v) / (100 - TRAIN_TAPER_FROM)))
export const GAME_SKILL_CAP = 80     // 선발 출전만으로 오르는 숙련도 상한
export const OPTION_CONSENT_SERVICE = 5     // 이 서비스 연차부터 마이너행을 거부할 수 있다
export const VETERAN_DFA_PERF = -2          // 거부하는 선수는 성적 점수가 이 이하면 DFA한다
export const DFA_TRADE_CHANCE = 0.3         // DFA 선수를 원하는 우승권 팀이 트레이드로 데려갈 확률
export const QO_SIGN_DISCOUNT = 0.9         // QO를 거절한 선수에게 다른 팀이 내는 비율(지명권을 잃으므로)
export const DFA_DAYS = 7
export const DRAFT_LOTTERY_PICKS = 6            // 플레이오프 탈락 팀 대상 추첨 픽 수
export const LOTTERY_BLOCK_PICK = 10              // 추첨 제한에 걸린 팀이 올 수 있는 가장 앞 순번
export const DRAFT_LOTTERY_ODDS = [16.5, 16.5, 16.5, 13.25, 10, 7.5, 5.5, 3.9, 2.7, 1.8, 1.1, 0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3] // 나쁜 성적 순 (MLB 추첨 확률, %)
export const TRADE_DEADLINE = { month: 7, day: 31 }
export const GM_INTERVAL_DAYS = 14
export const GROWTH_WEEKS = 49                // 한 해에 성장이 도는 주 수(정규시즌+포스트시즌+비시즌 20주)
export const GM_SWAP_MARGIN = 3
/** 28~30·31~33·34세 이상의 한 해 나이 효과(능력치 점수, 모든 선수) */
export const AGING = { late20s: -0.5, early30s: -1.2, mid30s: -2.0 }
/** AI 선수(내 선수 제외)의 한 해 성장 몫(능력치 점수): 내 선수가 훈련으로 크는 만큼 AI는 경기 경험으로 큰다. 이게 없으면 마이너에서 메이저 자리를 이어받을 선수가 크지 않아 리그 실력이 해마다 떨어진다 */
export const AI_DEV = { young: 0.3, youngAge: 24, mid: 0.15, midAge: 26 }
/** AI 선수의 성장분(나이로 오르는 몫 + 경기 경험)에 곱하는 출전량 배율: base + per × (내 출전량 ÷ 같은 무리 평균, 많아야 cap). 무리 평균이 1이 되게 다시 나눈다. 팀이 games경기를 치르기 전에는 1 */
export const DEV_PLAY = { base: 0.6, per: 0.4, cap: 2, games: 20 }
export const aiDev = (age: number): number => (age <= AI_DEV.youngAge ? AI_DEV.young : age <= AI_DEV.midAge ? AI_DEV.mid : 0)
/** AI 구단이 승격·대체 콜업·9월 확대 후보를 견줄 때 젊은 유망주에게 주는 가산점: age살보다 한 살 어릴 때마다 perYear */
export const YOUTH_CALLUP = { age: 27, perYear: 1.0 }
/** 메이저에서 뛴 적 없는 선수(데뷔 전)에게 승격·대체 콜업·9월 확대 후보 비교에서 더하는 점수, 한 번 점검에 구단이 바꾸는 최대 인원 */
export const DEBUT_BONUS = 1.5
export const GM_SWAPS = 3
export const youthBonus = (age: number): number => Math.max(0, YOUTH_CALLUP.age - age) * YOUTH_CALLUP.perYear
export const GM_DFA_MARGIN = 6
export const CLAIM_MARGIN = 2
export const TRADE_MARGIN = 1.5
export const CASH_PER_POINT = 2000          // 트레이드 가치 1점 = 200만 달러(K$)
export const RETAIN_PCTS = [0.25, 0.5, 0.75] as const // 연봉 분담 비율 후보
export const RETAIN_MIN_SALARY_K = 2000    // 이 연봉 이상일 때만 분담
export const PACKAGE_CHANCE = 0.4          // 파트너마다 유망주 패키지를 먼저 볼 확률
export const PROSPECT_BASE = 48            // 유망주 값은 예상 능력치가 이 점수를 넘는 만큼
export const PROSPECT_WEIGHT = 0.5
export const PROSPECT_AGE_END = 28        // 이 나이면 더 클 여지가 없다
export const PICK_REBUILD_MULT = 1.4         // 리빌딩 팀은 유망주를 더 치고, 우승을 노리는 팀은 덜 친다
export const PICK_CONTEND_MULT = 0.8
export const TRADES_PER_CHECK = 6
/** 시즌 중 트레이드 일정: 마감 주(마감일 앞 DEADLINE_DAYS일)에는 날마다 DEADLINE_PER_DAY건까지, 그 전에는 GM 점검 날 EARLY_PER_CHECK건까지(실제로도 대부분 마감 주에 몰린다) */
export const TRADE_SEASON = { deadlineDays: 8, perDay: 8, early: 2 }
export const MIN_SALARY_K = 780             // 천 달러 단위. 2022–2026 MLB 노사협약의 2026년 최저 연봉
export const MINOR_SALARY_K = 60
/** 2023 마이너 협약의 연간 최저 보수(K$). 40인 밖 선수에게 적용한다. */
export const MINOR_LEVEL_SALARY_K: Record<Exclude<Level, 'MLB'>, number> = { ROK: 19.8, A: 26.2, 'A+': 27.3, AA: 27.3, AAA: 35.8 }
export const CONTRACT_MAX_YEARS = 15
export const AI_CONTRACT_MAX_YEARS = 7
export const ARB_MIN_SERVICE = 3
export const SUPER_TWO_SHARE = 0.22 // 서비스 2년차 중 상위 비율은 한 해 일찍 연봉 조정
export const FA_SERVICE_YEARS = 6
export const ARB_FACTOR = [0.25, 0.4, 0.6]   // 조정 1·2·3년차 연봉 = 시장 가치 × 이 값(조정 선수 1인당 평균 약 500만 달러)
export const ARB_MAX_K = 32_000      // 실제 조정 최고액(2026 스쿠발 3,200만 달러)
export const MARKET_CAP_K = 60_000   // 실제 연평균 최고액 수준(2026 터커 6,000만 달러)
export const MARKET_BASE_OVERALL = 48
export const MARKET_K = 380   // 능력치 70은 약 4,650만. 여러 해 진행해도 구단 연봉 총액이 예산 안팎에 머물고 사치세 구단이 6~9곳이게 맞췄다(npm run lab -- nations)
export const MARKET_EXP = 1.55
export const UTILITY_BONUS = 2
export const AGE_DECLINE_START = 32
export const AGE_DECLINE_PER_YEAR = 0.04
// 구단 예산(연봉+사치세 한도): 실제 시장 규모에 따른 다섯 등급. 게임마다 ±TEAM_BUDGET_JITTER
const tier = (budgetK: number, ids: string) => ids.split(' ').map(id => [id, budgetK] as const)
export const TEAM_BUDGET_K: Record<string, number> = Object.fromEntries([
  ...tier(350_000, 'LAD NYM NYY'),
  ...tier(270_000, 'PHI TOR BOS SD HOU TEX CHC'),
  ...tier(210_000, 'ATL SF ARI LAA SEA DET'),
  ...tier(160_000, 'BAL STL KC MIN MIL CLE CIN COL'),
  ...tier(120_000, 'TB PIT MIA CWS ATH WSH'),
])
export const TEAM_BUDGET_JITTER = 0.05
export const INITIAL_SPEND = 0.95             // 새 게임의 구단 연봉 총액 = 예산 x 이 값
export const TEAM_BUDGET_MID_K = 210_000     // 입단 제안에서 부유한 구단인지 가르는 기준
export const FA_SIGN_MARGIN = 3
export const FA_RETIRE_AGE = 37
export const FA_ASK_SPREAD = 0.1
export const FA_POOL_MAX = 60
export const AGENT_EVAL_SPREAD = 0.2
export const FA_OFFERS_MAX = 5
export const FA_REPLY_DAYS = 2               // 시즌 중 FA 제안을 생각할 수 있는 날 수
export const NEG_ROUNDS = 3
export const AGENT_ASK = [1.15, 1.05, 0.97]   // 위임 협상의 라운드별 요구 = 에이전트 추정 중앙값 x 이 값
export const AGENT_EXTEND_DAY = 60            // 방침이 연장이면 정규시즌 이날부터 에이전트가 요청한다
export const NEG_COUNTER = [0.85, 0.9, 0.95]
export const NEG_BREAK_SLOPE = 1.5
export const NEG_BREAK_ROUND = 0.1
export const NEG_PUSH_RATIO = 1.2
export const NEG_NEED_BONUS = 0.1
export const MAX_AGE_FOR_YEARS = 38
export const ARB_FILING = 0.85
export const ARB_CAP_RATIO = 1.1             // 조정 협상 한도 = 청문회 기준액의 이 배
export const NEG_AFFORD_FLOOR = 0.7           // FA: 시장 가치의 이 비율도 못 주는 팀은 제안하지 않는다
export const FA_STAR_VALUE_K = 20_000         // 시장 가치가 이 이상(퀄리파잉 오퍼급)인 확실한 보강은 예산을 넘겨서라도 잡는다
export const NEG_TRUST_DIVISOR = 500          // 신뢰 50 기준, 차이/이 값만큼 한도가 오르내린다
export const NEG_TRUST_BREAK = -5
export const NEG_TRUST_PUSH = -3
export const OUTRIGHT_REFUSE_SERVICE = 3    // 이 서비스 연차부터(또는 두 번째 아웃라이트부터) 거부하고 FA 가능
export const MINOR_OPTOUT_SERVICE = 6       // 마이너 계약 옵트아웃: 서비스 연차
export const MINOR_OPTOUT_DATES = [{ month: 3, day: 27 }, { month: 5, day: 1 }, { month: 6, day: 1 }]
export const MINOR_OFFERS = 3
export const MINOR_OFFER_MARGIN = 5          // AAA 평균 - 이 값 이상이면 마이너 계약 제안
export const NEG_TRUST_VETO = -3              // 트레이드 거부
export const VETO_SERVICE = 10                // 10-5 거부권: 서비스 연차
export const VETO_TEAM_YEARS = 5              // 10-5 거부권: 한 구단 연속 연수
export const NEG_BREAK_MAX = 0.9
export const DEFER_MAX_PCT = 0.5              // 유예할 수 있는 연봉 비율 상한
export const DEFER_PAY_YEARS = 5              // 계약 중간 시점부터 이 햇수에 걸쳐 지급한다고 본다
export const DEFER_RATE = 0.05                // 유예분 할인율(연)
export const INCENTIVE_P = { honor: 0.15, reached: 0.8, missed: 0.3 }   // 인센티브 지급 확률 추정
export const CLAUSE_PREMIUM = { clubOption: -0.04, playerOption: 0.04, mutualOption: 0, optOut: 0.06, noTrade: 0.04, noDemotion: 0.03 }
/** 시즌 중 재평가: 흐름·자리가 그 날수만큼 이어져야 하고, 면담 뒤 holdDays는 그대로, 시즌에 max번까지 바뀐다 */
export const MID_REVIEW = { formDays: 30, standingDays: 14, holdDays: 30, max: 2, hot: 2, cold: -2, stayDays: 28,
  minPA: 100, minOuts: 60, proof: 1 } // 올 시즌 표본(타석·아웃)이 있고 성적 점수가 proof 이상이어야 올리고, −proof 이하여야 내린다
export const DRAFT_ROUNDS = 20
/** 비시즌에 이 나이를 넘긴 마이너 선수(40인·내 선수 제외)는 방출한다. 실제 레벨별 평균 나이를 유지하기 위한 상한 */
export const MINOR_AGE_CAP = { ROK: 22, A: 24, 'A+': 25, AA: 27, AAA: 31 } as const
/** 신인 자리를 비울 때 나이 1살을 overall 몇 점으로 칠지(21세 기준). 아직 못 큰 어린 선수가 먼저 밀리지 않게 */
export const INTAKE_AGE_WEIGHT = 3
export const DRAFT_SLOT_POINTS: [number, number][] = [[1, 10_500], [30, 3_100], [75, 1_100], [150, 450], [300, 180], [301, 150], [600, 150]] // [전체 순위, K$]
export const DRAFT_AGE: [number, number] = [18, 22]
export const INTL_AGE: [number, number] = [16, 24]
export const INTL_BONUS_MIN_K = 10
export const INTL_BONUS_MAX_K = 5_000
export const DRAFT_SCORE_SD = 15             // 내 입단 평가: 작을수록 능력치 차이가 순위·계약금에 크게 반영된다
export const DRAFT_TOP_BONUS = 8             // 1순위 신인 평균 = ROK 평균 + 이 값
export const DRAFT_LAST_BONUS = -8           // 마지막 순위. 사이는 선형
export const INTL_AGE_NEW: [number, number] = [16, 18]
export const INTL_MEAN_BONUS = [4, 2, 0, -1, -2, -3]   // 길이 = 팀당 국제 계약 수
export const RULE5_YOUNG_AGE = 18            // 이 나이 이하로 입단하면 룰5 자격이 한 해 늦다
export const RULE5_YEARS_YOUNG = 5
export const RULE5_YEARS_OLD = 4
export const RULE5_RESERVE = 38            // 마이너 룰5: 40인 밖 자격자 중 평가순으로 보호하는 수
export const RULE5_MINOR_PICKS = 2       // 마이너 룰5: 구단당 지명(그리고 잃는) 수의 상한
export const RULE5_MARGIN = 4                // 룰5 선수는 AAA 후보가 GM_SWAP_MARGIN에 이만큼 더 나아야 반환한다
export const MINOR_FA_SEASONS = 6            // MLB 시즌을 뺀 프로 시즌 수
export const MINOR_FA_MOVE_PCT = 0.5         // 마이너 FA 대상자 중 팀을 옮기는 비율
export const CBT_THRESHOLD_K = 244_000      // 2026년 실제 기준
export const CBT_TAX_RATES = [0.2, 0.3, 0.5] as const // 처음, 2년 연속, 3년 이상 초과
/** 기준을 from 넘게 초과한 구간에 더 매기는 비율. repeat는 연속 초과 */
export const CBT_SURCHARGES = [
  { from: 20_000, first: 0.12, repeat: 0.12 }, { from: 40_000, first: 0.425, repeat: 0.45 }, { from: 60_000, first: 0.6, repeat: 0.6 },
] as const
export const CBT_HARD_OVER_K = 40_000       // 기준을 이만큼 넘으면 1라운드 지명 순번 하락
export const CBT_PICK_DROP = 10
export const ROOKIE_MAX_AB = 130            // 신인 자격: 지난 시즌까지의 타수
export const ROOKIE_MAX_OUTS = 150          // 신인 자격: 지난 시즌까지의 아웃(50이닝)
export const ROOKIE_MAX_DAYS = 45           // 개막 시 서비스 일수가 이 이하면 신인
export const PPI_MAX_AGE = 25
export const QO_TOP_N = 125
export const REVENUE_PAYEE_BUDGET_K = 160_000   // 예산이 이 이하면 수익 분배를 받는 구단으로 친다
export const QO_BIG_CONTRACT_K = 50_000       // 계약 총액이 이 이상이면 받는 구단의 보상이 1라운드 바로 뒤
export const QO_OFFER_RATIO = 0.9           // 시장 가치가 QO의 이 배 이상이면 구단이 제시
export const QO_ACCEPT_RATIO = 1.1          // AI 선수는 시장 가치가 QO의 이 배 미만이면 수락
export const DECLINED_BENCH_EVERY = 3        // 막힌 자리 권유를 거절하면 이 날 간격으로 선발에서 뺀다
/** 감독·프런트 신뢰 평균(50이 기준)이 승강 점수를 이만큼까지 올리거나 내린다 */
export const TRUST_BONUS_MAX = 3
/** 감독은 주마다 성적을 본다: 기대 신뢰 = 50 + 성적 점수(−4~4) × per. 차이의 pull만큼(최대 step) 다가가고, 대답으로는 기대 신뢰 + slack까지만 오른다 */
/** 프런트는 4주마다 같은 기대 신뢰에 frontStep까지만 다가간다 */
export const TRUST_PERF = { per: 10, pull: 0.25, step: 5, slack: 5, frontStep: 2 }
/** 코치 신뢰의 목표값 = base + effort×(최근 window일 중 훈련한 날의 비율) + growth×(올 시즌 능력치 평균 증가/growthScale, −1/3~1).
 *  매주 남은 차이의 pull만큼, 최대 step씩 다가간다. 목표+slack보다 높으면 overStep까지 내려온다. 기록이 minDays보다 적으면 그대로 */
export const COACH_TRUST = { base: 30, effort: 45, growth: 15, growthScale: 3, window: 28, minDays: 7, pull: 0.2, step: 1.5, slack: 10, overStep: 3 }
/** 지금 클럽의 최근 games경기 중 most경기 이하만 뛰면 점수와 상관없이 내려보낸다 */
export const IDLE_DEMOTE = { hitter: { games: 10, most: 1 }, pitcher: { games: 15, most: 1 } }
/** 시즌 중 내 선수 평가에 섞는 최근 성적: 비중과, 최근으로 보는 타석(타자)·아웃(투수) */
export const EVAL_RECENT = { weight: 0.25, pa: 40, outs: 30 }
/** 선발 선택에서는 성적 보정(±4)을 이 비율만 반영한다. 크게 두면 잠깐의 부진으로 주전이 밀려난다 */
export const LINEUP_FORM_WEIGHT = 1
export const MOVE_MIN_GAMES = { hitter: 20, pitcher: 5 }   // 지금 레벨에서 이만큼 뛰어야 승격·강등한다
export const UNPLAYED_TRADE_P = 0.1          // 그만큼 뛰기 전에 구단이 트레이드를 골랐을 때 실제로 하는 확률
export const SAME_YEAR_TRADE_P = 0.05        // 팀에 온 해에 그렇게 할 확률
/** 승격하려면 지금 레벨에서 뛰어야 하는 경기 수(지난 해 포함). 강등은 MOVE_MIN_GAMES */
export const PROMOTE_MIN_GAMES: Record<'hitter' | 'pitcher', Record<Level, number>> = {
  hitter: { ROK: 20, A: 60, 'A+': 60, AA: 80, AAA: 50, MLB: 0 },
  pitcher: { ROK: 5, A: 12, 'A+': 12, AA: 15, AAA: 10, MLB: 0 },
}
/** 메이저로 승격하려면 내 포지션 메이저의 가장 약한 선수보다 이만큼 나아야 한다 */
export const MLB_PROMOTE_MARGIN = 2
/** 아래 레벨에서 낸 좋은 성적은 한 단계마다 이 비율로, 윗 레벨의 부진도 이 비율로 반영한다 */
export const LEVEL_STAT_DISCOUNT = 0.5

/** 감독·코치·기자 대화의 발생 조건과 효과 */
/** 부진 진단 대화의 조치 효과(자신감·부담감은 −5~5 척도) */
/** 부진 진단 대화의 효과. 자신감 쪽(talk·train·trust·check·accept)은 mend 동안 부진이 식는 지수에 더하는 값(신뢰 50 기준), 부담감 쪽(relax·own)은 calm 동안 목표 부담감에서 빼는 값 */
export const SLUMP_FX = { talk: 1.5, train: 0.7, relax: 2, own: 0.8, trust: 1.0, check: 0.5, accept: 0.5, days: 7 } as const

export const TALK = {
  complain: { recheck: 7, managerTrust: -1, managerGap: 30 },   // 프런트 통보에 이의 제기: 7일 뒤 재점검, 감독 신뢰 -1(30일에 한 번)
  logLimit: 200,
  minLog: 7,                                                      // 지금 클럽 기록이 이보다 적으면 대화가 없다
  lightPerDay: 2,
  shortHit: { games: 5, ab: 12, slump: 0.1, hot: 0.4 },          // 부진은 미만, 호조는 이상
  longHit: { games: 30, ab: 90, slump: 0.2, hot: 0.3 },
  shortPitch: { starts: 2, slumpOuts: 12, slumpR: 5, hotOuts: 18, hotR: 2 },
  longPitch: { starts: 8, outs: 90, slumpEra: 6, hotEra: 3 },
  wait: { patience: 0.04, trust: 0.02, era: 25 },                // 타율 단위, era는 평균자책으로 바꾸는 배율
  baseline: { avg: 0.25, minAb: 100, scale: 0.6, cap: 0.03 },
  trustLine: { base: 50, firm: 20 },
  fire: { base: 0.4, span: 0.5, avgDiff: 0.1, eraDiff: 3, shortPitchSev: 0.5, usageSev: 0.5 },
  benched: { of: 5, starts: 4, streak: 3 },
  contact: { games: 15, pa: 50, kRate: 0.32 },
  power: { games: 20, ab: 60 },
  pitchTech: { starts: 3, outs: 27, bb9: 5, hr9: 2 },
  positionGain: 8,
  direction: { gap: 21, spread: 8, p: 0.8, even: 8 },          // 간격은 gap ~ gap+spread-1일. even: 능력 최고-최저가 이만큼 이하면 팀에 필요한 훈련도 권한다
  interviewP: { great: 1, bad: 0.5 },
  hitScore: 3, saveScore: 1,                                     // 팀 내 수훈 선수를 고를 때 타격 점수 배수, 세이브 가산
  scandalP: 0.4,
  effectDays: 14,
  trainingMult: 1.5,
  cool: { usage: 14, short: 14, long: 60, tech: 30, position: 21, interview: 5, controversy: 45, trade: 90 },  // 같은 주제 재발 방지(일). 훈련 방향은 주기가 따로
  debut: { days: 28, sitEvery: 3, rebuildEvery: 4, planDays: 56, stamina: 300 },   // 입단·이적 면담

  answer: {                                                       // 대답의 효과. 음수는 줄어든다
    accept: 2, refused: -3, lower: 3, ownForm: -4, boast: -2, honest: -3, cover: 3, popularity: 3, ownUpPop: 1, deflect: -3, deflectPop: 2,
    order: 3, restFatigue: -20, keepFatigue: 10, keepDays: 3, adaptDays: 3, fieldingExp: 6,
  },
  trade: {                                                        // 이적 요청
    bench: 10, proSeasons: 4, games: 60, pct: 0.42, service: 3, p: 0.5,
    front: -8, manager: -5, stay: 2,
    days: 30, every: 7, weekday: 3, tryP: 0.35,                   // 요청 중에는 dayIndex % every === weekday인 날 tryP로 시도
  },
  review: { day: 100, meet: 2, better: -5, p: 0.5 },             // 시즌 평가. p는 연장 협상이 열릴 확률
  medical: {
    rush: { mult: 0.75, risk: 1.6, days: 30 },                 // 복귀를 앞당기면 남은 일수가 줄고, 복귀 뒤 위험이 오른다
    longDays: 30,                                              // 긴 부상: 재활 대화와 복귀 뒤 적응 기간
    rust: { normal: 10, slow: 3 },
    hard: { p: 0.25, worse: 1.5, better: 0.8 },
    fatigue: { from: 80, cool: 10, risk: 1.5, days: 3 },
    wear: { cool: 20, risk: 1.3, days: 7, sit: 3, ease: 10 },   // 누적 피로 몸 관리(여는 값은 wear.ts의 WEAR.talk): 쉬면 sit경기 빠지고 누적 −ease, 괜찮다면 days일 부상 위험 ×risk
    checkup: { from: 30, gap: 60, spread: 15, train: 0.6, risk: 0.7, days: 21 }, // 간격은 gap ~ gap+spread-1일
  },
}

/** 불펜 보직 배정. 성적(−4~4)은 perfWeight배로 능력 적합도(0~100 척도)에 더한다 */
export const PEN = {
  days: 14,                   // 보직을 다시 정하는 간격
  rampApps: 2,                // 부상에서 돌아온 투수가 한 단계 위 보직으로 올라가는 데 필요한 좋은 등판(무자책) 수. 1자책·1이닝 이상은 그대로, 더 나쁘면 이만큼 깎는다
  perfWeight: 2,              // 성적 점수 배율
  sticky: 3,                  // 새 시즌 첫 배정에서 지난 보직을 이어 맡는 가산점
  swap: 1,                    // 시즌 중 자리를 맞바꾸는 성적 점수(perfWeight를 곱한 값): 올라갈 투수는 +이 값 이상, 맡던 투수는 −이 값 이하
  keep: 100,                  // 주중에 명단이 바뀌어 빈 자리만 채울 때의 가산점(남은 투수는 사실상 보직을 그대로 지킨다)
  leftBonus: 6,               // 원포인트: 좌투 가산
  saveChances: 3, saveRate: 0.75, saveSwing: 16, // 클로저: 세이브 기회가 이만큼 넘으면 (성공률−기준)×배율을 더한다
  openerP: 0.15,              // 선발이 충분해도 오프너를 쓰는 감독 성향의 구단 비율
  openerMinRelievers: 7,      // 오프너를 두려면 필요한 불펜 인원
  // 성적 평가·승강 판단·연봉에 더하는 보직 가치(능력 척도). 중요한 보직일수록 높다
  value: { closer: 3, setup: 2, oneout: 0, middle: 0, swing: 0.5, opener: 0, chase: -0.5, long: -1, mopup: -2 },
  // 보직 중요도: 성적 점수(좋든 나쁘든)에 곱한다. 접전 후반을 맡는 보직일수록 같은 성적을 더 크게 본다(평가·감독 신뢰·주변 의견·연봉)
  weight: { closer: 1.5, setup: 1.3, oneout: 1.1, middle: 1, opener: 1, swing: 0.9, chase: 0.8, long: 0.8, mopup: 0.6 },
  // 연봉 평가의 보직: 그 시즌 세이브·홀드가 이만큼이면 클로저·셋업맨으로 본다(FA라 보직표에 없어도)
  record: { sv: 10, hld: 12 },
  // 등판이 드문 보직은 '거의 못 뛴다'를 볼 때 더 긴 기간(배수)을 본다
  idleWindow: { oneout: 2, opener: 2, long: 2, mopup: 2, swing: 1.5 },
  openerDayP: 0.2,            // 오프너 성향의 구단이 선발이 쉬고 있어도 오프너로 시작하는 날의 비율
} as const satisfies Record<string, unknown>

/** 면담에서 하는 요청. cool은 [수락, 거절] 뒤 다시 하기까지의 일수, penalty는 거절당했을 때 깎이는 신뢰 */
export const ASK = {
  start: { cool: [7, 7], penalty: -2, days: 7 },                  // 선발 보장 기간
  slot: { cool: [14, 10], penalty: -2 },
  rest: { cool: [7, 4], penalty: -1 },
  role: { cool: [14, 10], penalty: -2, days: 14 },                 // 불펜 보직을 바꿔 맡는 기간
  b2b: { cool: [0, 1], penalty: 0, risk: 1.1, max: 3 },          // 연투 대비는 다음 경기 하루만. 하루씩 다시 요청해 max연투까지 이어 간다. risk는 그 경기의 부상 위험 배수
  rotation: { games: 5 },                                          // 등판을 거르는 팀 경기 수(로테이션 한 바퀴)
  focus: { cool: [14, 7], penalty: -1, days: 14 },
  trade: { cool: [90, 30], penalty: -2 },
  extend: { cool: [90, 45], penalty: -2 },
  rush: { penalty: -1 },
  delay: { mult: 1.25, risk: 0.8, days: 21 },                     // 복귀를 미루면 남은 일수가 늘고, 복귀 뒤 한동안 위험이 낮다
  program: { cool: [30, 14], penalty: -1 },
}

// ---- 비시즌 (주 번호는 0부터) ----
export const TRADE_OPEN_WEEK = 3 // 비시즌 트레이드 시작 주: 답 없는 선택이 확정된 다음 주(FA 시장 직전). 현실은 월드시리즈 직후
export const OFFSEASON = {
  weeks: 20, council: 3, meetings: 4, winter: 10, camp: 14, rules: 13,       // 윈터미팅, 1월, 스프링캠프 시작 주, 사무국의 규칙 변경 통보 주(캠프 바로 앞)
  faDue: [6, 9] as const,                              // FA 첫 제안의 마감 주
  trainDays: 2,                                        // 비시즌 1주 훈련 = 시즌 중 훈련 며칠치
  squadGames: 3,                                       // 캠프 전주의 자체 청백전
  invitees: 20,                                        // 메이저 캠프에 40인 말고 더 부르는 선수
  springGames: 5, inviteGap: 5, campKeep: 30,          // 주당 시범경기, 초청선수 overall 여유, 말소 뒤에 캠프에 남는 인원
}

// ---- 국제전 ----
/** 애리조나 가을 리그. 시즌이 끝나고 비시즌 첫 주 앞에 열린다 */
export const AFL = {
  pitchers: 4, hitters: 3, maxAge: 25, games: 30,                        // 구단마다 보내는 인원과 정규 경기 수
  fewGames: 40, fewBonus: 3, rule5Bonus: 2,                              // 올해 덜 뛴 선수·곧 룰5 대상인 선수의 가산점
  declineTrust: -1, popStar: 3, popChampion: 3, campBonus: 3, fatigue: 15, exp: 1,
  starAb: 40, starAvg: 0.3, starHr: 4, starOuts: 36, starRa9: 3,         // 올스타(Fall Stars) 기준
}

/** 윈터리그. 정규 경기 수는 AFL과 같다 */
export const WINTER = {
  mlbPa: 450, mlbOuts: 390,                 // 메이저에서 이만큼 뛰었으면 풀타임이라 초청하지 않는다
  blockOuts: 450,                           // 올해 이만큼(150이닝) 던진 투수는 구단이 막는다
  homeBonus: 8,                             // 리그의 나라 선수를 먼저 뽑는 가산점
  roster: { P: 18, C: 3, '1B': 2, '2B': 2, '3B': 2, SS: 2, LF: 2, CF: 2, RF: 2 },
  fatigue: 25, risk: { mult: 1.15, days: 30 }, // 다음 시즌의 누적 피로와 초반 부상 위험
  // 구단이 붙이는 조건. 타자: 올해 dhDays일 넘게 다쳤으면 지명타자, 연습 포지션이 있으면 그 자리, 아니면 주 포지션. restEvery경기마다 하루 쉰다
  dhDays: 30, restEvery: 6,
  // 투수: 한 경기 투구 수, 등판 간격(일), 리그 전체 아웃 수. 어리거나 올해 다쳤으면 cut만큼 줄인다
  sp: { pitches: 75, gap: 5, outs: 120 }, rp: { pitches: 30, gap: 2, outs: 60 }, youngAge: 25, cut: 0.8,
} as const

export const INTL = {
  // 참가국. 내 국적이 없으면 마지막 자리에 넣는다
  nations: {
    wbc: ['USA', 'JPN', 'KOR', 'TPE', 'DOM', 'VEN', 'PUR', 'CUB', 'MEX', 'CAN', 'PAN', 'COL', 'NED', 'ITA', 'ISR', 'GBR', 'CZE', 'AUS', 'BRA', 'NCA'] as Nationality[],
    premier12: ['JPN', 'TPE', 'KOR', 'USA', 'VEN', 'MEX', 'NED', 'PAN', 'PUR', 'DOM', 'CUB', 'AUS', 'ITA', 'NCA', 'ESP', 'CHN'] as Nationality[],
  },
  groups: { wbc: 4, premier12: 4 },
  wbcPitchMax: { pool: 65, quarter: 80, final: 95 },                                 // WBC 한 경기 투구 수 제한. 콜드게임은 조별·8강만
  premier12From: 2027, wbcFrom: 2029, every: 4, premier12Week: 1, wbcWeek: 17,       // world.year 기준. 그 주를 진행하기 직전에 열린다
  popJoin: 3, popDecline: -2, popRunnerUp: 4, popChampion: 8,
  blockAge: 35, clubBlock: 0.6,
  cubaOrgMax: 6,                                                                     // 쿠바 대표팀에 나오는 메이저 구단 소속 선수 수 상한(망명 선수 대부분은 나오지 못한다)
  premier12MinorShare: 0.15,                                                         // 프리미어12에 마이너 선수를 내주는 몫(40인은 아예 못 나온다). 선수 id로 정한다                                                      // 이 나이부터(또는 최근 긴 부상) 구단이 이 확률로 WBC 차출을 거부
  wbcFatigue: 30, premierHeal: 120,                                                  // WBC 뒤 시즌 시작 피로, 프리미어12 부상에서 빼는 일수
}
/**
 * 국가대표를 뽑을 때 월드 선수(메이저·마이너)와 함께 겨루는 리그 선수. 나라마다 자국 리그(home)와, 그 나라 선수가 뛰는 다른 나라 리그를 둔다.
 * mean은 리그 선수 능력치의 중심(레벨 평균 LEVEL_MEAN과 같은 척도: AA 43, AAA 47, 메이저 52), size는 인원이다.
 * 실제 대표팀 명단(WBC 2026·프리미어12 2024)의 자국 리그 비율에 맞춘다(npm run lab -- intl-rosters). 리그 선수는 월드에 계속 남아 해마다 나이를 먹는다.
 */
export const HOME_LEAGUES: Partial<Record<Nationality, { league: string; mean: number; size: number; home?: true }[]>> = {
  JPN: [{ league: 'NPB', mean: 51, size: 44, home: true }],
  KOR: [{ league: 'KBO', mean: 47, size: 40, home: true }],
  TPE: [{ league: 'CPBL', mean: 40, size: 36, home: true }, { league: 'NPB', mean: 45, size: 3 }],
  MEX: [{ league: '멕시코 리그', mean: 43, size: 34, home: true }],
  CUB: [{ league: '쿠바 리그', mean: 35, size: 30, home: true }, { league: 'NPB', mean: 46, size: 4 }, { league: '멕시코 리그', mean: 42, size: 8 }],
  DOM: [{ league: '도미니카 리그', mean: 38, size: 10, home: true }, { league: 'KBO', mean: 47, size: 3 }, { league: 'NPB', mean: 47, size: 3 }, { league: 'CPBL', mean: 43, size: 3 }, { league: '멕시코 리그', mean: 42, size: 6 }],
  VEN: [{ league: '베네수엘라 리그', mean: 38, size: 12, home: true }, { league: '멕시코 리그', mean: 42, size: 10 }, { league: 'KBO', mean: 47, size: 2 }, { league: 'NPB', mean: 47, size: 2 }, { league: 'CPBL', mean: 43, size: 3 }],
  PUR: [{ league: '푸에르토리코 리그', mean: 36, size: 12, home: true }, { league: '멕시코 리그', mean: 42, size: 6 }],
  PAN: [{ league: '파나마 리그', mean: 34, size: 16, home: true }, { league: '멕시코 리그', mean: 41, size: 8 }, { league: 'CPBL', mean: 42, size: 2 }],
  COL: [{ league: '콜롬비아 리그', mean: 34, size: 16, home: true }, { league: '멕시코 리그', mean: 41, size: 8 }],
  NCA: [{ league: '니카라과 리그', mean: 35, size: 30, home: true }, { league: '멕시코 리그', mean: 40, size: 3 }],
  AUS: [{ league: '호주 리그', mean: 36, size: 32, home: true }, { league: 'KBO', mean: 44, size: 2 }, { league: 'NPB', mean: 44, size: 2 }],
  NED: [{ league: '네덜란드 리그', mean: 33, size: 32, home: true }],
  ITA: [{ league: '이탈리아 리그', mean: 33, size: 32, home: true }],
  CZE: [{ league: '체코 리그', mean: 30, size: 32, home: true }],
  BRA: [{ league: '브라질 리그', mean: 28, size: 22, home: true }, { league: '일본 사회인 리그', mean: 30, size: 10 }],
  ESP: [{ league: '스페인 리그', mean: 30, size: 32, home: true }],
  CHN: [{ league: '중국 리그', mean: 32, size: 32, home: true }],
}

/** 시장 가치(minValueK 이상)에 따라 붙는 에이전트. skill은 가치 추정 정확도, 나머지는 신인 담당 대비 이득. 내려가지 않는다. */
export const AGENT_TIERS = [
  { title: '신인 담당', minValueK: 0, skill: 0.4, cap: 0, breakMult: 1, faOffers: 0, clauseOff: 0, trustOff: 0 },
  { title: '중견', minValueK: 3_000, skill: 0.7, cap: 0.06, breakMult: 0.8, faOffers: 1, clauseOff: 0.4, trustOff: 0.3 },
  { title: '거물', minValueK: FA_STAR_VALUE_K, skill: 0.95, cap: 0.15, breakMult: 0.6, faOffers: 2, clauseOff: 0.8, trustOff: 0.6 },
] as const
export const AGENT_FEE_PCT = 5
export const MINOR_STARTER = 0.88 // 마이너 선발의 투구 수 상한 배수: 실제 트리플A 선발은 한 경기 평균 4.3이닝, 메이저는 5.25이닝(2024)
/** 자신감(타격감·투구감). 경기 결과가 평소보다 좋으면 오르고 나쁘면 내린다. keep은 하루마다 남는 비율, gain은 기대보다 더 낸(덜 맞은) 1루타당 오르는 값 */
export const FORM = {
  max: 5, minSample: 40,              // 평소 성적을 알 만큼의 타석·상대 타자
  show: 2,                            // 이만큼은 쌓여야 흐름으로 본다(작은 오르내림은 보통)
  keep: { bat: 0.94, sp: 0.96, rp: 0.95 }, // 하루에 남는 비율(호조)
  keepSlump: { bat: 0.955, sp: 0.97, rp: 0.963 }, // 부진일 때 하루에 남는 비율: 부진은 저절로는 천천히 식고, 좋은 경기로 벗어난다
  gain: { bat: 0.375, sp: 0.275, rp: 0.495 }, // 경기 하나로는 칩이 거의 바뀌지 않는 크기
  tired: 50,                          // 이 피로부터는 감이 절반만 올라온다
  rest: 0.88,                         // 부진 중 휴식 한 번에 남는 비율(경기에 빠진 날만)
  mend: 7,                            // 부진 진단 대화의 효과가 이어지는 날 수: 그동안 부진이 더 빨리 식는다
  luck: { p: 0.02, up: 3, down: 2 },  // 까닭 없이 오거나 빠지는 감
  step: { down: 1.5, recover: 1 },    // 한 번에 내려가는 폭, 부진(0 미만)에서 올라오는 폭의 상한
  deep: { enter: -4, leave: -2.5 },   // 깊은 부진 표시: enter 이하에서 들어가 leave를 넘어야 벗어난다
} as const

/** 포스팅: 자국 프로를 거친 국적별 평균 능력치(게임용 값). 여기 없는 국적은 고를 수 없다 */
export const POSTING_MEAN: Partial<Record<Nationality, number>> = { JPN: 52, KOR: 49, TPE: 46, MEX: 46 }
export const POSTING_MIN_AGE = 25
/** 해외 리그 출신 자유계약의 시작 평균: 외국인 선수는 그 리그 상위권이라 리그 평균보다 높게 둔다 */
export const IMPORT_BONUS = 3
export const POSTING_BONUS_K: [number, number] = [100, 1_000]   // 마이너 계약금(천 달러)
export const postingYears = (age: number): number => (age <= 28 ? 3 : age <= 31 ? 2 : 1)

export const posKo = (p: Position): string => (p === 'P' ? '투수' : POSITION_KO[p])

/** 조기 집중 캠프: 스프링캠프 전 비시즌 11·12주차(0부터). 유망주는 훈련이 늘고, 재활은 부상 일수가 준다 */
export const EARLY_CAMP = {
  week: 11, weeks: 2, maxAge: 25, longDays: 30,
  train: { prospect: 2, rehab: 0.5 },            // 평소 비시즌 훈련의 배수
  healDays: 7,                                    // 재활 캠프 한 주에 더 주는 부상 일수
  risk: { prospect: { mult: 1.15, days: 21 }, rehab: { mult: 0.8, days: 30 } }, // 다음 시즌 초의 부상 위험
} as const

/** 해외 리그 출신 자유계약의 시작 평균(그 리그의 대표팀 리그 평균 + IMPORT_BONUS) */
export function overseasMean(id: LeagueId): number {
  const l = leagueById(id)!, spec = HOME_LEAGUES[l.nation]?.find(x => x.league === l.home)
  return spec!.mean + IMPORT_BONUS
}
