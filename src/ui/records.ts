import { levelStats } from '../career/perf'
import { LEVEL_NAME_KO, LEVELS, NATIONALITY_KO, TEAMS, type Level } from '../data/teams'
import { LEAGUES, leagueKey } from '../career/fall-leagues'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import { inMyPostseason } from './schedule'
import { earnedRuns } from '../sim/game'
import { myNation, type IntlResult } from '../career/intl/tournament'
import { DEFAULT_BASE, metricSheet, per, rate } from '../career/metrics'
import { addBatting, addPitching, emptyBat, emptyPitch, emptyStat, sumSeasons, type SeasonLine, type StatLine, type World } from '../career/world'

type Row = (string | number)[]
const INTL_RESULT_KO: Record<IntlResult, string> = { champion: '우승', runnerUp: '준우승', semi: '4강', quarter: '8강', group: '조별 탈락' }
/** partial: 승패·세이브를 적기 전의 기록이 섞여 있다 */
type Line = { year: number; teamId: string; level: Level | null; stat: StatLine; partial: boolean }

const HITTER: [string, (s: StatLine) => string | number][] = [
  ['G', s => s.g], ['PA', s => s.bat.pa], ['AB', s => s.bat.ab], ['R', s => s.bat.r], ['H', s => s.bat.h], ['2B', s => s.bat.d], ['3B', s => s.bat.t], ['HR', s => s.bat.hr],
  ['RBI', s => s.bat.rbi], ['BB', s => s.bat.bb], ['HBP', s => s.bat.hbp], ['SO', s => s.bat.k], ['SB', s => s.bat.sb], ['CS', s => s.bat.cs],
  ['AVG', s => rate(s.bat.h, s.bat.ab)],
  ['OBP', s => rate(s.bat.h + s.bat.bb + s.bat.hbp, s.bat.ab + s.bat.bb + s.bat.hbp + s.bat.sf)],
  ['SLG', s => rate(totalBases(s), s.bat.ab)],
  ['OPS', s => { const b = s.bat, pa = b.ab + b.bb + b.hbp + b.sf; return pa && b.ab ? rate((b.h + b.bb + b.hbp) / pa + totalBases(s) / b.ab, 1) : '-' }],
]
const totalBases = (s: StatLine) => s.bat.h + s.bat.d + 2 * s.bat.t + 3 * s.bat.hr

// 같은 약자라도 투수 기록은 맞은 쪽 뜻이라 따로 둔다
const HITTER_TIPS: Record<string, string> = {
  G: '경기', PA: '타석', AB: '타수', R: '득점', H: '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', RBI: '타점',
  BB: '볼넷', HBP: '몸에 맞는 공', SO: '삼진', SB: '도루 성공', CS: '도루 실패',
  AVG: '타율 (안타 ÷ 타수)', OBP: '출루율', SLG: '장타율', OPS: '출루율 + 장타율',
}
const PITCHER_TIPS: Record<string, string> = {
  W: '승', L: '패', ERA: '평균자책점 (9이닝당 자책점)', G: '경기', GS: '선발 등판', CG: '완투', SHO: '완봉', SV: '세이브', HLD: '홀드', BS: '블론 세이브 (세이브 상황에서 올라와 동점을 내줌)',
  IP: '투구 이닝 (소수점 뒤는 아웃 수)', H: '피안타', R: '실점', ER: '자책점', HR: '피홈런', BB: '볼넷 허용', HBP: '몸에 맞는 공', SO: '탈삼진',
  WHIP: '이닝당 출루 허용 (피안타 + 볼넷) ÷ 이닝', 'K/9': '9이닝당 탈삼진',
}

const METRIC_TIPS: Record<string, string> = {
  ISO: '순장타율 (장타율 − 타율)', BABIP: '인플레이 타구의 안타 비율', 'BB%': '볼넷 비율', 'K%': '삼진 비율', 'BB/K': '볼넷 ÷ 삼진', 'SB%': '도루 성공률',
  wOBA: '가중 출루율', 'wRC+': '레벨 평균을 100으로 본 공격 생산력', 'Hard%': '강한 타구 비율', 'GB%': '땅볼 비율', 'LD%': '직선타 비율',
  RISP: '득점권 타율(투수는 피안타율)', vsL: '좌투수 상대 타율(투수는 좌타자 상대 피안타율)', vsR: '우투수 상대 타율', GIDP: '병살타', E: '수비 실책', FPCT: '수비율 (실책 없이 처리한 비율)', AST: '외야수 보살 (송구로 잡은 주자)', 'RTO%': '포수의 도루 저지율',
  WAR: '대체 선수보다 더한 승수(약식)', FIP: '수비를 뺀 평균자책점', 'ERA+': '레벨 평균을 100으로 본 평균자책점(높을수록 좋음)', 'K/BB': '삼진 ÷ 볼넷',
  'BB/9': '9이닝당 볼넷', 'HR/9': '9이닝당 피홈런', BAA: '피안타율', 'P/IP': '이닝당 투구 수', QS: '퀄리티스타트 (6이닝 3실점 이하 선발)', 'IRS%': '물려받은 주자 중 홈에 들여보낸 비율',
}
/** WAR의 자리 보정(풀타임 600타석 기준 득점) */
const POSITION_RUNS: Record<string, number> = { C: 12.5, SS: 7.5, '2B': 2.5, '3B': 2.5, CF: 2.5, LF: -7.5, RF: -7.5, '1B': -12.5, DH: -17.5 }

/** 하루 화면 맨 위의 올 시즌 성적. 지금 뛰는 레벨 것만 */
export function seasonLine(world: World): [string, string | number][] {
  const id = world.me.playerId, isPitcher = world.players[id].position === 'P'
  const levels = levelStats(world, id) // 나눈 기록이 없는 예전 저장은 전체 성적
  // 포스트시즌을 치르는 동안에는 그 성적을 보여 준다(아직 안 나섰으면 0)
  const post = inMyPostseason(world) ? world.me.postSplits?.find(x => x.year === world.year && x.teamId === world.me.teamId && x.level === world.me.level)?.stat ?? emptyStat() : null
  const s = post ?? (levels.length ? levels.find(x => x.level === world.me.level)?.stat : world.stats[id]) ?? emptyStat(), cols = isPitcher ? PITCHER : HITTER
  const keys = isPitcher ? [['G', '경기'], ['W', '승'], ['L', '패'], ['SV', '세이브'], ['IP', '이닝'], ['SO', '탈삼진'], ['ERA', '평균자책'], ['WHIP', 'WHIP']]
    : [['G', '경기'], ['AB', '타수'], ['H', '안타'], ['HR', '홈런'], ['RBI', '타점'], ['SB', '도루'], ['AVG', '타율'], ['OBP', '출루율'], ['OPS', 'OPS']]
  return keys.map(([key, label]) => [label, cols.find(c => c[0] === key)![1](s)])
}

/** 열 하나의 값. 열 이름은 기록 탭과 같다 */
export const statValue = (s: StatLine, isPitcher: boolean, key: string): string | number => (isPitcher ? PITCHER : HITTER).find(c => c[0] === key)![1](s)

/** 선수 정보 창의 대표 기록. 계산은 기록 탭의 열을 그대로 쓴다. 예전 저장에 없는 값은 0 */
export function keyStats(s: StatLine, isPitcher: boolean): string[] {
  const cols = isPitcher ? PITCHER : HITTER
  const v = (key: string) => cols.find(c => c[0] === key)![1](s) ?? 0
  return isPitcher
    ? [`${v('W')}승`, `${v('L')}패`, `${v('SV')}세이브`, `${v('HLD')}홀드`, `평균자책점 ${v('ERA')}`, `WHIP ${v('WHIP')}`]
    : [`타율 ${v('AVG')}`, `타점 ${v('RBI')}`, `출루율 ${v('OBP')}`, `장타율 ${v('SLG')}`, `홈런 ${v('HR')}`, `도루 ${v('SB')}`]
}

const DECISIONS = ['W', 'L', 'CG', 'SHO', 'SV', 'HLD', 'BS']
const PITCHER: [string, (s: StatLine) => string | number][] = [
  ['W', s => s.pitch.w], ['L', s => s.pitch.l], ['ERA', s => per(earnedRuns(s.pitch) * 27, s.pitch.outs)], ['G', s => s.g], ['GS', s => s.gs],
  ['CG', s => s.pitch.cg], ['SHO', s => s.pitch.sho], ['SV', s => s.pitch.sv], ['HLD', s => s.pitch.hld], ['BS', s => s.pitch.bs ?? 0],
  ['IP', s => `${Math.floor(s.pitch.outs / 3)}.${s.pitch.outs % 3}`], ['H', s => s.pitch.h], ['R', s => s.pitch.r], ['ER', s => earnedRuns(s.pitch)],
  ['HR', s => s.pitch.hr], ['BB', s => s.pitch.bb], ['HBP', s => s.pitch.hbp], ['SO', s => s.pitch.k],
  ['WHIP', s => per((s.pitch.h + s.pitch.bb) * 3, s.pitch.outs)], ['K/9', s => per(s.pitch.k * 27, s.pitch.outs)],
]

/** 한 해 전체에서 구단별 줄을 뺀 나머지. 구단별로 나누기 전에 쌓인 기록이다 */
function remainder(total: StatLine, parts: SeasonLine[]): StatLine {
  const rest = emptyStat()
  rest.g = total.g - parts.reduce((a, p) => a + p.stat.g, 0)
  rest.gs = total.gs - parts.reduce((a, p) => a + p.stat.gs, 0)
  rest.field = total.field - parts.reduce((a, p) => a + p.stat.field, 0)
  for (const k of Object.keys(emptyBat()) as (keyof StatLine['bat'])[]) rest.bat[k] = (total.bat[k] ?? 0) - parts.reduce((a, p) => a + (p.stat.bat[k] ?? 0), 0)
  for (const k of Object.keys(emptyPitch()) as (keyof StatLine['pitch'])[]) rest.pitch[k] = (total.pitch[k] ?? 0) - parts.reduce((a, p) => a + (p.stat.pitch[k] ?? 0), 0)
  return rest
}

function lines(world: World): Line[] {
  const splits = world.me.splits ?? []
  const years = [...world.me.seasons]
  if (!years.some(s => s.year === world.year)) years.push({ year: world.year, teamId: world.me.teamId, level: world.me.level, stat: world.stats[world.me.playerId] ?? emptyStat() })
  return years.sort((a, b) => a.year - b.year).flatMap(total => {
    const parts = splits.filter(s => s.year === total.year)
    const rest = remainder(total.stat, parts)
    const old: Line[] = rest.g > 0 ? [{ year: total.year, teamId: total.teamId, level: null, stat: rest, partial: true }] : []
    const rows = LEVELS.flatMap(level => {
      const at = parts.filter(p => p.level === level)
      return at.length ? [{ year: total.year, teamId: at.map(p => p.teamId).join('/'), level, stat: sumSeasons(at), partial: false }] : []
    })
    if (!parts.length && total.year === world.year && world.played?.[world.me.playerId]) return levelStats(world, world.me.playerId).map(r => ({ ...r, year: total.year, teamId: total.teamId, partial: false }))
    return [...old, ...rows]
  })
}

const ONGOING = '진행 중'
const fallResult = (l: { champion: boolean; star: boolean }) => [l.champion ? '우승' : '', l.star ? '올스타' : ''].filter(Boolean).join(' · ') || '-'

export function recordTables(world: World): { head: string[]; tips: Record<string, string>; season: Row[]; career: Row[]; post: Row[]; titles: string[]; intl: Row[]; afl: Row[]; winter: Row[]; advanced: { head: string[]; tips: Record<string, string>; rows: Row[] } } {
  const isP = world.players[world.me.playerId].position === 'P'
  const cols = isP ? PITCHER : HITTER
  const cells = (s: StatLine, partial: boolean) => cols.map(([name, get]) => (partial && DECISIONS.includes(name) ? '-' : get(s)))
  const all = lines(world)
  const label = (level: Level | null) => (level === null ? '-' : level === 'MLB' ? 'MLB' : LEVEL_NAME_KO[level])
  const career = [...[...LEVELS].reverse(), null].flatMap(level => {
    const group = all.filter(l => l.level === level)
    if (!group.length) return []
    const sum = emptyStat()
    for (const { stat } of group) { sum.g += stat.g; sum.gs += stat.gs; sum.field += stat.field; addBatting(sum.bat, stat.bat); addPitching(sum.pitch, stat.pitch) }
    return [[level === null ? '구분 전' : label(level), ...cells(sum, level === null)]]
  })
  const team = (ids: string) => ids.split('/').map(id => TEAMS.find(t => t.id === id)?.nameKo ?? id).join(' · ')
  // 참가 중인 리그·대회는 끝나기 전에도 지금까지의 성적을 한 줄로 보인다
  const now = world.afl?.stage === 'play' && world.afl.stat.g ? world.afl : null
  const going = world.intl?.stage === 'play' && world.intl.stat.g ? world.intl : null
  const fall = [...(world.me.afl ?? []).map(l => ({ ...l, result: fallResult(l) })),
    ...(now ? [{ year: now.year, league: now.league, team: now.mine, stat: now.stat, result: ONGOING }] : [])]
  const pos = POSITION_RUNS[world.players[world.me.playerId].position] ?? 0
  const sheet = (stat: StatLine, year: number, level: Level) => metricSheet(stat, isP, (year === world.year ? world.lg : world.lgPast?.[year])?.[level] ?? DEFAULT_BASE, pos)
  return {
    advanced: {
      head: metricSheet(emptyStat(), isP, DEFAULT_BASE).map(([name]) => name),
      tips: METRIC_TIPS,
      rows: all.flatMap(l => (l.level && !l.partial ? [[l.year, team(l.teamId), label(l.level), ...sheet(l.stat, l.year, l.level).map(([, v]) => v)]] : [])),
    },
    head: cols.map(c => c[0]),
    tips: isP ? PITCHER_TIPS : HITTER_TIPS,
    afl: fall.filter(l => !l.league).map(l => [l.year, LEAGUES.afl.teams[l.team], l.result, ...cells(l.stat, false)]),
    winter: fall.filter(l => l.league).map(l => [l.year, LEAGUES[leagueKey(l)].short, LEAGUES[leagueKey(l)].teams[l.team], l.result, ...cells(l.stat, false)]),
    intl: [...(world.me.intl ?? []).map(l => [l.year, TOURNAMENT_KO[l.kind], NATIONALITY_KO[l.nation], INTL_RESULT_KO[l.result], ...cells(l.stat, false)]),
      ...(going ? [[going.year, TOURNAMENT_KO[going.kind], NATIONALITY_KO[myNation(world)], ONGOING, ...cells(going.stat, false)]] : [])],
    post: (world.me.postSplits ?? []).map(l => [l.year, team(l.teamId), label(l.level), ...cells(l.stat, false)]),
    titles: (world.me.minorTitles ?? []).map(t => `${t.year}년 ${label(t.level)} 우승`),
    season: all.map(l => [l.year, team(l.teamId), label(l.level), ...cells(l.stat, l.partial)]),
    career,
  }
}
