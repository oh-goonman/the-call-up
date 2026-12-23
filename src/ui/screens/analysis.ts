import { npcOf } from '../../npc/state'
import { opinionOf } from '../../career/opinion'
import { DIM_KO, HEAT_KO, TYPE_HEAD, exitOf, gamesOf, gameId, groupBy, heatValue, heatmap, lineHead, lineOf, paText, pitchText, roleOf, seasonsOf, thin, totalOf, typeRows, type Dim, type HeatMetric, type Role } from '../../career/scout-view'
import { blocks, competitiveness, consistency, luckRows, perGame, rolling, segments, wobaOf, type LuckRow } from '../../career/report'
import { histogram, lineChart } from '../charts'
import { recordTables } from '../records'
import { POSITION_KO } from '../../career/rules'
import { PITCH_INFO, PITCH_TYPES } from '../../sim/repertoire'
import { aggOf, teamLabel, type ScoutRow } from '../../career/scout'
import type { Ctx } from '../app'
import { dropdown } from '../dropdown'
import { h, table } from '../dom'
import { tabBar, tabbed } from '../shell'

// 화면을 다시 그려도 고른 탭과 보기가 남는다
type Top = 'report' | 'luck' | 'perf' | 'trend' | 'consistency' | 'rank'
type Sub = 'team' | 'who' | 'situation' | 'park' | 'heat' | 'types' | 'replay'
let win = 10
let top: Top = 'report', sub: Sub = 'team', situation: Dim = 'risp', metric: HeatMetric = 'n', typeSel = 'all', season = 'all', game = ''
const TOPS = [['report', '종합 성적'], ['luck', '운 변동성'], ['perf', '통합 경기력 분석'], ['trend', '성적 추세'], ['consistency', '성적 일관성'], ['rank', '상대적 경쟁력']] as const
const SUBS = [['team', '상대 팀'], ['who', '상대 선수'], ['situation', '상황'], ['park', '구장'], ['heat', '히트맵'], ['types', '구종'], ['replay', '복기']] as const

export function renderAnalysis(ctx: Ctx): HTMLElement {
  const w = ctx.world!, role = roleOf(w), analyst = npcOf(w, 'analyst')
  const seasons = seasonsOf(w)
  const all = w.me.scout?.rows ?? [], rows = season === 'all' ? all : all.filter(r => String(r.y) === season)
  const bar = tabBar(TOPS, top, id => { top = id; ctx.refresh() })
  const head = [
    h('p', {}, `전력분석팀 ${analyst.name} · 신뢰 ${Math.round(analyst.trust)}`), h('p', { className: 'note' }, opinionOf(w, 'analyst')),
    top === 'luck' || top === 'perf' || top === 'trend' || top === 'consistency' ? h('div', { className: 'field' }, h('span', {}, '시즌'), dropdown('시즌', [{ value: 'all', label: '최근 3시즌' }, ...seasons.map(y => ({ value: String(y), label: `${y}년` }))], season,
      v => { season = v; ctx.refresh() })) : null,
  ]
  const none = h('p', {}, '아직 쌓인 자료가 없습니다. 경기에 나서면 타석과 투구가 기록됩니다.')
  const hasScout = all.length > 0 || Object.keys(w.me.scout?.old ?? {}).length > 0
  const body: (HTMLElement | null)[] = top === 'report' ? reportPane(w, rows, role, seasons, hasScout)
    : top === 'rank' ? rankPane(w)
    : !hasScout ? [none]
    : top === 'luck' ? luckPane(w, rows, role)
    : top === 'trend' ? trendPane(ctx, rows, role)
    : top === 'consistency' ? consistencyPane(rows, role)
    : perfPane(ctx, rows, role)
  return tabbed('analysis', bar, h('div', { style: 'max-width:960px' }, ...head, ...body))
}

/** 종합 성적: 기록 화면과 같은 기본 기록·세이버매트릭스·WAR, 그리고 분석 기록의 요약 */
function reportPane(w: NonNullable<Ctx['world']>, rows: ScoutRow[], role: Role, seasons: number[], hasScout: boolean): (HTMLElement | null)[] {
  const { head: names, tips, season: seasonRows, career, advanced } = recordTables(w)
  const abbr = (n: string, t: Record<string, string>) => h('abbr', { 'data-tip': t[n], tabIndex: 0 }, n)
  return [
    h('h3', {}, '시즌 기록'), seasonRows.length ? table(['연도', '소속', '레벨', ...names.map(n => abbr(n, tips))], seasonRows) : h('p', {}, '아직 출전 기록이 없습니다.'),
    career.length ? h('h3', {}, '통산(레벨별)') : null, career.length ? table(['레벨', ...names.map(n => abbr(n, tips))], career) : null,
    advanced.rows.length ? h('h3', {}, '세이버매트릭스 · WAR') : null,
    advanced.rows.length ? table(['연도', '소속', '레벨', ...advanced.head.map(n => abbr(n, advanced.tips))], advanced.rows) : null,
    ...(hasScout ? summary(rows, role, seasons) : []),
  ]
}

const f3 = (x: number) => x.toFixed(3).replace(/^0/, '').replace(/^-0/, '-')
const signed = (x: number) => (Math.abs(x) < 0.0005 ? '.000' : `${x >= 0 ? '+' : ''}${f3(x)}`)

/** 운 변동성: 기대 성적과 실제 성적의 차이. 타자는 실제가 낮으면 불운, 투수는 실제가 높으면 불운 */
function luckPane(w: NonNullable<Ctx['world']>, rows: ScoutRow[], role: Role): HTMLElement[] {
  const unlucky = (x: LuckRow): string => {
    const tol = x.unit === 'count' ? 1.5 : x.label.startsWith('장타') ? 0.04 : 0.02
    const d = (role === 'bat' ? -1 : 1) * x.diff
    return d > tol ? '불운' : d < -tol ? '행운' : '비슷함'
  }
  const toRows = (rs: ScoutRow[]) => luckRows(aggOf(rs)).map(x => [x.label, x.unit === 'count' ? x.actual.toFixed(0) : f3(x.actual), x.unit === 'count' ? x.expected.toFixed(1) : f3(x.expected),
    x.unit === 'count' ? `${x.diff >= 0 ? '+' : ''}${x.diff.toFixed(1)}` : signed(x.diff), h('span', { className: `form-chip ${unlucky(x) === '불운' ? 'bad' : unlucky(x) === '행운' ? 'good' : 'normal'}` }, unlucky(x))])
  const agg = aggOf(rows), risp = rows.filter(r => r.risp)
  const out: HTMLElement[] = [
    h('h3', {}, role === 'bat' ? '기대 성적 대 실제 성적' : '기대 허용 성적 대 실제 허용 성적'),
    table(['지표', '실제', '기대', '차이', '판정'], toRows(rows)),
    h('p', { className: 'note' }, `인플레이 타구 ${agg.bip}개 기준입니다. 표본이 작으면(40개 미만) 차이가 클 수 있으니 참고만 하세요. 기대 성적은 타구의 종류와 질로 계산하며 구장·날씨·수비·주력이 반영됩니다.`),
  ]
  if (risp.length >= 10) out.push(h('h3', {}, `득점권(${risp.length}타석)`), table(['지표', '실제', '기대', '차이', '판정'], toRows(risp)))
  if (role === 'pit') {
    const s = w.stats[w.me.playerId]?.pitch
    if (s && s.bf >= 30) {
      const def = (s.dfs ?? 0) / s.bf, support: (string | number)[][] = [
        ['수비 지원', `수비력 평균 ${(50 + def).toFixed(0)}`, '50', def <= -2 ? '불운' : def >= 2 ? '행운' : '비슷함'],
        ...((s.lr ?? 0) >= 8 ? [['불펜 지원', `남긴 주자 ${s.lr}명 중 ${s.lrs ?? 0}명 득점 (${Math.round(((s.lrs ?? 0) / s.lr!) * 100)}%)`, '약 33%', (s.lrs ?? 0) / s.lr! >= 0.45 ? '불운' : (s.lrs ?? 0) / s.lr! <= 0.22 ? '행운' : '비슷함']] : []),
        ...(s.outs >= 30 ? [['득점 지원', `9이닝당 ${(((s.rs ?? 0) / s.outs) * 27).toFixed(1)}점`, '약 4.4점', ((s.rs ?? 0) / s.outs) * 27 <= 3.2 ? '불운' : ((s.rs ?? 0) / s.outs) * 27 >= 5.6 ? '행운' : '비슷함']] : []),
      ]
      out.push(h('h3', {}, '팀 지원(성적표에 영향)'), table(['구분', '내 경우', '평균', '판정'], support), h('p', { className: 'note' }, '팀에 달린 일이라 내 능력과는 별개입니다.'))
    }
  }
  return out
}

/** 성적 추세: 최근 N경기 이동 평균(타석당 wOBA)과 기대 wOBA, 호조·부진 구간 */
function trendPane(ctx: Ctx, rows: ScoutRow[], role: Role): HTMLElement[] {
  const games = perGame(rows)
  if (games.length < 5) return [h('p', {}, '경기가 5경기 이상 쌓이면 추세를 볼 수 있습니다.')]
  const pts = rolling(games, win), xs = rolling(games, win, 'xw'), segs = segments(pts, role)
  const usable = pts.filter(p => p.pa >= 20), mean = usable.length ? usable.reduce((s, p) => s + p.woba * p.pa, 0) / usable.reduce((s, p) => s + p.pa, 0) : 0
  const good = role === 'pit' ? '낮을수록 좋음' : '높을수록 좋음'
  const from = Math.max(0, pts.findIndex(p => p.pa >= 20)) // 타석이 너무 적은 초반은 그래프에서 뺀다(값이 크게 튄다)
  const chart = lineChart({
    width: 760, series: [{ name: '실제', color: '#2563eb', values: pts.slice(from).map(p => p.woba) }, { name: '기대', color: '#f59e0b', dash: '5 4', values: xs.slice(from).map(p => p.woba) }],
    xLabels: pts.slice(from).map(p => p.label), ref: { y: mean, label: '평균' },
    bands: segs.filter(s => s.to >= from).map(s => ({ from: Math.max(s.from, from) - from, to: s.to - from, color: s.kind === 'hot' ? '#16a34a' : '#dc2626' })),
  })
  const legend = h('p', { className: 'note' }, `최근 ${win}경기 이동 평균 ${role === 'pit' ? '허용 wOBA' : 'wOBA'}(${good}). 파란 실선이 실제, 주황 점선이 타구 질로 본 기대, 초록 띠는 호조 구간, 빨간 띠는 부진 구간입니다.`)
  const blk = blocks(games, 15)
  return [
    h('div', { className: 'field' }, h('span', {}, '이동 평균'), dropdown('이동 평균', [5, 10, 15, 20].map(n => ({ value: String(n), label: `최근 ${n}경기` })), String(win), v => { win = Number(v); ctx.refresh() })),
    chart as unknown as HTMLElement, legend,
    h('h3', {}, '호조·부진 구간'),
    segs.length ? table(['구간', '종류', '경기 수', role === 'pit' ? '허용 wOBA' : 'wOBA'], segs.map(s => [`${pts[s.from].label} ~ ${pts[s.to].label}`, h('span', { className: `form-chip ${s.kind === 'hot' ? 'good' : 'bad'}` }, s.kind === 'hot' ? '호조' : '부진'), s.games, f3(s.woba)]))
      : h('p', { className: 'note' }, '평균에서 뚜렷하게 벗어난 구간이 없습니다.'),
    h('h3', {}, '15경기별 성적'),
    table(['기간', '경기', '타석', role === 'pit' ? '허용 wOBA' : 'wOBA', '기대', role === 'pit' ? '피안타율' : '타율'], blk.map(b => [`${b.from} ~ ${b.to}`, b.games, b.pa, f3(b.woba), f3(b.xwoba), f3(b.avg)])),
  ]
}

/** 성적 일관성: 경기별 wOBA의 분포와 표준편차, 운만으로 생기는 편차와의 비교 */
function consistencyPane(rows: ScoutRow[], role: Role): HTMLElement[] {
  const games = perGame(rows), c = consistency(games, 2, rows)
  if (c.n < 10) return [h('p', {}, '타석이 2번 이상인 경기가 10경기 이상 쌓이면 일관성을 볼 수 있습니다.')]
  const hi = games.filter(g => g.agg.pa >= 2 && wobaOf(g.agg) >= 0.5).length, lo = games.filter(g => g.agg.pa >= 2 && wobaOf(g.agg) <= 0.15).length
  return [
    histogram({ width: 760, bins: c.bins, mean: c.mean, sd: c.sd, fmt: v => f3(v) }) as unknown as HTMLElement,
    h('p', { className: 'note' }, `경기별 ${role === 'pit' ? '허용 wOBA' : 'wOBA'}의 분포입니다(타석 2번 이상인 경기). 파란 띠는 평균 ±표준편차입니다.`),
    h('h3', {}, '변동성'),
    table(['지표', '값'], [
      ['경기 수', c.n], ['평균', f3(c.mean)], ['표준편차', f3(c.sd)], ['최저 · 최고', `${f3(c.min)} · ${f3(c.max)}`],
      [role === 'pit' ? '허용이 많았던 경기(.500 이상)' : '폭발한 경기(.500 이상)', `${hi}경기 (${Math.round((hi / c.n) * 100)}%)`],
      [role === 'pit' ? '잘 막은 경기(.150 이하)' : '부진한 경기(.150 이하)', `${lo}경기 (${Math.round((lo / c.n) * 100)}%)`],
      ['운으로 생기는 표준편차', f3(c.expectedSd)],
      ['실제 ÷ 운으로 생기는 편차', c.ratio.toFixed(2)],
      ['판정', h('span', { className: `form-chip ${c.ratio < 0.85 ? 'best' : c.ratio <= 1.15 ? 'normal' : c.ratio <= 1.4 ? 'bad' : 'worst'}` }, c.label)],
    ]),
    h('p', { className: 'note' }, '한 경기는 타석이 적어서 평균이 같아도 경기별 성적은 크게 흔들립니다. 그 흔들림(운으로 생기는 편차)보다 실제가 크면 기복이 있는 것이고, 작으면 꾸준한 것입니다.'),
  ]
}

/** 통합 경기력 분석: 상대·상황·구장·히트맵·구종·복기 */
function perfPane(ctx: Ctx, rows: ScoutRow[], role: Role): HTMLElement[] {
  const bar = tabBar(SUBS, sub, id => { sub = id; ctx.refresh() })
  const body = sub === 'team' ? [dimTable(ctx, 'team', rows)] : sub === 'who' ? [dimTable(ctx, 'who', rows)] : sub === 'park' ? [dimTable(ctx, 'park', rows)]
    : sub === 'situation' ? situationPane(ctx, rows) : sub === 'heat' ? heatPane(ctx, rows, role) : sub === 'types' ? typesPane(rows, role) : replayPane(ctx, rows, role)
  return [bar, ...body]
}

/** 상대적 경쟁력: 리그·팀·같은 포지션 평균과 백분위 */
function rankPane(w: NonNullable<Ctx['world']>): HTMLElement[] {
  const c = competitiveness(w)
  if (!c || !c.rows.length || c.rows[0].n < 5) return [h('p', {}, '비교할 선수들의 기록이 아직 쌓이지 않았습니다.')]
  const fmt = (label: string, v: number) => (label.includes('%') ? `${(v * 100).toFixed(1)}%` : f3(v))
  const meter = (pct: number) => h('div', { style: 'position:relative;height:10px;width:96px;background:#eef0f3;border-radius:99px;display:inline-block;vertical-align:middle' },
    h('i', { style: `position:absolute;left:0;top:0;bottom:0;width:${Math.round(pct)}%;background:${pct >= 75 ? '#16a34a' : pct >= 40 ? '#3b82f6' : '#f59e0b'};border-radius:99px` }))
  return [
    h('h3', {}, `${({ SP: '선발', RP: '구원' } as Record<string, string>)[c.group] ?? POSITION_KO[c.group as keyof typeof POSITION_KO] ?? c.group} 평균과 비교`),
    table(['지표', '내 값', '리그', '팀', c.role === 'pit' ? '선발·구원' : '같은 포지션', '리그 백분위', '포지션 백분위'],
      c.rows.map(r => [r.label, fmt(r.label, r.value), fmt(r.label, r.league), r.team ? fmt(r.label, r.team) : '-', r.pos ? fmt(r.label, r.pos) : '-',
        h('span', {}, meter(r.pctLeague), ` ${Math.round(r.pctLeague)}`), h('span', {}, meter(r.pctPos), ` ${Math.round(r.pctPos)}`)])),
    h('p', { className: 'note' }, `백분위는 높을수록 좋다는 뜻입니다(삼진 비율처럼 낮을수록 좋은 지표는 뒤집어 계산). 메이저 구단에서 타석이 많은 ${c.rows[0].n}명 기준입니다.`),
  ]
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
