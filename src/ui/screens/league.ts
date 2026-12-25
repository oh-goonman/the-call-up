import { ROUND_KO } from '../../career/postseason'
import { LEVELS, type Level, teamById } from '../../data/teams'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { withEmblem } from '../emblem'
import { gamesBehind, standingsRows } from '../format'
import { leaderBoards } from '../leaders'
import { showPlayer } from '../player-dialog'
import { tabBar, tabbed } from '../shell'
import { eventName, eventTitle, intlStandingsView, showEvent } from '../tournament'
import { inEvent } from '../../career/event-day'

// 고르기 전에는 내 레벨·리그를 따라간다
let level: Level | null = null, league: 'AL' | 'NL' | null = null
let view: 'team' | 'player' = 'team', pitching: boolean | null = null

const DIVISIONS = [['West', '서부지구'], ['Central', '중부지구'], ['East', '동부지구']] as const

export function renderLeague(ctx: Ctx): HTMLElement {
  const w = ctx.world!, event = showEvent(ctx)
  const name = (id: string) => teamById(id).nameKo
  const ps = w.postseason, mp = w.minorPost
  const lv = level ?? w.me.level, lg = league ?? teamById(w.me.teamId).league
  const sel = (label: string, opts: [string, string][], v: string, on: (x: string) => void) =>
    dropdown(label, opts.map(([value, text]) => ({ value, label: text })), v, on)
  type Tab = 'event' | 'team' | 'player'
  const bar = tabBar<Tab>([...inEvent(w) ? [['event', eventName(w)] as const] : [], ['team', '팀 순위'], ['player', '선수 순위']], event ? 'event' : view,
    id => { ctx.ui.clubView = id !== 'event'; if (id !== 'event') view = id; ctx.refresh() },
    ...event ? [] : [sel('레벨', LEVELS.map(l => [l, l]), lv, v => { level = v as Level; ctx.refresh() }),
      sel('리그', [['AL', '아메리칸리그'], ['NL', '내셔널리그']], lg, v => { league = v as 'AL' | 'NL'; ctx.refresh() })])
  if (event) return tabbed('league', bar, eventTitle(w), intlStandingsView(w))
  if (view === 'player') {
    const arms = pitching ?? w.players[w.me.playerId].position === 'P'
    const board = leaderBoards(w, lv, lg, arms).map(b => {
      const t = table(['순위', '선수', '팀', b.title], b.rows.map(r => [r.rank, h('button', { type: 'button', className: 'link', onclick: () => showPlayer(w, r.id, ctx.store) }, r.name), r.teamId, r.value]))
      t.querySelectorAll('tbody tr').forEach((tr, i) => { if (b.rows[i].me) tr.classList.add('mine') })
      return h('section', {}, h('h3', {}, b.title), b.rows.length ? t : h('p', {}, '아직 기록이 없습니다.'), b.note ? h('p', { className: 'note' }, b.note) : null)
    })
    const side = (label: string, on: boolean, pick: boolean) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => { pitching = pick; ctx.refresh() } }, label)
    return tabbed('league', bar,
      h('div', { className: 'row tabs' }, side('타자', !arms, false), side('투수', arms, true)),
      h('div', { className: 'leaders' }, ...board))
  }
  const rows = standingsRows(w, lv, lg)
  const divisions = DIVISIONS.map(([id, label]) => {
    const inside = rows.filter(r => teamById(r.teamId).division === id)
    const t = table(['팀', '승', '패', '승률', '승차'], inside.map(r => [withEmblem(r.teamId, name(r.teamId)), r.w, r.l, r.pct, gamesBehind(inside[0], r)]))
    t.querySelectorAll('tbody tr')[inside.findIndex(r => r.teamId === w.me.teamId)]?.classList.add('mine')
    return h('section', {}, h('h3', {}, label), t)
  })
  return tabbed('league', bar,
    h('div', { className: 'three' }, ...divisions),
    ps ? h('section', {}, h('h3', {}, `포스트시즌 — ${ROUND_KO[ps.round]}`),
      table(['라운드', '대진', '결과'], ps.series.map(s => [ROUND_KO[s.round], h('span', {}, withEmblem(s.high, name(s.high)), ' vs ', withEmblem(s.low!, name(s.low!))),
        `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
      ps.champion ? h('p', {}, `${w.year}년 우승: ${name(ps.champion)}`) : null)
      : mp && mp.level === lv ? h('section', {}, h('h3', {}, `${lv} 포스트시즌`),
        table(['라운드', '대진', '결과'], mp.series.map(s => [s.round === 'SF' ? '준결승' : '결승', h('span', {}, withEmblem(s.high, name(s.high)), ' vs ', withEmblem(s.low, name(s.low))),
          `${s.wins.high}-${s.wins.low}${s.winner ? ` · ${name(s.winner)} 승` : ''}`])),
        mp.champion ? h('p', {}, `${w.year}년 우승: ${name(mp.champion)}`) : null) : null)
}
