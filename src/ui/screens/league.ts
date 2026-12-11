import { LEVELS, teamDisplayName, TEAMS, type Level } from '../../data/teams'
import { overall } from '../../career/overall'
import { POSITION_KO } from '../../career/rules'
import { clubKey } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { faRows, formatSalary, payrollRows, rosterRows, standingsRows } from '../format'

let level: Level = 'MLB', league: 'AL' | 'NL' = 'AL'
const ROUND_KO = { WC: '와일드카드', DS: '디비전시리즈', CS: '챔피언십시리즈', WS: '월드시리즈', done: '종료' } as const

export function renderLeague(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const sel = (opts: [string, string][], v: string, on: (x: string) => void) =>
    h('select', { value: v, onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, ...opts.map(([k, t]) => h('option', { value: k }, t)))
  const club = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id])
  const name = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  const ps = w.postseason
  return h('main', {},
    h('h2', {}, '팀·리그'),
    h('div', { className: 'row' }, sel(LEVELS.map(l => [l, l]), level, v => { level = v as Level; ctx.refresh() }), sel([['AL', '아메리칸리그'], ['NL', '내셔널리그']], league, v => { league = v as typeof league; ctx.refresh() })),
    h('div', { className: 'cols' }, h('div', {},
    table(['팀', '승', '패', '승률'], standingsRows(w, level, league).map(r => [r.team, r.w, r.l, r.pct])),
    ps ? h('section', {}, h('h3', {}, `포스트시즌 — ${ROUND_KO[ps.round]}`),
      table(['라운드', '대진', '결과'], ps.series.map(s => [ROUND_KO[s.round], `${name(s.high)} vs ${name(s.low!)}`, `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
      ps.champion ? h('p', {}, `${w.year}년 우승: ${name(ps.champion)}`) : null) : null,
    ), h('div', {},
    h('h3', {}, `내 클럽 명단 — ${teamDisplayName(w.me.teamId, w.me.level)}`),
    table(['이름', '포지션', '나이', '종합', '상태'], club.map(p => [p.id === w.me.playerId ? `★ ${p.name}` : p.name, p.position === 'P' ? '투수' : POSITION_KO[p.position], p.age, Math.round(overall(p)), w.status[p.id].injury ? '부상' : ''])),
    )),
    h('h3', {}, `40인 명단 — ${TEAMS.find(t => t.id === w.me.teamId)!.nameKo}`),
    table(['이름', '포지션', '나이', '소속', '상태', '서비스', '옵션'], rosterRows(w, w.me.teamId).map(r => [r.name, r.position, r.age, r.level, r.status, `${r.serviceYears}년`, `${r.optionsLeft}년`])),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '구단 연봉'),
    table(['팀', '총액', '예산', '사치세', '여유'], payrollRows(w).map(r => [(r.teamId === w.me.teamId ? '★ ' : '') + name(r.teamId), formatSalary(r.payroll), formatSalary(r.budget), formatSalary(r.tax), formatSalary(r.room)])),
    ), h('div', {},
    h('h3', {}, 'FA 시장 (상위 15명)'),
    table(['이름', '포지션', '나이', '종합', '희망 연봉'], faRows(w, 15).map(r => [r.name, r.position, r.age, r.ovr, formatSalary(r.ask)])))))
}
