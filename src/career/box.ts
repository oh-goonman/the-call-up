/** 팀 기록: 내 팀 경기의 타자·투수 기록지. 올해 것만 남긴다. 이름과 시즌 성적은 그날 값을 담는다(대회 임시 선수는 지워진다) */
import { NATIONALITY_KO, teamDisplayName, type Level, type Nationality } from '../data/teams'
import { earnedRuns, type BoxPa, type BoxSpot, type GameResult } from '../sim/game'
import { rate3 } from '../util'
import { LEAGUES, parseFallTeam } from './fall-leagues'
import { statAt } from './perf'
import { POSITION_KO } from './rules'
import type { World } from './world'

export type BoxSide = 'away' | 'home'
export type BoxBatter = {
  name: string; slot: number; pos: string; sub?: true; mine?: true
  line: number[]                    // 타수, 득점, 안타, 타점, 홈런, 볼넷, 삼진, 도루
  avg: string                       // 그날까지의 시즌 타율
  pa: [inning: number, result: string][]
}
export type BoxPitcher = {
  name: string; mark?: '승' | '패' | '세' | '홀'; mine?: true
  line: number[]                    // 아웃, 피안타, 피홈런, 실점, 자책, 4사구, 삼진, 타자, 투구수
  era: string; whip: string
}
export type GameBox = {
  year: number; day: number; date?: string; level: Level; teams: Record<BoxSide, string>; runs: Record<BoxSide, number>
  side: BoxSide; innings: number; tag?: string
  bat: Record<BoxSide, BoxBatter[]>; pit: Record<BoxSide, BoxPitcher[]>
}

/** 화면에 보이는 팀 이름. 올스타전은 리그, 대회는 나라·가을리그 팀 */
export const gameTeamName = (id: string, level: Level, allStar = false): string => {
  if (allStar) return id === 'AL' ? '아메리칸리그' : '내셔널리그'
  if (id.startsWith('intl-')) return NATIONALITY_KO[id.slice(5) as Nationality]
  const fall = parseFallTeam(id)
  return fall ? LEAGUES[fall.key].teams[fall.team] : teamDisplayName(id, level)
}

const BASE_KO: Record<string, string> = { P: '투', C: '포', '1B': '1', '2B': '2', '3B': '3', SS: '유', LF: '좌', CF: '중', RF: '우' }
/** 안타가 간 방향(구역 기준) */
const HIT_DIR: Record<string, string> = {
  L3: '좌', '3B': '좌', G36: '좌', SS: '좌', GM: '중', '2B': '우', G12: '우', '1B': '우', L1: '우', C: '포',
  LFL: '좌', LF: '좌', LC: '좌중', CF: '중', RC: '우중', RF: '우', RFL: '우',
}

/** 타석 결과를 기록지 표기로: 3땅, 우안, 좌홈, 우희비, 유병 */
export function paText({ o, bt, z, at, fx }: BoxPa): string {
  const who = at ? BASE_KO[at] : ''
  if (o === 'K') return '삼진'
  if (o === 'BB') return '4구'
  if (o === 'HBP') return '사구'
  if (o === 'E') return `${who}실`
  if (o === 'OUT') {
    if (fx === 'SH') return `${who}희번`
    if (fx === 'SF') return `${who}희비`
    if (fx === 'BN') return `${who}번`
    if (fx === 'DP') return `${who}${at === 'P' && !bt ? '번병' : '병'}`
    return `${who}${bt === 'GB' ? '땅' : bt === 'LD' ? '직' : '비'}`
  }
  const dir = (z && HIT_DIR[z]) || who
  return `${dir}${o === '1B' ? '안' : o === '2B' ? '2' : o === '3B' ? '3' : '홈'}`
}

const POS_KO = (p: BoxSpot['pos']): string => (p === 'DH' ? '지명타자' : POSITION_KO[p])
const KIND_KO = { PH: '대타', PR: '대주자' } as const

export type BoxGame = {
  day: number; level: Level; home: string; away: string   // home·away는 팀 id(올스타전은 리그)
  side: BoxSide; allStar?: boolean; post?: boolean; date?: string; part?: '중단' | '이어하기'
}

/** 치른 경기의 기록지를 남긴다. 시즌 성적은 이 경기를 더한 뒤에 부른다 */
export function recordBox(world: World, r: GameResult, g: BoxGame): void {
  if (!r.box) return
  const me = world.me.playerId, fall = parseFallTeam(g.home), event = !!fall || g.home.startsWith('intl-')
  const season = (id: string) => (!event && world.status[id] ? statAt(world, id, g.level) : undefined)
  const name = (id: string) => world.players[id]?.name ?? id
  const mine = (id: string) => (id === me ? { mine: true as const } : {})
  const batters = (spots: BoxSpot[]): BoxBatter[] => [...spots].sort((a, b) => a.slot - b.slot).map(x => {   // 정렬은 같은 자리에서 들어온 순서를 지킨다
    const l = r.batting[x.id], s = season(x.id)?.bat, first = spots.indexOf(x) < 9
    return {
      name: name(x.id), slot: x.slot + 1, pos: x.kind && x.kind !== 'D' ? `${KIND_KO[x.kind]}·${POS_KO(x.pos)}` : POS_KO(x.pos), ...(!first && { sub: true as const }), ...mine(x.id),
      line: l ? [l.ab, l.r, l.h, l.rbi, l.hr, l.bb, l.k, l.sb] : [0, 0, 0, 0, 0, 0, 0, 0],
      avg: s && s.ab ? rate3(s.h / s.ab) : '-',
      pa: r.box!.pas.filter(p => p.id === x.id).map(p => [p.inning, paText(p)]),
    }
  })
  const pitchers = (ids: string[]): BoxPitcher[] => ids.map(id => {
    const l = r.pitching[id], s = season(id)?.pitch
    const mark = l.w ? '승' : l.l ? '패' : l.sv ? '세' : l.hld ? '홀' : undefined
    return {
      name: name(id), ...(mark && { mark }), ...mine(id),
      line: [l.outs, l.h, l.hr, l.r, earnedRuns(l), l.bb + l.hbp, l.k, l.bf, l.pitches],
      era: s && s.outs ? (earnedRuns(s) * 27 / s.outs).toFixed(2) : '-', whip: s && s.outs ? ((s.bb + s.h) * 3 / s.outs).toFixed(2) : '-',
    }
  })
  const tag = g.allStar ? '올스타전' : g.home.startsWith('intl-') ? '국제대회' : fall ? (fall.key === 'afl' ? '가을리그' : '윈터리그') : [g.post && '포스트시즌', g.part].filter(Boolean).join(' · ')
  const box: GameBox = {
    year: world.year, day: g.day, ...(g.date && { date: g.date }), level: g.level, side: g.side, innings: r.innings, ...(tag && { tag }),
    teams: { away: gameTeamName(g.away, g.level, g.allStar), home: gameTeamName(g.home, g.level, g.allStar) },
    runs: { away: r.awayRuns, home: r.homeRuns },
    bat: { away: batters(r.box.away.bats), home: batters(r.box.home.bats) },
    pit: { away: pitchers(r.box.away.pitchers), home: pitchers(r.box.home.pitchers) },
  }
  world.boxes = [...(world.boxes ?? []).filter(b => b.year === world.year), box]
}
