import { LEVELS, TEAMS, type Level } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { withEmblem } from '../emblem'
import { standingsRows } from '../format'
import { intlTabs, renderIntlStandings, showEvent } from '../tournament'

// 고르기 전에는 내 레벨·리그를 따라간다
let level: Level | null = null, league: 'AL' | 'NL' | null = null
const ROUND_KO = { WC: '와일드카드', DS: '디비전시리즈', CS: '챔피언십시리즈', WS: '월드시리즈', done: '종료' } as const

export function renderLeague(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  if (showEvent(ctx)) return renderIntlStandings(ctx)
  const sel = (name: string, opts: [string, string][], v: string, on: (x: string) => void) =>
    dropdown(name, opts.map(([value, label]) => ({ value, label })), v, on)
  const name = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  const ps = w.postseason, mp = w.minorPost
  const lv = level ?? w.me.level, lg = league ?? TEAMS.find(t => t.id === w.me.teamId)!.league
  const rows = standingsRows(w, lv, lg)
  const standings = table(['팀', '승', '패', '승률'], rows.map(r => [withEmblem(r.teamId, r.team), r.w, r.l, r.pct]))
  standings.querySelectorAll('tbody tr')[rows.findIndex(r => r.teamId === w.me.teamId)]?.classList.add('mine')
  return h('main', { className: 'league' },
    h('h2', {}, '팀 순위'),
    intlTabs(ctx),
    h('div', { className: 'row' }, sel('레벨', LEVELS.map(l => [l, l]), lv, v => { level = v as Level; ctx.refresh() }), sel('리그', [['AL', '아메리칸리그'], ['NL', '내셔널리그']], lg, v => { league = v as 'AL' | 'NL'; ctx.refresh() })),
    h('div', { className: 'cols' }, h('div', {},
    standings,
    ), h('div', {},
    ps ? h('section', {}, h('h3', {}, `포스트시즌 — ${ROUND_KO[ps.round]}`),
      table(['라운드', '대진', '결과'], ps.series.map(s => [ROUND_KO[s.round], h('span', {}, withEmblem(s.high, name(s.high)), ' vs ', withEmblem(s.low!, name(s.low!))), `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
      ps.champion ? h('p', {}, `${w.year}년 우승: ${name(ps.champion)}`) : null)
      : mp && mp.level === lv ? h('section', {}, h('h3', {}, `${lv} 포스트시즌`),
        table(['라운드', '대진', '결과'], mp.series.map(s => [s.round === 'SF' ? '준결승' : '결승', h('span', {}, withEmblem(s.high, name(s.high)), ' vs ', withEmblem(s.low, name(s.low))), `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
        mp.champion ? h('p', {}, `${w.year}년 우승: ${name(mp.champion)}`) : null) : null)))
}
