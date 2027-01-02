import type { PitchFamily, PitchType } from '../sim/repertoire'
import type { PitchOffer } from './pitch-offer'
import type { PitchStat } from './pitch-stat'
import type { XRec } from './slump'
import type { ScoutStore } from './scout'
import type { RoleState, Plan, Role, Why } from './role'
import type { Goal } from './goal'
import type { AflRecord, AflState } from './afl'
import { createRng, hashSeed, pick, rngFromState, type Rng } from '../sim/rng'
import { LEVELS, TEAMS, teamDisplayName, type Level, teamById } from '../data/teams'
import { leagueById, type LeagueId } from '../data/leagues'
import type { BatRating, FieldPosition, PitchRating, Player } from '../sim/types'
import { emptyCalls, emptyField, type BattingLine, type CallLine, type FieldLine, type PitchingLine } from '../sim/game'
import type { PenRole } from '../sim/plan'
import { createMyPlayer, extraPlayers, generatePlayer, type MyPlayerInput } from './generate'
import { overall } from './overall'
import { setInitialSalaries } from './market'
import { initializeMinorContracts } from './minor-contract'
import { myAgent } from './agents'
import { entryFor, initialDraftOrder } from './draft'
import { markOpening } from './qo'
import { offersFor, teamStrength } from './offers'
import { markPpi } from './ppi'
import type { AwardResult } from './awards'
import type { Chat, TopicId } from './chat'
import type { Baseline } from './metrics'
import type { MinorPost } from './minor-post'
import type { PostseasonState } from './postseason'
import type { PositionCandidate } from './positions'
import type { NpcRole, NpcState } from '../npc/state'
import type { Agenda } from './agenda'
import type { Midday } from './day'
import { ARB_MIN_SERVICE, CONTRACT_MAX_YEARS, CORE_SLOTS, EXTRA_SLOTS, INFIELD, OUTFIELD, FA_SERVICE_YEARS, HITTER_SLOTS, MIN_SALARY_K, OPTION_YEARS, ROOKIE_MAX_AB, ROOKIE_MAX_DAYS, ROOKIE_MAX_OUTS, PITCHER_COUNT, ROSTER_FORTY,
  SERVICE_DAYS_PER_YEAR, OFFSEASON } from './rules'
import type { IntlRecord, IntlState } from './intl/tournament'
import { fixNumbers } from './numbers'
import { buildSchedule, type ScheduleDay, type ScheduledGame } from './schedule'
import type { Coach, CoachStyle, Front, Manager, ManagerStyle } from './staff'
import type { Policy } from './meeting'

export const SAVE_VERSION = 10
export type ClubKey = string
export const clubKey = (teamId: string, level: Level): ClubKey => `${teamId}:${level}`
export type Rating = BatRating | PitchRating
/** 부상 부위 9곳 */
export type InjuryPart = 'shoulder' | 'elbow' | 'forearm' | 'hand' | 'trunk' | 'leg' | 'knee' | 'ankle' | 'head'
/** part·cause는 부위와 원인(구종 'pitch:slider', 스윙 'swing', 사구 'hbp' 등). 예전 저장에는 없다 */
export type InjurySpec = { name: string; severity: 'minor' | 'moderate' | 'major'; minDays: number; maxDays: number; part?: InjuryPart; cause?: string }
export type PlayerStatus = {
  posted?: number                          // 해외 프로에서 포스팅으로 공시된 해(AI 선수). 그해 1월까지 계약하지 못하면 자국으로 돌아간다
  minorContract?: { entryYear: number; entryAge: number; seasons: number; seasonsLeft: number; bonusK: number; fortyYear?: number; settledYear?: number }
  optionAssignment?: { year: number; count: number; day: number }
  fatigue: number                          // 0~100
  wear?: number                            // 누적 피로 0~100(없으면 0). 피로가 높은 날이 이어지면 쌓이고 천천히 빠진다(wear.ts)
  hist?: { part: InjuryPart; day: number; major: boolean }[]   // 최근 1년의 부상 부위(같은 부위 재발 위험). 최대 6개
  number?: number                          // 등번호(클럽 안에서 겹치지 않는다)
  numberClub?: string                      // 그 번호를 받은 클럽
  injury: { name: string; daysLeft: number; spec: InjurySpec; how?: string; camp?: true; fresh?: true; long?: true } | null
  rehab?: number                           // 재활 경기 남은 일수. 있으면 한 단계 아래에서 뛴다
  exp: Partial<Record<Rating, number>>
  prog?: Partial<Record<Rating, number>>   // 다음 1점까지 쌓인 값(-1~1). 음수는 내려가는 중
  availableFromDay: number                 // 투수: 이 날 이전 등판 불가
  lastStartDay: number                     // 선발 등판일, 없으면 -99
  lastPitchDay?: number                    // 마지막 등판일과 그날까지 이어 던진 일수
  streak?: number
  practice: FieldPosition[]                // 연습 포지션
  adaptDays: number                        // 스타일 변경 적응 남은 일수
  press?: number   // 부담감(−5~5, 0은 지운다). 승부처에서만 능력치에서 깎인다. 메이저 구단 선수와 내 선수만 계산한다
  form?: number   // 자신감(−5~5, 0은 지운다). 타격감·투구감을 이어받은 값이고 능력치에 그대로 더해진다
  deep?: true     // 깊은 부진(벗어나는 선을 넘을 때까지 남는다)
  mend?: { year: number; until: number; power: number } // 부진 진단 대화의 효과(내 선수): until(dayIndex)까지 부진이 식는 지수에 power를 더한다
  calm?: { year: number; until: number; amount: number } // 부담을 덜어 준 효과(내 선수): until까지 목표 부담감에서 amount를 빼고 빨리 내려간다
  restDay?: number // 휴식 훈련을 고른 날(dayIndex). 그날 경기에 빠졌으면 하루를 마칠 때 부진이 풀린다
  returnDay?: number   // 부상에서 돌아온 날(absDay): 복귀 직후 며칠은 감독이 하위 타선에 둔다
  mlbSeasons: number
  mlbAb?: number; mlbOuts?: number             // 지난 시즌까지의 통산 MLB 타수·아웃(신인 자격)
  seasonMlbAb?: number; seasonMlbOuts?: number // 이번 시즌분. 시즌이 끝나면 위에 더한다
  proSeasons: number                       // 끝난 프로 시즌 수
  rule5?: { from: string }                 // 룰5로 온 선수(그 시즌 동안)
  ppi?: string                             // 개막 때 유망주 승격 보상 대상이면 그 팀 id
  qoUsed?: boolean                         // 퀄리파잉 오퍼는 평생 한 번
  qoFrom?: string                          // 오퍼를 거절하고 나온 팀 id(계약하거나 새 시즌까지)
  tradedFrom?: { team: string; at: number } // 마지막으로 트레이드해 보낸 팀과 그때의 absDay
  faFrom?: string                          // FA 시장에 나오기 전의 팀 id
  faTo?: string                            // 이번 시장에서 계약한 팀 id
  faCut?: true                             // 계약 만료가 아니라 방출(논텐더·웨이버 방출·영입에 밀림)로 풀에 들어왔다. 새 시장에서 지운다
  mlbDays: number                          // 통산 MLB 서비스 일수(등록 일수, IL 포함)
  seasonMlbDays: number                    // 이번 시즌 누적(최대 SERVICE_DAYS_PER_YEAR)
  minorDays: number                        // 이번 시즌 40인 소속 마이너 일수
  optionsUsed: number                      // 소진한 옵션 연수
  il: { sinceDay: number; minDays: number; long: boolean } | null
  outrighted: boolean                      // 아웃라이트로 40인에서 제외된 적 있음
  lean?: { loyalty?: import('./leanings').Loyalty; pay?: import('./leanings').PayPref; rival?: import('./leanings').Rivalry; at?: Partial<Record<'loyalty' | 'pay' | 'rival', number>> }   // AI 선수의 이적 성향 중 사건으로 바뀐 축과 바뀐 연도
  tradeReq?: number                          // AI 선수가 트레이드를 요청한 시즌(성사되면 지운다)
  trk?: { r?: number; s?: 1; b?: number; m?: number; p?: number; e?: 1; c?: 1 }   // 시즌 끝마다 갱신하는 지난해 값(우승 횟수·주전·연속 벤치·시장 가치·성적×10·정상급·구단 핵심)
  past?: string[]                            // 지나간 구단 id(최근 순, 최대 4). '다시 돌아온 선수' 기사용
  faExit?: true                              // 내 구단과 계약이 끝나 FA로 나간 선수(다른 구단과 계약하거나 은퇴하면 기사)
  org?: string; orgSince?: number            // AI 선수의 이적 성향용: 지금 소속 구단과 그 구단에서 시작한 연도(해마다 갱신)
  contract: Contract | null                // null = 기본 계약(40인이면 최저 연봉, 아니면 마이너 연봉)
}
export type StatLine = { g: number; gs: number; bat: BattingLine; pitch: PitchingLine; field: number; fld?: Record<string, FieldLine>; calls?: CallLine }   // calls: 챌린지·존 밖 스트라이크(예전 저장에는 없음). fld: 포지션별 수비 기록(풋아웃·보살·기대 아웃 포함, 예전 저장에는 없음)
/** 수비 기록을 더한다 */
export function addFld(line: StatLine, from: Record<string, FieldLine>): void {
  const to = (line.fld ??= {})
  for (const [pos, l] of Object.entries(from)) { const t = (to[pos] ??= emptyField()); for (const k of Object.keys(t) as (keyof FieldLine)[]) t[k] += l[k] }
}
/** 판정 기록을 더한다 */
export function addCalls(line: StatLine, from: CallLine): void {
  const to = (line.calls ??= emptyCalls())
  to.ch += from.ch; to.ok += from.ok; to.cch += from.cch; to.cok += from.cok; to.zs += from.zs; to.zd = Math.round((to.zd + from.zd) * 10) / 10
}
/** list는 메이저 캠프 명단(시범경기 명단), cut은 말소된 선수, apps는 청백전·시범경기 출전 수, stats는 메이저 시범경기 성적 */
export type CampState = { team: string; list: string[]; cut: string[]; hurt?: string[]; apps: Record<string, number>; stats: Record<string, StatLine> }
export type Standing = { w: number; l: number; rs: number; ra: number; last?: string }   // last: 최근 10경기 결과(W/L)
export type NewsGroup = { head: string; lines: string[] }
/** transfer는 이적시장 탭, bio가 있으면 기록의 약력 표, office(MLB 사무국 통보)는 MLB 탭.
 *  title이 있으면 목록에는 제목만 나오고 누르면 본문·lines·groups를 모달로 보여 준다. groups의 첫 칸이 내 구단이고 나머지는 접힌다. */
/** days는 실제로 결장한 일수, il은 올랐던 부상자 명단의 일수, open은 아직 낫지 않음 */
type InjuryRecord = { year: number; dayIndex: number; name: string; days: number; il?: number; open?: true | boolean; part?: InjuryPart; cause?: string; scar?: string }
export type NewsItem = {
  year: number; dayIndex: number; week?: number; weekday?: number; text: string; kind?: 'transfer' | 'media' | 'mine' | 'office' | 'club'
  read?: true; turning?: true; by?: { name: string; team: string }
  title?: string; lines?: string[]; groups?: NewsGroup[]
  open?: true                     // groups를 접지 않고 모두 보인다(회의록)
  from?: NpcRole                  // 글쓴이 역할(없으면 구단 공식 계정)
  ceremony?: true                 // 내 수상 소식: 일정에서는 시상식 항목이 대신 알린다
  tag?: string                    // 이적 유형(이적시장 탭)
  bio?: string                    // 약력 표의 문구. 없거나 ''면 약력에 넣지 않는다
  refs?: Record<string, string>   // 본문에 나온 선수 이름 → id (누르면 선수 정보)
}
export type MyAction =
  | { kind: 'batting' } | { kind: 'fielding'; position?: FieldPosition } | { kind: 'conditioning' }
  | { kind: 'pitching'; family?: PitchFamily } | { kind: 'rest' } | { kind: 'allround' }
export type SeasonLine = { year: number; teamId: string; level: Level; stat: StatLine; ratings?: Partial<Record<Rating, number>> }
export type Agent = { name: string; feePct: number; tier: 0 | 1 | 2 }
export type Incentive = { kind: 'pa' | 'ip' | 'g' | 'allstar' | 'award'; target: number; bonusK: number }
export type Clauses = {
  bonusK?: number; deferPct?: number; incentive?: Incentive
  // vesting: 보장 기간 마지막 해에 vest를 채우면 다음 해가 자동 보장되고, 못 채우면 구단 옵션이 된다
  option?: { by: 'club' | 'player' | 'mutual' | 'vesting'; salaryK: number; vest?: { kind: 'pa' | 'ip' | 'g'; target: number } }
  optOutAfter?: number; noTrade?: boolean; noDemotion?: boolean
}
export type Terms = Clauses & { years: number; salaryK: number; minor?: boolean }
export type Contract = Omit<Clauses, 'optOutAfter'> & {
  salaryK: number; yearsLeft: number; minor?: boolean
  retained?: { teamId: string; pct: number }                                // 트레이드로 보낸 팀이 연봉의 pct를 계약이 끝날 때까지 부담
  optOutAt?: number                                                         // 정산 뒤 yearsLeft가 이 값이면 옵트아웃 가능
}
export type Choice = { kind: 'option' | 'optout' | 'outright' | 'minorOptout' | 'minorFA' | 'qo' }          // 선수의 답을 기다리는 선택
export type Talk = {
  kind: 'arbitration' | 'extension' | 'fa'; teamId: string; round: number   // 끝난 주고받기 수 0~3
  state: 'open' | 'final' | 'agreed' | 'failed'                             // final = 수락/거절만 가능
  terms: Terms                                                              // 팀의 현재 제시
  history: { by: 'me' | 'team'; terms: Terms; line: string }[]
  deadlineWeek: number | null
  deadlineDay?: number                                                      // 시즌 중 FA의 답변 기한(absDay)
  delegated?: true                                                          // 에이전트에게 맡긴 협상
}
export type Entry = { kind: 'draft' | 'intl' | 'free' | 'posting' | 'overseas'; round: number; pick: number; bonusK: number; league?: LeagueId }   // draft가 아니면 round·pick 0, league는 해외 리그 출신의 출신 리그
/** 프로 리그를 거쳐 온 입단(포스팅·해외 리그 출신 자유계약): 메이저 자리를 보고 제안받고, 마이너 계약이면 40인 밖에서 시작한다 */
export const isPro = (e: Entry): boolean => e.kind === 'posting' || e.kind === 'overseas'
/** 하루만 올라온 임시 선발. day의 경기가 끝나면 up은 from으로, down은 to로 돌아간다 */
export type SpotStart = { team: string; from: Level; to: Level; up: string; down: string; day: number; pens: [ClubKey, PenState | undefined][] }   // pens: 맞바꾸기 전의 두 클럽 불펜 보직

export type GameEntry = {
  sat?: true; declined?: true; moved?: true; forced?: true // 내 선택으로 쉰 날(declined: 권유 거절로 뺀 날이라 화면에는 벤치로 보인다), 출전 조정(타순·보직)이 걸린 경기, 선발 보장이 걸린 채 선발로 뛴 타자
  rest?: true                             // 감독이 체력 안배·정기 휴식으로 선발에서 뺀 날(화면 표시에만 쓴다)
  temp?: true                             // 임시 선발로 올라가 뛴 경기: 연속 기록(stintLog)을 끊지 않게 뺀다
  out?: true                              // 부상·IL 결장. 일정 화면에 점수만 남기고 기용 판단에서는 뺀다
  y: number; d: number; club: ClubKey; played: boolean; started: boolean; slot: number | null; role: 'SP' | 'RP' | null
  pos?: FieldPosition | 'DH'               // 선발 타자의 수비 위치(예전 기록에는 없음)
  vs?: 'L' | 'R'                           // 선발 타자가 상대한 선발 투수의 손
  score?: [number, number]                 // 내 팀, 상대 점수(예전 기록·일시정지 경기에는 없음)
  bat: BattingLine | null; pitch: PitchingLine | null
}
/** 포스트시즌 내 팀 경기 한 건. 일정표 밖이라 상대와 홈 여부를 함께 적는다 */
export type PostGame = GameEntry & { opp: string; home: boolean }
export type UsageMod = {                          // 날짜는 모두 absDay
  sit?: number[]                                   // 이 날들은 선발 제외
  benched?: number[]                               // sit 가운데 권유를 거절해 빠지는 날(기록에는 휴식이 아니라 벤치)
  start?: number                                   // 이 날까지 선발 보장
  order?: { to?: number; delta?: number; until: number } // 옮겨 설 타순(to, 1~9). delta(양수=뒤로)는 옛 저장
  pen?: number                                     // 이 날까지 불펜(로테이션 제외)
  bullpen?: { role: PenRole; until: number }       // 이 날까지 불펜 보직
  b2b?: number                                     // 이 날 하루만 연투에 대비한다(감독이 연투로 내보내기 쉽고 피로 누적이 덜하다)
}
/** 트레이드에 얹는 것: 연봉 분담·현금 중 하나 */
export type TradeSweet = { kind: 'retain'; pct: number } | { kind: 'cash'; amountK: number }
export type { PenRole }
/** 클럽의 불펜 보직(매주 갱신). prev는 지난 배정으로, 바뀐 선수를 알아낼 때 쓴다 */
export type PenWhy = 'won' | 'lost' | 'returned' | 'rehabStart' | 'rehabUp' | 'rehabDone' | 'rehabDown'
type PenState = { year: number; day: number; roles: Record<string, PenRole>; prev: Record<string, PenRole>
  away?: Record<string, PenRole>   // 다쳐서 빠진 투수의 원래 보직
  why?: Record<string, PenWhy>     // 지금 보직이 된 까닭(통보의 근거). 없으면 빈 자리를 채우며 옮겨진 것
  ramp?: Record<string, { goal: PenRole; apps: number; seen?: number; outs?: number; er?: number }> // 부상에서 돌아와 낮은 보직부터 원래 보직(goal)으로 올라가는 중. apps는 좋은 복귀 등판의 진행, seen은 마지막으로 센 등판일, outs·er은 그때의 시즌 누적(다음 등판의 결과를 가린다)
}
export type Boost = { rating: Rating | 'all'; mult: number; until: number; uses?: number }
export type CareerStyle = 'steady' | 'streaky' | 'rebound' | 'bigGame'
/** age는 마지막으로 뛴 시즌의 나이 */
export type CareerEnd = { reason: 'own' | 'unsigned' | 'age'; year: number; dayIndex: number; week?: number; age: number }
export type MyState = {
  careerStyle?: CareerStyle                // 4축 멘탈. 없거나 옛 값이면 보정 없음(예전 저장)
  playerId: string; teamId: string; level: Level; popularity: number      // 0~100
  teamSince: number                        // 지금 구단에 온 해(10-5 거부권)
  pendingTrade: { to: string; swapped: string; sweet?: TradeSweet; why?: string } | null   // 거부권 때문에 동의를 기다리는 트레이드
  seasons: SeasonLine[]; awards: string[]
  splits?: SeasonLine[]                    // 내 기록을 연도·구단·레벨별로 나눈 것(예전 저장에는 없음)
  aim?: Goal                                // 새 게임에서 고른 육성 지망. 첫 면담에서 감독이 따져 본다
  roleAsked?: true                          // 이번 비시즌에 보직 요청이 받아들여졌다
  posAsked?: true                           // 이번 비시즌에 포지션 요청이 받아들여졌다
  focus?: { year: number; key: import('./weakness').MetricKey; rating: Rating } // 비시즌에 고른 약점 과제. 그 겨울의 훈련에 그 능력치 경험치가 더 쌓인다
  offMet?: true                             // 이번 비시즌의 면담을 마쳤다
  offTraining?: MyAction                   // 비시즌에 매주 하는 훈련
  spring?: StatLine                        // 올 스프링캠프 시범경기 내 기록
  campDay?: number                         // 이번 캠프 주(청백전 주 포함)에 치른 경기 수
  camp?: CampState                         // 올 스프링캠프(내 구단)
  intl?: IntlRecord[]                      // 참가한 국제전 성적(시즌·통산 기록에 넣지 않는다)
  postSplits?: SeasonLine[]                // 포스트시즌 내 기록(정규시즌 기록과 섞지 않는다)
  minorTitles?: { year: number; teamId: string; level: Level }[]
  startRatings?: Partial<Record<Rating, number>> // 입단 때 능력치(예전 저장에는 없음)
  effort?: string                          // 최근 하루하루의 노력('1' 훈련한 날, '0' 거른 날). 코치 신뢰의 목표값에 쓴다
  routine: { gameDay: MyAction; offDay: MyAction }
  pendingOffer: PositionCandidate | null   // 감독이 권한 포지션 제안
  posSwitch?: FieldPosition                // 받아들였지만 숙련도가 모자라 준비 중인 새 주 포지션. 숙련도가 출전 수준이 되면 옮긴다
  posOfferedAt?: number                    // 시즌 중 마지막 포지션 권유(absDay)
  scout?: ScoutStore                       // 전력분석팀이 쌓는 내 선수의 타석·투구 기록(최근 3시즌 상세, 이전은 집계)
  xlog?: XRec[]                            // 내 선수가 관련된 타석의 결과와 기대 결과(부진 진단용, 최근 150타석)
  diagAt?: number                          // 마지막 부진 진단(absDay)
  pendingPitch?: PitchOffer | null         // 코치가 권한 구종 습득·포기
  pitchOfferedAt?: number                  // 시즌 중 마지막 구종 제안(absDay)
  pitchStat?: Partial<Record<PitchType, PitchStat>>   // 구종별 내 투구 성적(해가 바뀌면 절반으로 줄인다)
  pitchHurt?: { year: number; type: PitchType }[]     // 투구 중 부상을 구종에 돌린 기록
  learning?: PitchType[]                   // 새로 익히는 구종(최대 2개). 숙련도가 충분해지면 빠진다
  recheck?: number                         // 프런트 통보에 이의를 제기해 앞당긴 점검일(dayIndex)
  coachAt?: string                         // 마지막으로 만난 코치(world.npcs의 키)
  managerAt?: string                       // 마지막으로 만난 감독(world.npcs의 키). 레벨을 옮기면 신뢰 승계에 쓴다
  complainAt?: number                      // 마지막 이의 제기 absDay(감독 신뢰 전이는 30일에 한 번)
  pendingConsent: { to: Level; reason: 'service' | 'clause'; why?: string } | null   // 프런트가 요청한 마이너행(본인 동의 대기)
  bench?: { year: number; club: ClubKey }   // 막힌 자리 권유를 거절한 해와 클럽(출장 감소)
  retired: boolean
  end?: CareerEnd                          // 미국 생활이 끝난 때와 이유(예전 저장에는 없음)
  path?: string                            // 끝난 뒤에 고른 길
  afl?: AflRecord[]
  longInjury?: number                      // 마지막으로 긴 부상(IL_LONG_DAYS 이상)을 당한 해
  styleChanged: { s1: boolean; s2: boolean; s3: boolean; s4?: boolean; s5?: boolean }   // 이번 비시즌에 바꿨는지
  agent: Agent
  strategy?: 'extend' | 'market'           // 계약 방침, 없으면 상황에 맞게
  talks: Talk[]
  earningsK: number
  debut?: true                              // 새 게임의 첫 아침: 입단식과 면담을 한다
  earlyCamp?: { year: number; kind: 'prospect' | 'rehab'; joined: boolean } // 올겨울 조기 캠프 초청에 한 대답
  tour?: true                               // 화면 안내를 아직 보지 않았다(입단식 전에 보여 준다)
  metTeam?: string                          // 감독 면담을 한 구단
  metManager?: { team: string; n: number }   // 마지막으로 만난 감독(그 구단의 몇 번째 감독인지). 없으면 첫 감독을 만난 것
  peak?: Level                             // 지금까지 가장 높이 오른 레벨(첫 승격만 약력에)
  injuries?: InjuryRecord[]                // 부상 이력(기록 화면)
  role?: RoleState                          // 감독이 정한 기용 방침·육성 계획
  ilNotice?: true                           // 부상자 명단에 오른 것을 다음 아침 일정에서 알릴 차례
  penTold?: { club: ClubKey; role: PenRole } // 감독이 마지막으로 알린 내 불펜 보직(바뀔 때만 알린다)
  batTold?: { club: ClubKey; slot: number }  // 감독이 마지막으로 알린 내 타자 보직의 타순(1~9)
  setback?: 'injury' | 'waiver'             // 다음 면담에서 먼저 보는 일
  frontBand?: { key: string; band: number } // 프런트 한마디의 성적 구간(−2~2). key(연도·구단·레벨)가 다르면 버린다
  drift?: { club: string; trend: number; trendDay: number; standing: number; standingDay: number } // 흐름·자리가 언제부터 지금 같았는지
  due?: { role: Role; plan: Plan; why: Why; line: string; checks?: string }   // 다음 아침에 할 재평가 면담
  goal?: Goal                               // 육성 목표. 면담에서 받는다
  review?: true                             // 방침이 없는 예전 저장: 다음 아침에 면담한다
  number?: number                           // (예전 저장) 착용식에서 정한 등번호. status.number로 옮긴다
  numberAsk?: 'debut' | 'moved'             // 등번호를 고를 차례(입단·이적)
  numberClub?: string                       // 번호를 마지막으로 확인한 클럽(구단 이동 감지)
  prefNumber?: number                       // 마지막으로 고른 번호. 새 구단에서 먼저 시도
  numbers?: Record<string, number>          // 클럽별로 고른 번호. 그 클럽에 다시 오면 묻지 않고 이 번호를 쓴다
  entry: Entry
  payments: { year: number; amountK: number }[]   // 앞으로 받을 계약금·유예분(수수료 떼기 전)
  seasonContract: Contract | null          // 시즌 중 연장했을 때 올해 적용되는 옛 계약
  extensionAsked: number                   // 마지막으로 연장 요청한 해, 0=없음
  freeAgent: boolean
  rehabStat?: StatLine                     // 올 시즌 재활 경기 기록
  faRejected?: string[]                    // 이번 시즌(또는 이번 겨울)에 거절한 FA 제안 구단
  choice: Choice | null
  seenTalks?: string[]                     // 일정에서 확인한 협상 `연도:팀:종류:라운드`
  seenChoice?: string                      // 일정에서 나중에로 미룬 계약 선택 `연도:종류`
  log?: GameEntry[]                        // 올해 정규시즌 내 팀 경기(최대 TALK.logLimit). 부상·IL 결장은 out
  postLog?: PostGame[]                     // 올해 포스트시즌(마이너 포함) 내 팀 경기. 화면에만 쓰고 기용 판단은 log만 본다
  usage?: UsageMod & { club: ClubKey }     // 출전 조정. club이 지금 클럽과 다르면 쓰지 않는다
  boosts?: Boost[]                         // 훈련 효과
  health?: {                               // until은 absDay
    risk?: { mult: number; until: number }[]
    injury?: { total: number; rehab?: true; slow?: true; rushed?: true; delayed?: true }
  }
  chats?: Chat[]                           // 대답을 기다리는 대화
  tradeRequest?: { club: ClubKey; until: number }  // until은 absDay
  cool?: Partial<Record<TopicId, number>>  // 주제별 마지막 발생 absDay
  askUntil?: Record<string, number>        // 면담 요청별로 다시 할 수 있게 되는 absDay
  posMark?: Partial<Record<FieldPosition, number>>  // 포지션 점검 때 본 숙련도
}
export type Waiver = { id: string; teamId: string; sinceDay: number }
export type Phase = 'season' | 'postseason' | 'offseason'
export type World = {
  short?: Record<string, [club: string, games: number[][]]>
  archiveYear?: number
  departed?: import('./archive').Archive['players']
  aged?: true
  history?: Record<string, import('./archive').SeasonPoint[]>
  recentYears?: import('./archive').Archive[] // 아래 두 필드는 본 저장에서 제외
  pendingYears?: Record<number, import('./archive').Archive>
  version: number; seed: number; rngState: number; scheduleSeed: number
  year: number; dayIndex: number; phase: Phase; offseasonWeek: number; offseasonWeeks?: number
  players: Record<string, Player>; status: Record<string, PlayerStatus>
  forty: Record<string, string[]>          // 팀 id → 40인 명단 선수 id
  clubs: Record<ClubKey, string[]>; standings: Record<ClubKey, Standing>
  stats: Record<string, StatLine>
  played?: Record<string, Level> // 마지막 정규시즌 출전 레벨
  left?: Record<string, Partial<Record<Level, StatLine>>> // 나머지 레벨의 누계
  makeups: Record<number, ScheduledGame[]>
  madeUp?: Record<number, ScheduledGame[]> // 올해 치른 순연·이어하기 경기(일정 화면용)
  calendar?: 2 | 3                          // 일정·우천 규칙. 옛 저장은 다음 시즌부터 붙는다
  me: MyState
  draftOrder: string[]                     // 30개 팀 id, 지명 순서
  freeAgents: string[]                     // 자유계약 풀(어느 클럽에도 속하지 않은 선수 id)
  waivers: Waiver[]                        // DFA 뒤 웨이버 대기 중인 선수
  npcs: Record<string, NpcState>           // `${teamId}:${role}` → NPC. 처음 만날 때 만든다
  postseason: PostseasonState | null       // 포스트시즌 진행 상태(없으면 null)
  half?: Record<ClubKey, Standing>         // 마이너 전반기가 끝났을 때의 순위
  minorPost?: MinorPost                    // 내 레벨의 마이너 포스트시즌
  lg?: Partial<Record<Level, Baseline>>    // 올 시즌 레벨별 평균(하루가 끝날 때 갱신)
  lgPast?: Record<number, Partial<Record<Level, Baseline>>>
  prev?: Record<string, number>            // 지난 시즌 성적 점수
  order?: Record<ClubKey, { year: number; day: number; ids: string[]; away?: Record<string, number> }>   // 클럽별 타자 보직: 1~9번 선수 id(칸이 곧 보직), 부상으로 빠진 선수의 칸(away)
  pen?: Record<ClubKey, PenState>          // 클럽별 불펜 보직(예전 저장에는 없고 시즌 첫날에 채운다)
  spot?: SpotStart[]                       // 다음 경기의 임시 선발
  policy?: Record<string, Policy>          // 구단별 월간 회의 방침(30일 유효)
  fronts?: Record<string, Front>             // 구단별 프런트 성향(처음 부를 때 만든다)
  managers?: Record<string, Manager>       // 구단별 감독 성향
  coaches?: Record<string, Coach>          // 구단별 코치 성향
  coachPool?: { name: string; style: CoachStyle; year: number; from: string }[]   // 구단을 떠나 새 팀을 기다리는 코치들
  coachDue?: string[]                      // 감독이 바뀌어 다음 조직 재편에서 코치 교체를 따지는 구단
  managerPool?: { name: string; style: ManagerStyle; year: number; from: string }[]   // 경질돼 새 팀을 기다리는 감독들(후보 풀)
  allStars: { AL: string[]; NL: string[] } | null
  lastStats?: Record<string, StatLine>     // 지난 시즌 MLB·AAA 기록(선수 정보 창용). 시즌이 넘어갈 때 덮어쓴다
  lastAwards: AwardResult[] | null         // 지난 시즌 시상 결과
  forfeits?: (string | [team: string, round: number])[]   // QO 선수를 영입해 잃은 지명권. 문자열은 예전 저장(2라운드)
  extraPicks: { teamId: string; kind: 'ppi' | 'comp'; after?: 2 | 4 }[]   // 다음 드래프트의 추가 지명권. after 없으면 1라운드 뒤
  openingTeam?: Record<string, string>     // 개막 때 소속 구단(퀄리파잉 오퍼 자격)
  yearNotes?: Record<string, import('./year-notes').YearNote> // 올해의 연봉·부상(시즌이 끝나면 지난 시즌 원본으로)
  lotteryRun?: Record<string, number>      // 구단별 연속 추첨 지명 햇수
  cash?: Record<string, number>                            // 트레이드로 주고받은 현금(K$). 시즌이 끝나면 지운다
  retained?: string[]                                      // 연봉 분담 계약이 있는 선수 id(연봉 총액 계산용)
  pickOwners?: Record<string, string>                      // 트레이드로 넘어간 정규 지명권: `연도:라운드:원 구단` → 가진 구단
  cbtStreak?: Record<string, number>       // 구단별 연속 사치세 초과 시즌 수
  cbtPenalty: string[]                     // 사치세 기준을 크게 넘긴 팀(1라운드 순번 하락)
  expandedOut?: Record<string, string>     // 확장 콜업 선수 → 그 때문에 40인에서 밀린 선수
  parks?: Record<string, string>           // 구단별 마지막 MLB 경기장(이동 피로)
  tradeReqYear?: number                    // 그 시즌의 트레이드 요청을 이미 받았는지
  expanded?: string[]                      // 9월 확장 로스터로 올린 선수(포스트시즌 전에 지운다)
  qoK: number                              // 이번 비시즌 퀄리파잉 오퍼 금액, 정산 전에는 0
  boxes?: import('./box').GameBox[]          // 팀 기록: 올해 내 팀 경기의 기록지
  news: NewsItem[]                         // 최대 NEWS_LIMIT개, 전환점이 아닌 오래된 것부터 버린다
  today?: number                           // stepDay가 도는 동안 치르는 날(소식 날짜용)
  schedule: ScheduleDay[]                  // 저장하지 않음(scheduleSeed로 다시 만든다)
  agenda?: Agenda                          // 진행 중인 오늘 일정
  midday?: Midday                          // 더블헤더 1차전을 치르고 멈춘 하루(2차전부터 이어 치른다)
  intl?: IntlState                         // 진행 중인 국제전(phase는 offseason 그대로)
  intlDone?: string                        // 마지막으로 연 대회("연도:종류")
  leagues?: import('./intl/leagues').LeaguePlayer[]   // 국가대표 후보가 되는 자국·해외 리그 선수(메이저 구단 밖). 첫 대회 때 만든다
  eventWeek?: string                       // 대표팀·AFL에 참가한 비시즌 주("연도:주"). 그 주는 따로 훈련·캠프를 하지 않는다
  intlTired?: true                         // WBC에 참가해 다음 시즌을 피로가 쌓인 채 시작한다
  afl?: AflState; aflDone?: number; aflTired?: boolean // 애리조나 가을 리그
  winterDone?: number; winterTired?: boolean            // 윈터리그(상태는 afl을 같이 쓴다)
}

const NEWS_LIMIT = 1500

export const emptyBat = (): BattingLine => ({ pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, r: 0, rbi: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sh: 0, sf: 0, ph: 0, rab: 0, rh: 0, lab: 0,
  lh: 0, gb: 0, ld: 0, fb: 0, hard: 0, gidp: 0, e: 0, ast: 0, sbA: 0, csA: 0, xbo: 0, xb: 0, oob: 0, xw: 0, ww: 0, xn: 0 })
export const emptyPitch = (): PitchingLine => ({ outs: 0, h: 0, r: 0, bb: 0, k: 0, hr: 0, hbp: 0, pitches: 0, bf: 0, w: 0, l: 0, sv: 0, hld: 0, cg: 0, sho: 0, bs: 0, rab: 0, rh: 0,
  lab: 0, lh: 0, gb: 0, ld: 0, fb: 0, hard: 0, qs: 0, ir: 0, irs: 0, ur: 0, wp: 0, lr: 0, lrs: 0, rs: 0, dfs: 0, xw: 0, ww: 0, xn: 0 })
export const emptyStat = (): StatLine => ({ g: 0, gs: 0, bat: emptyBat(), pitch: emptyPitch(), field: 0 })
export const freshStatus = (): PlayerStatus => ({
  fatigue: 0, injury: null, exp: {}, availableFromDay: -99, lastStartDay: -99, practice: [], adaptDays: 0, mlbSeasons: 0, proSeasons: 0,
  mlbDays: 0, seasonMlbDays: 0, minorDays: 0, optionsUsed: 0, il: null, outrighted: false, contract: null,
})

/** 클럽에는 있지만 어느 40인에도 없다(룰5·마이너 FA의 공통 조건). */
export const offForty = (world: World, id: string): boolean =>
  !Object.values(world.forty).some(ids => ids.includes(id)) && Object.values(world.clubs).some(ids => ids.includes(id))

/** 선수 생성 화면의 미리보기와 실제 선수가 같도록 내 선수는 시드에서 따로 뽑는다. */
export const myRng = (seed: number): Rng => createRng(hashSeed(seed, 'me'))

export const startLevel = (age: number): Level => (age <= 18 ? 'ROK' : age <= 20 ? 'A' : age <= 22 ? 'A+' : 'AA')

export function worldRng(world: World): Rng {
  const inner = rngFromState(world.rngState)
  return {
    next() { const x = inner.next(); world.rngState = inner.getState(); return x },
    getState: () => inner.getState(),
  }
}

/** 내 선수와 그 상태 */
export const myPlayer = (w: World): Player => w.players[w.me.playerId]
export const myStatus = (w: World): PlayerStatus => w.status[w.me.playerId]

/** 시즌 기록들의 합 */
export function sumSeasons(lines: SeasonLine[]): StatLine {
  const s = emptyStat()
  for (const { stat } of lines) { s.g += stat.g; s.gs += stat.gs; s.field += stat.field; addBatting(s.bat, stat.bat); addPitching(s.pitch, stat.pitch); if (stat.fld) addFld(s, stat.fld); if (stat.calls) addCalls(s, stat.calls) }
  return s
}

export function statOf(world: World, id: string): StatLine {
  return (world.stats[id] ??= emptyStat())
}

/** turning: 커리어의 전환점. extra: 제목·상세·글쓴이·이적 유형·선수 이름 같은 덧붙이는 값 */
/** 소식에 찍을 날. stepDay는 경기에서 dayIndex를 먼저 넘기므로, 그 뒤에 쓰는 소식은 방금 치른 날(today)이다 */
export const newsDay = (world: World): number => (world.today !== undefined && world.dayIndex === world.today + 1 ? world.today : world.dayIndex)

/** 지금을 소식과 같은 방식으로 적는다 */
export const stamp = (world: World): { year: number; dayIndex: number; week?: number } =>
  ({ year: world.year, dayIndex: newsDay(world), ...(world.phase === 'offseason' && { week: world.offseasonWeek }) })

export function addNews(world: World, text: string, kind?: NewsItem['kind'], turning?: boolean, extra?: Partial<NewsItem>): void {
  world.news.push({ year: world.year, dayIndex: newsDay(world), ...(world.phase === 'offseason' && { week: world.offseasonWeek }), text, ...(kind && { kind }), ...(turning && { turning }), ...extra })
  while (world.news.length > NEWS_LIMIT) world.news.splice(Math.max(0, world.news.findIndex(n => !n.turning && !n.bio)), 1)
}

export function clubOf(world: World, id: string): ClubKey {
  for (const [k, ids] of Object.entries(world.clubs)) if (ids.includes(id)) return k
  throw new Error(`클럽을 찾을 수 없는 선수: ${id}`)
}

/**
 * 입단하는 내가 대신할 수 있는 선수. 투수는 투수, 포수는 포수. 야수는 같은 내야(외야·지명타자)에서 2명 이상인 포지션의 선수라
 * 필수 자리와 내·외야 인원이 그대로고 내 자리에 경쟁자가 남는다
 */
export function replacedBy(me: Player, club: Player[]): Player[] {
  if (me.position === 'P' || me.position === 'C') return club.filter(p => p.position === me.position)
  const group = INFIELD.includes(me.position) ? INFIELD : OUTFIELD
  const doubled = club.filter(p => group.includes(p.position) && club.filter(x => x.position === p.position).length > 1)
  const others = doubled.filter(p => p.position !== me.position)
  return others.length ? others : doubled
}

/** 내 선수를 넣기 전의 리그와 내 선수. 생성 화면의 구단 제안도 이것으로 만든다 */
export function buildLeague(input: { seed: number; me: MyPlayerInput }) {
  const rng = createRng(input.seed)
  const usedNames = new Set([input.me.name.trim()]) // 내 이름과 같은 AI 선수가 나오지 않게
  const players: Record<string, Player> = {}
  const status: Record<string, PlayerStatus> = {}
  const clubs: Record<ClubKey, string[]> = {}
  const standings: Record<ClubKey, Standing> = {}
  const unique = (p: Player): Player => {
    let id = p.id, n = 1
    while (players[id]) id = `${p.id}-${n++}`
    return id === p.id ? p : { ...p, id }
  }
  const add = (key: ClubKey, p: Player) => {
    const q = unique(p)
    players[q.id] = q; status[q.id] = freshStatus(); clubs[key].push(q.id)
  }
  for (const team of TEAMS) for (const level of LEVELS) {
    const key = clubKey(team.id, level)
    clubs[key] = []; standings[key] = { w: 0, l: 0, rs: 0, ra: 0 }
    const slotRng = createRng(hashSeed(input.seed, 'slots', team.id, level))
    const free = [...INFIELD, ...OUTFIELD]
    const flex = [pick(slotRng, INFIELD), pick(slotRng, OUTFIELD), ...Array.from({ length: HITTER_SLOTS.length - CORE_SLOTS.length - 2 }, () => pick(slotRng, free))]
    for (const position of [...CORE_SLOTS, ...flex]) add(key, generatePlayer(rng, { level, position, usedNames }))
    for (let i = 0; i < PITCHER_COUNT; i++) add(key, generatePlayer(rng, { level, position: 'P', usedNames }))
  }
  // 늘어난 자리는 따로 뽑는다(앞의 선수·이름이 그대로 나오게)
  for (const team of TEAMS) for (const level of LEVELS)
    for (const p of extraPlayers(createRng(hashSeed(input.seed, 'extra', team.id, level)), level, EXTRA_SLOTS[level], usedNames)) add(clubKey(team.id, level), p)

  const level: Level = input.me.route ? 'AAA' : startLevel(input.me.age) // 포스팅의 실제 시작 레벨은 구단 제안이 정한다
  const randomTeam = pick(rng, TEAMS) // 드래프트여도 뽑아 난수 흐름을 유지한다
  const me = unique(createMyPlayer(myRng(input.seed), input.me, level))
  return { rng, players, status, clubs, standings, level, randomTeam, me }
}

/** 나이별 메이저 경력 연차의 평균(실제 2024·2025 시즌에 150타석 또는 20이닝 이상 뛴 선수의 이전 메이저 시즌 수, Lahman 데이터베이스). 37세 넘으면 한 해에 0.9년씩 */
const SERVICE_BY_AGE: Record<number, number> = { 21: 0.2, 22: 0.45, 23: 0.6, 24: 0.85, 25: 1.2, 26: 1.6, 27: 2.1, 28: 2.85, 29: 3.4, 30: 4.65, 31: 5.6, 32: 6.15, 33: 7.4, 34: 7.7, 35: 8.75, 36: 10, 37: 10.15 }
const serviceMean = (age: number): number => age <= 21 ? SERVICE_BY_AGE[21] : age >= 37 ? SERVICE_BY_AGE[37] + 0.9 * (age - 37) : SERVICE_BY_AGE[age]

/** 처음 만든 메이저 선수의 서비스 일수. 나이별 실제 평균의 0.4~1.6배로 퍼뜨려 같은 나이에도 일찍 자리 잡은 선수와 늦게 올라온 선수가 섞인다
 *  (실제 메이저 0~2년 43%·3~5년 27%·6년 이상 30%). 변동은 hashSeed(시드, id)라 rng 흐름을 쓰지 않아 입단 제안의 경쟁 강도도 같은 값을 쓴다 */
export function initialMlbDays(seed: number, id: string, age: number): number {
  const u = createRng(hashSeed(seed, 'service', id)).next()
  // 25세 이하의 절반은 갓 올라온 신인(서비스 0일)으로 시작한다: 실제 개막 명단에는 구단마다 신인이 2~3명 있다
  if (age <= INITIAL_SERVICE.rookieAge && createRng(hashSeed(seed, 'rookie', id)).next() < INITIAL_SERVICE.rookie) return 0
  return Math.min(15 * SERVICE_DAYS_PER_YEAR, Math.max(0, Math.round(serviceMean(age) * INITIAL_SERVICE.scale * (INITIAL_SERVICE.lo + (INITIAL_SERVICE.hi - INITIAL_SERVICE.lo) * u) * SERVICE_DAYS_PER_YEAR)))
}
export const INITIAL_SERVICE = { scale: 1.4, lo: 0.5, hi: 1.5, rookieAge: 25, rookie: 0.5 }
/** 처음 40인 선수의 잔여 계약 연수. 서비스 연차에 따른다 */
export function initialYearsLeft(seed: number, id: string, mlbDays: number): number {
  const sy = Math.floor(mlbDays / SERVICE_DAYS_PER_YEAR), u = createRng(hashSeed(seed, 'contract', id)).next()
  return Math.min(CONTRACT_MAX_YEARS, sy < ARB_MIN_SERVICE ? 1 + Math.floor(u * 2) : sy < FA_SERVICE_YEARS ? 1 + Math.floor(u * 3) : 1 + Math.floor(u * 5))
}

/**
 * teamId를 주면 그 구단의 제안을 받아들인다(국제 계약·자유계약). 없으면 무작위.
 * late면 내 선수를 클럽에 넣지 않고 무소속으로 둔다(late-entry.ts가 입단 전까지의 리그를 진행한 뒤 넣는다)
 */
export function createWorld(input: { seed: number; me: MyPlayerInput; teamId?: string; late?: boolean }): World {
  const { rng, players, status, clubs, standings, level: base, randomTeam, me } = buildLeague(input)
  const entry = entryFor(me, base, input.me.route, input.me.league)
  const offers = entry.kind === 'draft' ? [] : offersFor(input.seed, me, entry, base, players, clubs)
  // 포스팅은 계약 없이는 시작할 수 없다: 구단을 안 골랐으면 첫 제안
  const offer = input.teamId ? offers.find(o => o.teamId === input.teamId) : isPro(entry) ? offers[0] : undefined
  if (input.teamId && entry.kind !== 'draft' && !offer) throw new Error('제안하지 않은 구단입니다')
  if (offer) entry.bonusK = offer.bonusK
  const level = offer?.level ?? base
  const draftOrder = initialDraftOrder(input.seed, id => teamStrength(players, clubs, id))
  const team = entry.kind === 'draft' ? teamById(draftOrder[(entry.pick - 1) % TEAMS.length])
    : offer ? teamById(offer.teamId) : randomTeam
  const key = clubKey(team.id, level)
  const agent = myAgent(input.seed)
  const isP = me.position === 'P'
  const ids = clubs[key]
  const absent = !!input.late
  if (!absent) {
    const out = replacedBy(me, ids.map(id => players[id])).reduce((x, y) => (overall(y) < overall(x) ? y : x)).id
    ids[ids.indexOf(out)] = me.id
    delete players[out]; delete status[out]
  }
  players[me.id] = me; status[me.id] = freshStatus()

  // 40인: MLB 26명 + AAA·AA 상위 14명(투수·야수 각 최소 4명)
  const forty: Record<string, string[]> = {}
  const isPit = (id: string) => players[id].position === 'P'
  for (const t of TEAMS) {
    const mlb = clubs[clubKey(t.id, 'MLB')]
    // 포스팅으로 온 마이너 계약자는 40인 밖에서 시작한다
    const pool = [...clubs[clubKey(t.id, 'AAA')], ...clubs[clubKey(t.id, 'AA')]].filter(id => !(isPro(entry) && id === me.id)).sort((a, b) => overall(players[b]) - overall(players[a]))
    const chosen = new Set([...pool.filter(isPit).slice(0, 4), ...pool.filter(id => !isPit(id)).slice(0, 4)])
    for (const id of pool) if (mlb.length + chosen.size < ROSTER_FORTY) chosen.add(id)
    forty[t.id] = [...mlb, ...pool.filter(id => chosen.has(id))]
  }

  // 나이에 맞는 서비스 시간·옵션. 변동은 hashSeed(시드, id)에서 뽑아 rng 흐름(이름·능력치·일정)을 건드리지 않는다.
  for (const id of Object.keys(players)) {
    if (id === me.id) continue
    status[id].proSeasons = Math.max(0, players[id].age - 19) // 처음 만든 선수는 19세 입단으로 추정
    const age = players[id].age, u = createRng(hashSeed(input.seed, 'service', id)).next()
    const inForty = TEAMS.some(t => forty[t.id].includes(id)), isMlb = TEAMS.some(t => clubs[clubKey(t.id, 'MLB')].includes(id))
    if (isMlb) status[id].mlbDays = initialMlbDays(input.seed, id, age)
    else if (inForty && age > 25) status[id].mlbDays = Math.round((age - 25 + u) * SERVICE_DAYS_PER_YEAR / 3)
    if (inForty) status[id].optionsUsed = Math.min(OPTION_YEARS, Math.max(0, Math.floor((age - 22) / 3 + u * 1.5)))
  }

  // 초기 계약. 서비스 연차에 따라 연봉·잔여 연수를 정한다(마찬가지로 hashSeed로 결정, rng 흐름 소비 없음).
  for (const t of TEAMS) for (const id of forty[t.id]) {
    if (id === me.id) continue
    status[id].contract = { salaryK: MIN_SALARY_K, yearsLeft: initialYearsLeft(input.seed, id, status[id].mlbDays) } // 연봉은 월드를 만든 뒤 예산에 맞춘다
  }

  if (offer?.level === 'MLB') status[me.id].contract = { salaryK: offer.salaryK!, yearsLeft: offer.years! }

  const scheduleSeed = Math.floor(rng.next() * 2 ** 32) >>> 0
  const world: World = {
    version: SAVE_VERSION, seed: input.seed, rngState: 0, scheduleSeed,
    year: 2027, dayIndex: 0, phase: 'season', offseasonWeek: 0, offseasonWeeks: OFFSEASON.weeks,
    players, status, forty, clubs, standings, stats: {}, lg: {}, makeups: {}, madeUp: {}, parks: {}, // lg는 저장 순서가 같도록 처음부터 둔다
    me: {
      playerId: me.id, teamId: team.id, level, careerStyle: input.me.careerStyle, ...(input.me.aim && { aim: input.me.aim }), popularity: 20, teamSince: 2027, pendingTrade: null,
        seasons: [], awards: [],
      routine: { gameDay: isP ? { kind: 'pitching' } : { kind: 'batting' }, offDay: { kind: 'rest' } },
      pendingOffer: null, pendingConsent: null, retired: false, styleChanged: { s1: false, s2: false, s3: false },
      metTeam: team.id, peak: level, agent, talks: [], entry, earningsK: Math.round(entry.bonusK * (1 - agent.feePct / 100)), payments: [], seasonContract: null, extensionAsked: 0,
        freeAgent: absent, choice: null,
    },
    draftOrder, freeAgents: [], waivers: [], npcs: {}, postseason: null, allStars: null, lastAwards: null, extraPicks: [], cbtPenalty: [], qoK: 0, news: [], openingTeam: {}, pen: {}, order: {}, fronts: {}, managers: {}, coaches: {}, coachPool: [], coachDue: [], policy: {}, managerPool: [], // 여기 두어야 저장을 열어도 키 순서가 같다
    calendar: 3, schedule: buildSchedule(createRng(scheduleSeed), 3, 2027),
  }
  if (!absent) announceEntry(world)
  world.me.startRatings = myRatings(world)
  initializeMinorContracts(world)
  setInitialSalaries(world)
  world.rngState = rng.getState()
  markPpi(world)
  fixNumbers(world)
  markOpening(world)
  return world
}

/** 해외 리그 출신의 출신 리그 약자 */
export const leagueShort = (e: Entry): string => leagueById(e.league ?? '')?.short ?? '해외 리그'

/** 입단 소식 */
export function announceEntry(world: World): void {
  const { entry } = world.me, club = teamDisplayName(world.me.teamId, world.me.level)
  addNews(world, entry.kind === 'draft' ? `${club}에 전체 ${entry.pick}순위(${entry.round}라운드)로 지명되어 입단했습니다`
    : entry.kind === 'intl' ? `${club} 구단과 국제 계약을 맺고 입단했습니다`
    : entry.kind === 'posting' ? `${club}에 포스팅으로 입단했습니다`
    : entry.kind === 'overseas' ? `${leagueShort(entry)} 출신 자유계약으로 ${club}에 입단했습니다`
    : `${club}에 입단했습니다`, undefined, true, { bio: entry.kind === 'posting' ? `포스팅으로 ${club} 입단` : entry.kind === 'overseas' ? `${leagueShort(entry)} 출신 자유계약으로 ${club} 입단` : `${club} 입단${entry.kind === 'draft' ? ` (${entry.round}라운드 전체 ${entry.pick}순위)` : entry.kind === 'intl' ? ' (국제 계약)' : ''}` })
}

export function myRatings(world: World): Partial<Record<Rating, number>> {
  const me = world.players[world.me.playerId]
  return { ...(me.position === 'P' ? me.pitch! : me.bat) }
}

export function addBatting(to: BattingLine, from: BattingLine): void {
  for (const k of Object.keys(emptyBat()) as (keyof BattingLine)[]) to[k] = (to[k] ?? 0) + (from[k] ?? 0) // 예전 저장에는 ph가 없다
}
export function addPitching(to: PitchingLine, from: PitchingLine): void {
  for (const k of Object.keys(emptyPitch()) as (keyof PitchingLine)[]) to[k] = (to[k] ?? 0) + (from[k] ?? 0) // 예전 저장에는 승패가 없다
}

/** 신인 자격: 지난 시즌까지 서비스 일수·타수·이닝이 모두 기준 이하 */
export const isRookie = (st: PlayerStatus): boolean => st.mlbDays - st.seasonMlbDays <= ROOKIE_MAX_DAYS && (st.mlbAb ?? 0) <= ROOKIE_MAX_AB && (st.mlbOuts ?? 0) <= ROOKIE_MAX_OUTS

export const eventWeek = (world: World): boolean => world.phase === 'offseason' && world.eventWeek === `${world.year}:${world.offseasonWeek}`

export const isPitcher = (world: World, id: string): boolean => world.players[id].position === 'P'

/** 객체의 첫 값(Object.values(o)[0]과 같다). 매일 여러 번 부르는 곳에서 배열을 만들지 않으려고 쓴다 */
export function firstValue<T>(o: Partial<Record<string, T>> | undefined): T | undefined {
  for (const k in o) return o[k]
  return undefined
}
