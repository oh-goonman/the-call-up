// 미국 생활이 끝난 뒤의 돌아보기와 커리어 한 장. DOM 없이 값만 만든다
import { metricSheet, DEFAULT_BASE } from '../career/metrics'
import { posKo } from '../career/rules'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import { addBatting, addPitching, emptyStat, statOf, type SeasonLine, type StatLine, type World } from '../career/world'
import { LEVELS, NATIONALITY_KO, teamById } from '../data/teams'
import { formatEntry, formatSalary, newsWhen } from './format'
import { statValue } from './records'

export const END_REASON = { own: '스스로 미국 생활을 마치기로 했습니다.', unsigned: '계약하자는 구단이 없었습니다.', age: '더는 선수 생활을 이어가기 어려웠습니다.' } as const

/** 끝난 뒤에 고르는 길. [제목, [저장 값, 이름, 한 줄]] */
export const PATHS: [string, [string, string, string][]][] = [
  ['은퇴', [['coach', '지도자 전향', '배운 것을 이제 가르칩니다.'], ['front', '프런트 전향', '유니폼을 벗고 구단을 만드는 일을 시작합니다.'], ['second', '제2의 커리어', '야구 밖에서 다음 인생을 시작합니다.']]],
  ['타국 리그 도전', ([['kbo', '한국', 'KBO'], ['npb', '일본', 'NPB'], ['cpbl', '대만', 'CPBL'], ['lmb', '멕시코', 'LMB'], ['lidom', '도미니카공화국', 'LIDOM'], ['lvbp', '베네수엘라', 'LVBP'], ['lbprc', '푸에르토리코', 'LBPRC'], ['snb', '쿠바', 'SNB'], ['cbl', '캐나다', 'CBL']] as [string, string, string][])],
]
const ABROAD = PATHS[1][1]
export const pathName = (id: string): string => {
  const league = ABROAD.find(p => p[0] === id)
  return league ? `${league[1]} ${league[2]} 도전` : PATHS[0][1].find(p => p[0] === id)?.[1] ?? ''
}

export type Scene = { title: string; big: string; small: string[]; clubs?: { teamId: string; name: string; years: string }[] }

const INTL_KO = { champion: '우승', runnerUp: '준우승', semi: '4강', quarter: '8강', group: '조별 탈락' } as const
const INTL_ORDER = Object.keys(INTL_KO)
const team = (id: string) => teamById(id).nameKo
const n = (x: number) => x.toLocaleString('en-US')

function sum(lines: SeasonLine[]): StatLine {
  const s = emptyStat()
  for (const { stat } of lines) { s.g += stat.g; s.gs += stat.gs; s.field += stat.field; addBatting(s.bat, stat.bat); addPitching(s.pitch, stat.pitch) }
  return s
}

function facts(w: World) {
  const id = w.me.playerId, player = w.players[id], isP = player.position === 'P'
  const year = w.me.end?.year ?? w.year, age = w.me.end?.age ?? player.age
  const seasons = [...w.me.seasons]
  if (!seasons.some(s => s.year === w.year) && w.stats[id]) seasons.push({ year: w.year, teamId: w.me.teamId, level: w.me.level, stat: statOf(w, id) })
  // 구단별로 나누기 전의 예전 저장은 시즌 줄만 있어 구단 장면과 표를 뺀다
  const lines = (w.me.splits?.length ? w.me.splits : seasons).filter(l => l.stat.g > 0)
  const first = Math.min(year, ...seasons.map(s => s.year), ...lines.map(l => l.year))
  const mlb = lines.filter(l => l.level === 'MLB')
  const top = mlb.length ? mlb : lines
  const war = (ls: SeasonLine[]) => ls.reduce((a, l) => a + Number(metricSheet(l.stat, isP,
    (l.year === w.year ? w.lg : w.lgPast?.[l.year])?.[l.level] ?? DEFAULT_BASE).find(([k]) => k === 'WAR')![1]), 0)
  const clubs = w.me.splits?.length ? [...new Set(lines.map(l => l.teamId))].map(teamId => {
    const own = lines.filter(l => l.teamId === teamId), from = Math.min(...own.map(l => l.year)), to = Math.max(...own.map(l => l.year))
    return { teamId, name: team(teamId), from, years: from === to ? String(from) : `${from}–${to}`, lines: own }
  }).sort((a, b) => a.from - b.from) : []
  return { id, player, isP, year, age, first, firstAge: age - (year - first), lines, mlb, top, clubs, war }
}

const awardName = (a: string) => a.replace(/^\d{4}년? (?:AL |NL )?/, '')
const bioYears = (w: World, bio: string) => w.news.filter(x => x.bio === bio).map(x => x.year)

/** 큰 것부터: 우승 > MVP·사이영 > 신인왕 > 올스타 > 그 밖 */
function honors(w: World): string[] {
  const count = new Map<string, number>()
  const add = (name: string, by = 1) => { if (by) count.set(name, (count.get(name) ?? 0) + by) }
  add('월드시리즈 우승', bioYears(w, '월드시리즈 우승').length)
  add('올스타', bioYears(w, '올스타 선정').length)
  for (const a of w.me.awards) add(awardName(a))
  add('마이너 우승', w.me.minorTitles?.length ?? 0)
  const rank = (name: string) => { const i = ['월드시리즈 우승', 'MVP', '사이영상', '신인왕', '올스타'].indexOf(name); return i < 0 ? (name === '마이너 우승' ? 9 : 8) : [0, 1, 1, 2, 3][i] }
  return [...count].sort((a, b) => rank(a[0]) - rank(b[0])).map(([name, c]) => `${name} ${c}회`)
}

export function endNotice(w: World): string {
  const end = w.me.end
  return [end ? newsWhen(end) : `${w.year}년`, `${end?.age ?? w.players[w.me.playerId].age}세`, end ? END_REASON[end.reason] : '선수 생활이 끝났습니다.'].join(' · ')
}

export function scenes(w: World): Scene[] {
  const f = facts(w), out: Scene[] = []
  const value = (s: StatLine, key: string) => statValue(s, f.isP, key)
  const [entryClub] = f.clubs
  out.push({ title: '첫 입단', big: `${f.firstAge}세`, small: [[`${f.first}년`, entryClub?.name].filter(Boolean).join(' · '), formatEntry(w.me.entry)] })
  if (f.mlb.length) {
    const debut = f.mlb.reduce((a, b) => (b.year < a.year ? b : a))
    out.push({ title: 'MLB 데뷔까지', big: debut.year === f.first ? '첫해' : `${debut.year - f.first}년`, small: [`${debut.year}년 · ${f.firstAge + debut.year - f.first}세 · ${team(debut.teamId)}`] })
  }
  if (f.top.length) {
    const best = f.mlb.length ? f.mlb : (() => { const level = f.lines.map(l => l.level).sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b))[0]; return f.lines.filter(l => l.level === level) })()
    const years = [...new Set(best.map(l => l.year))].map(year => ({ year, lines: best.filter(l => l.year === year) }))
    const pick = years.reduce((a, b) => (f.war(b.lines) > f.war(a.lines) ? b : a))
    const s = sum(pick.lines)
    out.push({ title: '최고의 해', big: String(pick.year), small: [f.isP ? `${value(s, 'W')}승 · 평균자책 ${value(s, 'ERA')} · ${value(s, 'SO')}탈삼진` : `타율 ${value(s, 'AVG')} · ${value(s, 'HR')}홈런 · ${value(s, 'RBI')}타점`] })
  }
  const [big, ...rest] = honors(w)
  if (big) out.push({ title: '수상', big, small: rest.length ? [rest.join(' · ')] : [] })
  const intl = w.me.intl ?? []
  if (intl.length) {
    const best = intl.reduce((a, b) => (INTL_ORDER.indexOf(b.result) < INTL_ORDER.indexOf(a.result) ? b : a))
    out.push({ title: `${NATIONALITY_KO[best.nation]} 대표팀`, big: INTL_KO[best.result], small: [intl.map(l => `${l.year} ${TOURNAMENT_KO[l.kind]}`).join(' · ')] })
  }
  if (f.clubs.length) out.push({ title: '입었던 유니폼', big: `${f.clubs.length}개`, small: [], clubs: f.clubs })
  if (f.top.length) {
    const s = sum(f.top)
    out.push({ title: f.mlb.length ? 'MLB 통산' : '마이너 통산', big: `${n(s.g)}경기`, small: [f.isP ? `${value(s, 'W')}승 ${value(s, 'L')}패 ${value(s, 'SV')}세이브 · ${value(s, 'SO')}탈삼진` : `${n(s.bat.h)}안타 · ${n(s.bat.hr)}홈런 · ${n(s.bat.rbi)}타점`] })
  }
  out.push({ title: '미국에서의 시간', big: `${f.year - f.first + 1}년`, small: ['수고했습니다.'] })
  return out
}

export type Card = {
  name: string; sub: string; span: string; totalTitle: string; total: { head: string[]; row: (string | number)[] } | null
  clubs: { head: string[]; rows: { teamId: string; cells: (string | number)[] }[]; more: number }
  honors: string[]; road: [number, string][]; money: string
}

export function careerCard(w: World): Card {
  const f = facts(w)
  const cols: [string, string][] = f.isP ? [['경기', 'G'], ['승', 'W'], ['패', 'L'], ['세이브', 'SV'], ['이닝', 'IP'], ['탈삼진', 'SO'], ['평균자책', 'ERA']]
    : [['경기', 'G'], ['타율', 'AVG'], ['안타', 'H'], ['홈런', 'HR'], ['타점', 'RBI'], ['도루', 'SB'], ['OPS', 'OPS']]
  const clubCols = cols.filter(([, k]) => (f.isP ? ['G', 'W', 'L', 'SV', 'ERA'] : ['G', 'AVG', 'HR', 'RBI', 'OPS']).includes(k))
  const cells = (ls: SeasonLine[], list: [string, string][]) => { const s = sum(ls); return list.map(([, k]) => (ls.length ? statValue(s, f.isP, k) : '-')) }
  const shown = [...f.clubs].sort((a, b) => sum(b.lines).g - sum(a.lines).g).slice(0, 5).sort((a, b) => a.from - b.from)

  const road: [number, string][] = [[f.first, w.me.entry.kind === 'draft' ? `${w.me.entry.round}라운드 ${w.me.entry.pick}순위 입단` : '입단']]
  if (f.mlb.length) road.push([Math.min(...f.mlb.map(l => l.year)), 'MLB 데뷔'])
  const allStar = bioYears(w, '올스타 선정')
  if (allStar.length) road.push([Math.min(...allStar), '첫 올스타'])
  const deals = w.news.flatMap(x => { const m = /(FA|연장) 계약 \((\d+)년, 연 (\d+)만/.exec(x.bio ?? ''); return m ? [{ year: x.year, years: Number(m[2]), pay: Number(m[3]), kind: m[1] }] : [] })
  if (deals.length) {
    const d = deals.reduce((a, b) => (b.years * b.pay > a.years * a.pay ? b : a))
    road.push([d.year, `${d.years}년 ${formatSalary(d.years * d.pay * 10)} ${d.kind} 계약`])
  }
  const champion = bioYears(w, '월드시리즈 우승')
  if (champion.length) road.push([Math.min(...champion), '월드시리즈 우승'])
  road.push([f.year, '미국 생활 마침'])

  const intl = (w.me.intl ?? []).map(l => `${l.year} ${TOURNAMENT_KO[l.kind]} ${INTL_KO[l.result]}`)
  const number = w.status[f.id].number
  return {
    name: f.player.name,
    sub: [number === undefined ? '' : `#${number}`, posKo(f.player.position), NATIONALITY_KO[f.player.nationality]].filter(Boolean).join(' · '),
    span: `${f.first}–${f.year} · ${f.firstAge}세부터 ${f.age}세까지`,
    totalTitle: f.mlb.length || !f.top.length ? 'MLB 통산' : '마이너 통산',
    total: f.top.length ? { head: [...cols.map(c => c[0]), 'WAR'], row: [...cells(f.top, cols), f.war(f.top).toFixed(1)] } : null,
    clubs: {
      head: ['구단', '기간', ...clubCols.map(c => c[0])],
      rows: shown.map(c => ({ teamId: c.teamId, cells: [c.name, c.years, ...cells(f.mlb.length ? c.lines.filter(l => l.level === 'MLB') : c.lines, clubCols)] })),
      more: f.clubs.length - shown.length,
    },
    honors: [...honors(w), ...intl].slice(0, 6),
    road: road.sort((a, b) => a[0] - b[0]).slice(0, 6),
    money: formatSalary(w.me.earningsK),
  }
}
