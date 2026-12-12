import { LEVELS, TEAMS, type Level } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { withEmblem } from '../emblem'
import { standingsRows } from '../format'

let level: Level = 'MLB', league: 'AL' | 'NL' = 'AL'
const ROUND_KO = { WC: '와일드카드', DS: '디비전시리즈', CS: '챔피언십시리즈', WS: '월드시리즈', done: '종료' } as const

export function renderLeague(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const sel = (opts: [string, string][], v: string, on: (x: string) => void) =>
    h('select', { value: v, onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, ...opts.map(([k, t]) => h('option', { value: k }, t)))
  const name = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  const ps = w.postseason
  return h('main', {},
    h('h2', {}, '팀 순위'),
    h('div', { className: 'row' }, sel(LEVELS.map(l => [l, l]), level, v => { level = v as Level; ctx.refresh() }), sel([['AL', '아메리칸리그'], ['NL', '내셔널리그']], league, v => { league = v as typeof league; ctx.refresh() })),
    h('div', { className: 'cols' }, h('div', {},
    table(['팀', '승', '패', '승률'], standingsRows(w, level, league).map(r => [withEmblem(r.teamId, r.team), r.w, r.l, r.pct])),
    ), h('div', {},
    ps ? h('section', {}, h('h3', {}, `포스트시즌 — ${ROUND_KO[ps.round]}`),
      table(['라운드', '대진', '결과'], ps.series.map(s => [ROUND_KO[s.round], h('span', {}, withEmblem(s.high, name(s.high)), ' vs ', withEmblem(s.low!, name(s.low!))), `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
      ps.champion ? h('p', {}, `${w.year}년 우승: ${name(ps.champion)}`) : null) : null)))
}
