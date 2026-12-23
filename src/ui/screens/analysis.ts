import { npcOf } from '../../npc/state'
import { opinionOf } from '../../career/opinion'
import { DIM_KO, HEAT_KO, TYPE_HEAD, exitOf, gamesOf, gameId, groupBy, heatValue, heatmap, lineHead, lineOf, paText, pitchText, roleOf, seasonsOf, thin, totalOf, typeRows, type Dim, type HeatMetric } from '../../career/scout-view'
import { PITCH_INFO, PITCH_TYPES } from '../../sim/repertoire'
import { teamLabel, type ScoutRow } from '../../career/scout'
import type { Ctx } from '../app'
import { dropdown } from '../dropdown'
import { h, table } from '../dom'
import { tabBar, tabbed } from '../shell'

// 화면을 다시 그려도 고른 탭과 보기가 남는다
type Tab = 'summary' | 'team' | 'who' | 'situation' | 'park' | 'heat' | 'types' | 'replay'
let tab: Tab = 'summary', situation: Dim = 'risp', metric: HeatMetric = 'n', typeSel = 'all', season = 'all', game = ''
const TABS = [['summary', '개요'], ['team', '상대 팀'], ['who', '상대 선수'], ['situation', '상황'], ['park', '구장'], ['heat', '히트맵'], ['types', '구종'], ['replay', '복기']] as const

export function renderAnalysis(ctx: Ctx): HTMLElement {
  const w = ctx.world!, role = roleOf(w), analyst = npcOf(w, 'analyst')
  const seasons = seasonsOf(w)
  const all = w.me.scout?.rows ?? [], rows = season === 'all' ? all : all.filter(r => String(r.y) === season)
  const bar = tabBar(TABS, tab, id => { tab = id; ctx.refresh() })
  const head = [
    h('p', {}, `전력분석팀 ${analyst.name} · 신뢰 ${Math.round(analyst.trust)}`), h('p', { className: 'note' }, opinionOf(w, 'analyst')),
    h('div', { className: 'field' }, h('span', {}, '시즌'), dropdown('시즌', [{ value: 'all', label: '최근 3시즌' }, ...seasons.map(y => ({ value: String(y), label: `${y}년` }))], season,
      v => { season = v; ctx.refresh() })),
  ]
  if (!all.length && !Object.keys(w.me.scout?.old ?? {}).length) return tabbed('analysis', bar, h('div', { className: 'narrow' }, ...head, h('p', {}, '아직 쌓인 자료가 없습니다. 경기에 나서면 타석과 투구가 기록됩니다.')))
  const body: (HTMLElement | null)[] = tab === 'summary' ? summary(rows, role, seasons)
    : tab === 'team' ? [dimTable(ctx, 'team', rows)] : tab === 'who' ? [dimTable(ctx, 'who', rows)] : tab === 'park' ? [dimTable(ctx, 'park', rows)]
    : tab === 'situation' ? situationPane(ctx, rows) : tab === 'heat' ? heatPane(ctx, rows, role) : tab === 'types' ? typesPane(rows, role) : replayPane(ctx, rows, role)
  return tabbed('analysis', bar, h('div', { className: 'narrow' }, ...head, ...body))
}

function summary(rows: ScoutRow[], role: 'bat' | 'pit', seasons: number[]): HTMLElement[] {
  const label = role === 'bat' ? '내 타석' : '내가 상대한 타석'
  return [
    h('h3', {}, `${label} 요약`), table(['구분', ...lineHead(role)], [['합계', ...lineOf(totalOf(rows))],
      ...seasons.map(y => [`${y}년`, ...lineOf(totalOf(rows.filter(r => r.y === y)))])]),
    h('p', { className: 'note' }, '기대 지표는 맞은(친) 타구의 종류와 질로 계산한 기대 결과입니다(구장·날씨·수비·주력 반영). 실제와의 차이가 크면 결과가 운에 좌우됐다는 뜻입니다.'),
  ]
}

function dimTable(ctx: Ctx, dim: Dim, rows: ScoutRow[]): HTMLElement {
  const g = groupBy(ctx.world!, dim, rows).slice(0, 40), role = roleOf(ctx.world!)
  return g.length ? h('div', {}, table([DIM_KO[dim], ...lineHead(role)], g.map(x => [x.label + (thin(x.agg) ? ' *' : ''), ...lineOf(x.agg)])), h('p', { className: 'note' }, '* 표본이 작은 구분(15타석 미만)입니다.')) : h('p', {}, '자료가 없습니다.')
}

function situationPane(ctx: Ctx, rows: ScoutRow[]): HTMLElement[] {
  const dims: Dim[] = ['risp', 'bases', 'diff', 'count', 'inn', 'outs', 'hand', 'home', 'lv', 'slot', 'entry', 'pos', 'role', 'form', 'dir', 'zone']
  return [h('div', { className: 'field' }, h('span', {}, '구분'), dropdown('구분', dims.map(d => ({ value: d, label: DIM_KO[d] })), situation, v => { situation = v as Dim; ctx.refresh() })), dimTable(ctx, situation, rows)]
}

function heatPane(ctx: Ctx, rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  const used = new Set(rows.flatMap(r => r.p.map(p => p[0])))
  const hm = heatmap(rows, typeSel === 'all' ? undefined : Number(typeSel)), zone = new Set([6, 7, 8, 11, 12, 13, 16, 17, 18])
  const vals = hm.cells.map(c => heatValue(c, metric, hm.total)), max = Math.max(0.0001, ...vals.map(v => v ?? 0))
  const fmt = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`)
  const grid = h('table', { className: 'heat' }, h('tbody', {}, ...[0, 1, 2, 3, 4].map(r => h('tr', {}, ...[0, 1, 2, 3, 4].map(c => {
    const i = r * 5 + c, v = vals[i]
    return h('td', { style: `text-align:center;padding:6px 10px;background:rgba(59,130,246,${v === null ? 0 : (0.12 + 0.7 * v / max).toFixed(2)});${zone.has(i) ? 'outline:2px solid #1d4ed8;outline-offset:-2px;' : ''}`,
      title: `${i + 1}번 · 투구 ${hm.cells[i].n}` }, h('small', {}, String(i + 1)), h('div', {}, fmt(v)))
  })))))
  return [
    h('div', { className: 'field' }, h('span', {}, '지표'), dropdown('지표', (Object.keys(HEAT_KO) as HeatMetric[]).map(m => ({ value: m, label: HEAT_KO[m] })), metric, v => { metric = v as HeatMetric; ctx.refresh() })),
    h('div', { className: 'field' }, h('span', {}, '구종'), dropdown('구종', [{ value: 'all', label: '전체' }, ...[...used].sort((a, b) => a - b).map(t => ({ value: String(t), label: PITCH_INFO[PITCH_TYPES[t]].nameKo }))], typeSel, v => { typeSel = v; ctx.refresh() })),
    h('p', { className: 'note' }, role === 'bat' ? '포수 시점, 번호는 위에서 아래·왼쪽에서 오른쪽입니다. 굵은 테두리가 스트라이크존이고, 값은 내가 상대한 투구입니다.' : '포수 시점, 번호는 위에서 아래·왼쪽에서 오른쪽입니다. 굵은 테두리가 스트라이크존이고, 값은 내가 던진 투구입니다.'),
    grid, h('p', { className: 'note' }, `격자 밖 ${hm.off.n}구 · 전체 ${hm.total}구. 헛스윙률·안타율은 5회 이상 표본이 있는 칸만 보입니다.`),
  ]
}

function typesPane(rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  return [h('h3', {}, role === 'pit' ? '내가 던진 구종' : '내가 상대한 구종'), table(TYPE_HEAD, typeRows(rows))]
}

function replayPane(ctx: Ctx, rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  const games = gamesOf(rows)
  if (!games.length) return [h('p', {}, '자료가 없습니다.')]
  if (!games.some(g => g.id === game)) game = games[0].id
  const list = rows.filter(r => gameId(r) === game)
  return [
    h('div', { className: 'field' }, h('span', {}, '경기'), dropdown('경기', games.slice(0, 60).map(g => ({ value: g.id, label: g.label })), game, v => { game = v; ctx.refresh() })),
    table(['회', '아웃', role === 'bat' ? '상대 투수' : '상대 타자', '투구', '결과', '타구(환산)'], list.map((r, i) => [`${r.inn}회`, r.outs, ctx.world!.players[r.who]?.name ?? r.who,
      h('div', {}, ...r.p.map(p => h('div', {}, pitchText(p)))), paText(r) + (r.rbi ? ` · ${r.rbi}타점` : ''), exitOf(r, i) ?? '-'])),
    h('p', { className: 'note' }, `상대 ${teamLabel(list[0].opp)}. 타구 속도·각도는 타구의 종류와 질로 환산한 표시용 값이며 경기 계산에는 쓰이지 않습니다.`),
  ]
}
