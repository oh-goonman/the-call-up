import { rate3 } from '../../util'
import { dist, speed, speedNum, speedUnit, temp } from '../../units'
import { usageOf } from '../../career/analytics'
import { npcOf } from '../../npc/state'
import { opinionOf } from '../../career/opinion'
import { DIM_KO, HEAT_KO, exitOf, gamesOf, gameId, callSummary, challengeText, groupBy, heatValue, heatmap, lineHead, lineOf, playText, pitchText, roleOf, seasonsOf, thin, totalOf, type Dim, type HeatMetric, type Role } from '../../career/scout-view'
import { statAt } from '../../career/perf'
import { reportLevel, recentSeasons, baselineLine, blocks, competitiveness, consistency, catcherCalls, fieldingRows, filterRows, luckRows, perGame, pitchGroups, pitchSummary, rolling, runningRow, segments, shapes, wobaOf, xwobaOf, type LuckRow } from '../../career/report'
import { histogram, lineChart } from '../charts'
import { recordTables } from '../records'
import { POSITION_KO } from '../../career/rules'
import { PITCH_INFO, PITCH_TYPES } from '../../sim/repertoire'
import { aggOf, teamLabel, type ScoutRow } from '../../career/scout'
import type { Ctx } from '../app'
import { dropdown } from '../dropdown'
import { h, table } from '../dom'
import { tabBar, tabbed } from '../shell'
import { ballDetail, ballPane, ballSummaryBlock } from './ball-panels'
import { pagedTable, sectionPages, type Section } from '../paged'
import { ballBlocks, ballTrend } from '../../career/ball-view'
import { signed } from '../format'
import { pc } from '../../util'

// 화면을 다시 그려도 고른 탭과 보기가 남는다
type Top = 'report' | 'luck' | 'perf' | 'replay' | 'trend' | 'consistency' | 'rank'
let win = 10
let top: Top = 'report', metric: HeatMetric = 'n', typeSel = 'all', season = 'recent', game = '', detail = ''
const TOPS = [['report', '종합 성적'], ['luck', '운 변동성'], ['perf', '통합 경기력 분석'], ['replay', '복기'], ['trend', '성적 추세'], ['consistency', '성적 일관성'], ['rank', '상대적 경쟁력']] as const

export function renderAnalysis(ctx: Ctx): HTMLElement {
  const w = ctx.world!, role = roleOf(w), analyst = npcOf(w, 'analyst')
  const seasons = seasonsOf(w)
  const all = w.me.scout?.rows ?? []
  const rows = season === 'all' ? all : all.filter(r => (season === 'recent' ? r.y >= w.year - 2 : String(r.y) === season))
  const bar = tabBar(TOPS, top, id => { top = id; ctx.refresh() })
  const head = [
    h('p', {}, `전력분석팀 ${analyst.name}`), h('p', { className: 'note' }, opinionOf(w, 'analyst')),
    top === 'luck' || top === 'perf' || top === 'replay' || top === 'trend' || top === 'consistency' ? h('div', { className: 'field' }, h('span', {}, '시즌'), dropdown('시즌', [{ value: 'recent', label: '최근 3시즌' }, { value: 'all', label: '전체 시즌' }, ...seasons.map(y => ({ value: String(y), label: `${y}년` }))], season,
      v => { season = v; ctx.refresh() })) : null,
  ]
  const none = h('p', {}, '아직 쌓인 자료가 없습니다. 경기에 나서면 타석과 투구가 기록됩니다.')
  const hasScout = all.length > 0 || Object.keys(w.me.scout?.old ?? {}).length > 0
  const body: (HTMLElement | null)[] = top === 'report' ? reportPane(w, all, role, seasons, hasScout) // 시즌 고르기가 없는 탭이라 모든 시즌을 보인다
    : top === 'rank' ? rankPane(w)
    : !hasScout ? [none]
    : top === 'luck' ? luckPane(w, rows, role)
    : top === 'trend' ? trendPane(ctx, rows, role)
    : top === 'consistency' ? consistencyPane(rows, role)
    : top === 'replay' ? replayPane(ctx, rows, role)
    : perfPane(ctx, rows, role)
  return tabbed('analysis', bar, h('div', { style: 'max-width:960px' }, ...head, ...body))
}

/** 종합 성적: 기록 화면과 같은 기본 기록·세이버매트릭스·WAR, 그리고 분석 기록의 요약 */
function reportPane(w: NonNullable<Ctx['world']>, rows: ScoutRow[], role: Role, seasons: number[], hasScout: boolean): (HTMLElement | null)[] {
  const { head: names, tips, season: seasonRows, career, advanced } = recordTables(w)
  const abbr = (n: string, t: Record<string, string>) => h('abbr', { 'data-tip': t[n], tabIndex: 0 }, n)
  return sectionPages('report', [
    ['record', '시즌 기록', () => [
      seasonRows.length ? pagedTable('report:season', ['연도', '소속', '레벨', ...names.map(n => abbr(n, tips))], seasonRows) : h('p', {}, '아직 출전 기록이 없습니다.'),
      career.length ? h('h3', {}, '통산(레벨별)') : null, career.length ? table(['레벨', ...names.map(n => abbr(n, tips))], career) : null]],
    ...(advanced.rows.length ? [['adv', '세이버매트릭스 · WAR', () => [pagedTable('report:adv', ['연도', '소속', '레벨', ...advanced.head.map(n => abbr(n, advanced.tips))], advanced.rows)]] as Section] : []),
    ...(hasScout ? [['summary', '분석 요약', () => summary(rows, role, seasons)] as Section] : []),
  ])
}

const signedRate = (x: number) => (Math.abs(x) < 0.0005 ? '.000' : `${x >= 0 ? '+' : ''}${rate3(x)}`)

/** 운 변동성: 기대 성적과 실제 성적의 차이. 타자는 실제가 낮으면 불운, 투수는 실제가 높으면 불운 */
function luckPane(w: NonNullable<Ctx['world']>, rows: ScoutRow[], role: Role): HTMLElement[] {
  const unlucky = (x: LuckRow): string => {
    const tol = x.unit === 'count' ? 1.5 : x.label.startsWith('장타') ? 0.04 : 0.02
    const d = (role === 'bat' ? -1 : 1) * x.diff
    return d > tol ? '불운' : d < -tol ? '행운' : '비슷함'
  }
  const toRows = (rs: ScoutRow[]) => luckRows(aggOf(rs), role).map(x => [x.label, x.unit === 'count' ? x.actual.toFixed(0) : rate3(x.actual), x.unit === 'count' ? x.expected.toFixed(1) : rate3(x.expected),
    x.unit === 'count' ? `${x.diff >= 0 ? '+' : ''}${x.diff.toFixed(1)}` : signedRate(x.diff), h('span', { className: `form-chip ${unlucky(x) === '불운' ? 'bad' : unlucky(x) === '행운' ? 'good' : 'normal'}` }, unlucky(x))])
  const agg = aggOf(rows), risp = rows.filter(r => r.risp)
  const head = ['지표', '실제', '기대', '차이', '판정']
  const main = (): HTMLElement[] => [
    table(head, toRows(rows)),
    h('p', { className: 'note' }, `인플레이 타구 ${agg.bip}개 기준입니다. 표본이 작으면(40개 미만) 차이가 클 수 있으니 참고만 하세요. 기대 성적은 맞은 타구(속도·각도·방향)와 상대 수비로 계산합니다. 기대 홈런은 같은 타구가 메이저 30개 구장에서 평균 날씨(${temp(21)}, 무풍)로 담장을 넘을 비율이라, 구장과 날씨의 덕·탓도 차이에 잡힙니다.`),
    ...teamNote(w, agg, role),
  ]
  let support: HTMLElement[] | null = null
  if (role === 'pit') {
    const s = statAt(w, w.me.playerId, reportLevel(w))?.pitch
    if (s && s.bf >= 30) {
      const def = (s.dfs ?? 0) / s.bf, rowsS: (string | number)[][] = [
        ['수비 지원', `수비력 평균 ${(50 + def).toFixed(0)}`, '50', def <= -2 ? '불운' : def >= 2 ? '행운' : '비슷함'],
        ...((s.lr ?? 0) >= 8 ? [['불펜 지원', `남긴 주자 ${s.lr}명 중 ${s.lrs ?? 0}명 득점 (${Math.round(((s.lrs ?? 0) / s.lr!) * 100)}%)`, '약 33%', (s.lrs ?? 0) / s.lr! >= 0.45 ? '불운' : (s.lrs ?? 0) / s.lr! <= 0.22 ? '행운' : '비슷함']] : []),
        ...(s.outs >= 30 ? [['득점 지원', `9이닝당 ${(((s.rs ?? 0) / s.outs) * 27).toFixed(1)}점`, '약 4.4점', ((s.rs ?? 0) / s.outs) * 27 <= 3.2 ? '불운' : ((s.rs ?? 0) / s.outs) * 27 >= 5.6 ? '행운' : '비슷함']] : []),
      ]
      support = [table(['구분', '내 경우', '평균', '판정'], rowsS), h('p', { className: 'note' }, '팀에 달린 일이라 내 능력과는 별개입니다.')]
    }
  }
  return [h('h3', {}, role === 'bat' ? '기대 성적 대 실제 성적' : '기대 허용 성적 대 실제 허용 성적'), ...sectionPages('luck', [
    ['all', '전체', main],
    ...(risp.length >= 10 ? [['risp', `득점권(${role === 'pit' ? `상대 타자 ${risp.length}명` : `${risp.length}타석`})`, () => [table(head, toRows(risp))]] as Section] : []),
    ...(support ? [['team', '팀 지원(성적표에 영향)', () => support!] as Section] : []),
  ])]
}

/** 분석팀 소견: 자료는 같고, 구단의 분석 활용도에 따라 얼마나 깊이 해석해 주는지가 다르다 */
function teamNote(w: NonNullable<Ctx['world']>, agg: ReturnType<typeof aggOf>, role: Role): HTMLElement[] {
  const usage = usageOf(w, w.me.teamId), pa = agg.pa
  if (!pa || agg.bip < 15) return []
  const gap = (xwobaOf(agg) - wobaOf(agg)) * (role === 'pit' ? -1 : 1)   // 양수 = 운이 나빴다
  const verdict = gap > 0.02 ? '타구 질에 비해 결과가 나빴습니다. 기대 성적은 더 좋습니다' : gap < -0.02 ? '결과가 타구 질보다 좋았습니다. 운이 따른 면이 큽니다' : '결과가 타구 질과 비슷합니다'
  const lines = [verdict + '.']
  if (usage !== 'thin') lines.push(`${role === 'pit' ? '허용 wOBA' : 'wOBA'} 기준 차이 ${signedRate(-gap * (role === 'pit' ? -1 : 1))}, 인플레이 타구 ${agg.bip}개를 근거로 했습니다. ${Math.abs(gap) > 0.02 ? '이 차이는 시간이 지나면 줄어드는 경향이 있습니다.' : ''}`)
  if (usage === 'deep') lines.push(`구단은 이 자료를 ${gap > 0.02 ? '출전·승강 판단에서 불운을 감안하는 쪽으로' : gap < -0.02 ? '출전·승강 판단에서 호성적을 일부만 인정하는 쪽으로' : '그대로'} 반영합니다.`)
  return [h('h3', {}, '분석팀 소견'), ...lines.map(t => h('p', { className: 'note' }, t))]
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
  const legend = h('p', { className: 'note' }, `최근 ${win}경기 이동 평균 ${role === 'pit' ? '허용 wOBA' : 'wOBA'}(${good}). 파란 실선이 실제, 주황 점선이 맞은 타구로 본 기대, 초록 띠는 호조 구간, 빨간 띠는 부진 구간입니다.`)
  const blk = blocks(games, 15), ballBlock = ballTrendBlock(rows, role)
  return sectionPages('trend', [
    ['roll', '이동 평균', () => [
      h('div', { className: 'field' }, h('span', {}, '이동 평균'), dropdown('이동 평균', [5, 10, 15, 20].map(n => ({ value: String(n), label: `최근 ${n}경기` })), String(win), v => { win = Number(v); ctx.refresh() })),
      chart as unknown as HTMLElement, legend]],
    ['segs', '호조·부진 구간', () => [segs.length ? pagedTable('trend:segs', ['구간', '종류', '경기 수', role === 'pit' ? '허용 wOBA' : 'wOBA'], segs.map(s => [`${pts[s.from].label} ~ ${pts[s.to].label}`, h('span', { className: `form-chip ${s.kind === 'hot' ? 'good' : 'bad'}` }, s.kind === 'hot' ? '호조' : '부진'), s.games, rate3(s.woba)]))
      : h('p', { className: 'note' }, '평균에서 뚜렷하게 벗어난 구간이 없습니다.')]],
    ['blocks', '15경기별 성적', () => [pagedTable('trend:blocks', ['기간', '경기', role === 'pit' ? '상대 타자' : '타석', role === 'pit' ? '허용 wOBA' : 'wOBA', role === 'pit' ? '기대 허용 wOBA' : '기대 wOBA', role === 'pit' ? '피안타율' : '타율'], blk.map(b => [`${b.from} ~ ${b.to}`, b.games, b.pa, rate3(b.woba), rate3(b.xwoba), rate3(b.avg)]))]],
    ...(ballBlock.length ? [['ball', role === 'pit' ? '허용 타구 추세' : '타구 추세', () => ballBlock] as Section] : []),
  ])
}

/** 타구 추세: 이동 평균 타구 속도·비거리 그래프와 시즌별·15경기별 표(물리 엔진 기록만) */
function ballTrendBlock(rows: ScoutRow[], role: Role): HTMLElement[] {
  const t = ballTrend(rows, win)
  if (t.labels.length < 5) return []
  const who = role === 'pit' ? '허용한 ' : ''
  const from = Math.min(3, t.labels.length - 1), sl = <T,>(a: T[]) => a.slice(from)
  const b = ballBlocks(rows, 15), tab = (x: ReturnType<typeof ballBlocks>['blocks']) => x.map(v => [v.label, v.games, v.n, speed(v.ev), pc(v.hard), v.dist === null ? '-' : dist(v.dist), v.hr])
  const head = ['기간', '경기', '타구', `${who}평균 타구 속도`, '강타', '평균 비거리', '홈런']
  return [
    h('h3', {}, `${who}타구 속도·비거리 추세`),
    lineChart({ width: 760, series: [{ name: '타구 속도', color: '#2563eb', values: sl(t.ev) }], xLabels: sl(t.labels), yFmt: v => speed(v, 0) }) as unknown as HTMLElement,
    lineChart({ width: 760, series: [{ name: '비거리', color: '#16a34a', values: sl(t.dist) }], xLabels: sl(t.labels), yFmt: v => dist(v) }) as unknown as HTMLElement,
    h('p', { className: 'note' }, `최근 ${win}경기 이동 평균입니다(위 이동 평균 설정을 따름). 평균 비거리는 공중에 뜬 타구만 셉니다. 물리 엔진으로 기록된 타구만 반영됩니다.`),
    h('h3', {}, '시즌별 타구'), table(head, tab(b.seasons)),
    h('h3', {}, '15경기별 타구'), pagedTable('trend:ballblocks', head, tab(b.blocks)),
  ]
}

/** 성적 일관성: 경기별 wOBA의 분포와 표준편차, 운만으로 생기는 편차와의 비교 */
function consistencyPane(rows: ScoutRow[], role: Role): HTMLElement[] {
  const games = perGame(rows), c = consistency(games, 2, rows)
  if (c.n < 10) return [h('p', {}, `${role === 'pit' ? '상대 타자가 2명' : '타석이 2번'} 이상인 경기가 10경기 이상 쌓이면 일관성을 볼 수 있습니다.`)]
  const hi = games.filter(g => g.agg.pa >= 2 && wobaOf(g.agg) >= 0.5).length, lo = games.filter(g => g.agg.pa >= 2 && wobaOf(g.agg) <= 0.15).length
  return sectionPages('consistency', [
    ['dist', '분포', () => [histogram({ width: 760, bins: c.bins, mean: c.mean, sd: c.sd, fmt: v => rate3(v) }) as unknown as HTMLElement,
      h('p', { className: 'note' }, `경기별 ${role === 'pit' ? '허용 wOBA' : 'wOBA'}의 분포입니다(${role === 'pit' ? '상대 타자 2명' : '타석 2번'} 이상인 경기). 파란 띠는 평균 ±표준편차입니다.`)]],
    ['vol', '변동성', () => [table(['지표', '값'], [
      ['경기 수', c.n], ['평균', rate3(c.mean)], ['표준편차', rate3(c.sd)], ['최저 · 최고', `${rate3(c.min)} · ${rate3(c.max)}`],
      [role === 'pit' ? '허용이 많았던 경기(.500 이상)' : '폭발한 경기(.500 이상)', `${hi}경기 (${Math.round((hi / c.n) * 100)}%)`],
      [role === 'pit' ? '잘 막은 경기(.150 이하)' : '부진한 경기(.150 이하)', `${lo}경기 (${Math.round((lo / c.n) * 100)}%)`],
      ['운으로 생기는 표준편차', rate3(c.expectedSd)],
      ['실제 ÷ 운으로 생기는 편차', c.ratio.toFixed(2)],
      ['판정', h('span', { className: `form-chip ${c.ratio < 0.85 ? 'best' : c.ratio <= 1.15 ? 'normal' : c.ratio <= 1.4 ? 'bad' : 'worst'}` }, c.label)],
    ]),
    h('p', { className: 'note' }, `한 경기는 ${role === 'pit' ? '상대 타자 수' : '타석 수'}가 적어서 평균이 같아도 경기별 성적은 크게 흔들립니다. 그 흔들림(운으로 생기는 편차)보다 실제가 크면 기복이 있는 것이고, 작으면 꾸준한 것입니다.`)]],
  ])
}

// ---------- 통합 경기력 분석: 영역·필터·그룹을 골라 조회 ----------
type Area = 'bat' | 'pit' | 'field' | 'run' | 'ball'
type Group = Dim | 'type' | 'speed' | 'cell'
const AREA_KO: Record<Area, string> = { bat: '타격', pit: '투구', field: '수비', run: '주루', ball: '타구' }
/** [키, 이름, 대분류]. 대분류는 필터·그룹화 기준의 큰 갈래 */
const GROUPS: [Group, string, string][] = [
  ['year', '시즌', '기간'], ['home', '홈·원정', '장소'], ['park', '구장', '장소'], ['team', '상대 구단', '상대'], ['who', '상대 선수', '상대'], ['hand', '상대 손잡이', '상대'], ['arm', '상대 투구폼', '상대'],
  ['bases', '주자 배치', '경기 상황'], ['risp', '득점권', '경기 상황'], ['count', '볼카운트', '경기 상황'], ['outs', '아웃카운트', '경기 상황'], ['inn', '이닝', '경기 상황'], ['diff', '점수 차', '경기 상황'],
  ['type', '구종', '투구 특성'], ['speed', '구속', '투구 특성'], ['cell', '투구 위치', '투구 특성'], ['slot', '타순', '타격 기용'], ['entry', '출전 방식', '타격 기용'],
  ['pos', '수비 위치', '수비 기용'], ['role', '보직', '투구 기용'], ['lv', '레벨', '기타'], ['form', '자신감', '기타'], ['dir', '타구 방향', '기타'], ['zone', '타구 구역', '기타'],
]
const PITCH_GROUPS = new Set<Group>(['type', 'speed', 'cell'])
let conditionsOpen = false
let area: Area | null = null, group: Group = 'bases', filters: { dim: Dim; key: string }[] = [], lastN = 0, fDim: Dim = 'team', fKey = '', cmp = { league: false, team: false, pos: false }, rFrom = '', rTo = ''

function perfPane(ctx: Ctx, rows: ScoutRow[], role: Role): HTMLElement[] {
  const w = ctx.world!, mine: Area = role === 'bat' ? 'bat' : 'pit', cur: Area = area && (area === 'field' || area === 'ball' || area === mine || area === 'run' && role === 'bat') ? area : mine
  const areas: Area[] = role === 'bat' ? ['bat', 'field', 'run', 'ball'] : ['pit', 'field', 'ball']
  // 무엇을(영역) 어떻게 나눠(그룹화) 볼지가 먼저고, 필터·기간·비교는 접어 둔다
  const head = [
    h('div', { className: 'field' }, h('span', {}, '영역'), h('div', { className: 'tabs' }, ...areas.map(a => h('button', { type: 'button', 'aria-pressed': String(cur === a), onclick: () => { area = a; ctx.refresh() } }, AREA_KO[a])))),
  ]
  if (cur === 'field' || cur === 'run') return [h('div', { className: 'an-card' }, ...head), h('div', { className: 'an-result' }, ...(cur === 'field' ? fieldPane(w) : runPane(w)))]
  // 필터: 구분과 값을 골라 더한다. 같은 구분을 여러 번 고르면 그중 하나
  const dims = GROUPS.filter(g => !PITCH_GROUPS.has(g[0])).map(g => g[0] as Dim)
  const values = groupBy(w, fDim, rows).map(x => ({ value: x.key, label: x.label }))
  if (!values.some(v => v.value === fKey)) fKey = values[0]?.value ?? ''
  const byDim: Partial<Record<Dim, string[]>> = {}
  for (const f of filters) (byDim[f.dim] ??= []).push(f.key)
  const range = rFrom || rTo ? { from: rFrom ? (rows.at(-1)?.y ?? w.year) * 1000 + Number(rFrom) - 1 : undefined, to: rTo ? (rows.at(-1)?.y ?? w.year) * 1000 + Number(rTo) - 1 : undefined } : {}
  const rowsF = filterRows(rows, { dims: byDim, lastGames: lastN || undefined, ...range })
  const labelOf = (f: { dim: Dim; key: string }) => `${DIM_KO[f.dim]}: ${groupBy(w, f.dim, rows).find(x => x.key === f.key)?.label ?? f.key}`
  const numIn = (label: string, value: string, on: (v: string) => void) => h('input', { type: 'number', min: 1, 'aria-label': label, value, placeholder: label, style: 'width:6rem', onchange: (e: Event) => { on((e.target as HTMLInputElement).value); ctx.refresh() } })
  const grouping = cur === 'ball' ? null : h('div', { className: 'field' }, h('span', {}, '그룹화'), dropdown('그룹화', GROUPS.map(g => ({ value: g[0], label: `${g[2]} · ${g[1]}` })), group, v => { group = v as Group; ctx.refresh() }))
  const active = [...filters.map(labelOf), lastN ? `최근 ${lastN}경기` : '', rFrom || rTo ? `${rFrom || '처음'}~${rTo || '끝'}일째` : '',
    ...(cur === 'ball' ? [] : (['league', 'team', 'pos'] as const).filter(k => cmp[k]).map(k => `비교: ${k === 'league' ? '리그' : k === 'team' ? '팀' : role === 'pit' ? '선발·구원' : '같은 포지션'} 평균`))].filter(Boolean)
  const panel = [
    h('div', { className: 'field' }, h('span', {}, '필터'), h('div', {}, ...filters.map((f, i) => h('span', { className: 'form-chip normal', style: 'margin-right:6px' }, labelOf(f), h('button', { type: 'button', 'aria-label': '필터 지우기', style: 'border:0;background:none;cursor:pointer', onclick: () => { filters.splice(i, 1); ctx.refresh() } }, ' ×'))),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:4px' },
        dropdown('필터 구분', dims.map(d => ({ value: d, label: DIM_KO[d] })), fDim, v => { fDim = v as Dim; fKey = ''; ctx.refresh() }),
        dropdown('필터 값', values, fKey, v => { fKey = v }),
        h('button', { type: 'button', onclick: () => { if (fKey && !filters.some(f => f.dim === fDim && f.key === fKey)) filters.push({ dim: fDim, key: fKey }); ctx.refresh() } }, '필터 추가')))),
    h('div', { className: 'field' }, h('span', {}, '기간'), h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
      dropdown('최근 경기', [0, 5, 10, 20, 30].map(n => ({ value: String(n), label: n ? `최근 ${n}경기` : '전체 경기' })), String(lastN), v => { lastN = Number(v); ctx.refresh() }),
      numIn('시작일째', rFrom, v => { rFrom = v }), '~', numIn('끝일째', rTo, v => { rTo = v }))),
    cur === 'ball' ? null : h('div', { className: 'field' }, h('span', {}, '비교 대상'), h('div', { className: 'tabs' },
      ...([['league', '리그 평균'], ['team', '팀 평균'], ['pos', role === 'pit' ? '선발·구원 평균' : '같은 포지션 평균']] as const).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(cmp[k]), onclick: () => { cmp[k] = !cmp[k]; ctx.refresh() } }, t)))),
  ]
  const out: HTMLElement[] = [h('p', { className: 'note' }, `조건에 맞는 ${role === 'pit' ? '상대 타자' : '타석'} ${rowsF.length}${role === 'pit' ? '명' : '개'}${rowsF.length !== rows.length ? ` (전체 ${rows.length}${role === 'pit' ? '명' : '개'} 중)` : ''}.`)]
  // 조회 조건은 한 카드에, 결과는 그 아래 한 영역에 모은다
  const more = h('details', { open: conditionsOpen, ontoggle: (e: Event) => { conditionsOpen = (e.currentTarget as HTMLDetailsElement).open } },
    h('summary', {}, active.length ? `조건 더 보기 · ${active.join(' · ')}` : '조건 더 보기(필터·기간·비교)'), ...panel)
  const card = h('div', { className: 'an-card' }, ...head, grouping, more)
  if (!rowsF.length) return [card, h('div', { className: 'an-result' }, ...out, h('p', {}, '조건에 맞는 기록이 없습니다.'))]
  if (cur === 'ball') {
    const me = ctx.world!.players[ctx.world!.me.playerId]
    const side = (r: ScoutRow): 'L' | 'R' => role === 'bat' ? (me.bats === 'S' ? (r.hand === 'L' ? 'R' : 'L') : me.bats) : (r.hand === 'S' ? (me.throws === 'L' ? 'R' : 'L') : r.hand)
    out.push(...ballSummaryBlock(rowsF, role), ...ballPane({ rows: rowsF, role, sideOf: side, team: w.me.teamId, level: w.me.level, refresh: () => ctx.refresh() }))
    return [card, h('div', { className: 'an-result' }, ...out)]
  }
  out.push(...summaryTables(rowsF, cur === 'bat' ? 'bat' : 'pit'))
  if (group === 'cell') out.push(...heatPane(ctx, rowsF, role))
  else if (group === 'type' || group === 'speed') out.push(...pitchGroupPane(ctx, rowsF, role, group))
  else out.push(dimTable(ctx, group, rowsF, cmp))
  return [card, h('div', { className: 'an-result' }, ...out)]
}

/** 선택한 영역의 투구·타구 요약: 스윙·컨택·헛스윙·스트라이크율, 구속, 타구 유형·방향 */
function summaryTables(rows: ScoutRow[], a: 'bat' | 'pit'): HTMLElement[] {
  const s = pitchSummary(rows), sh = shapes(rows)
  const kinds = ['GB', 'LD', 'FB', 'PU'].map(k => sh.type[k]), dirs = ['pull', 'center', 'oppo'].map(k => sh.dir[k])
  const calls = callSummary(rows, a), text = [calls.ch ? `내가 건 챌린지 ${calls.ch}회 중 성공 ${calls.ok}회(${Math.round((calls.ok / calls.ch) * 100)}%)` : '', calls.zs ? `존 밖인데 스트라이크가 된 공 ${calls.zs}개(존에서 평균 ${calls.cm.toFixed(1)}cm)` : ''].filter(Boolean).join(' · ')
  const note = text ? [h('p', { className: 'note' }, text + '.')] : []
  return a === 'bat' ? [
    h('h3', {}, '타격 지표'),
    table(['투구', '스윙률', '컨택률', '헛스윙률', '하드힛률', '땅볼', '라인드라이브', '뜬공', '팝업', '당김', '가운데', '밀어침'],
      [[s.pitches, pc(s.swing), pc(s.contact), pc(s.whiff), pc(sh.hard), ...kinds.map(pc), ...dirs.map(pc)]]),
    ...note,
  ] : [
    h('h3', {}, '투구 지표'),
    table(['투구', `평균 구속(${speedUnit()})`, '스트라이크율', '헛스윙 유도율', '강타 허용', '땅볼', '라인드라이브', '뜬공', '팝업'],
      [[s.pitches, speedNum(s.mph).toFixed(1), pc(s.strike), pc(s.whiff), pc(sh.hard), ...kinds.map(pc)]]),
    ...note,
  ]
}

/** 구종·구속 구간별 투구 표. 구종은 하나만 골라서 볼 수도 있다 */
function pitchGroupPane(ctx: Ctx, rows: ScoutRow[], role: Role, by: 'type' | 'speed'): HTMLElement[] {
  const used = new Set(rows.flatMap(r => r.p.map(p => p[0])))
  const pick = typeSel === 'all' ? undefined : [Number(typeSel)]
  const g = pitchGroups(rows, by, t => PITCH_INFO[PITCH_TYPES[t]].nameKo, pick)
  return [
    h('div', { className: 'field' }, h('span', {}, '구종'), dropdown('구종', [{ value: 'all', label: '전체' }, ...[...used].sort((a, b) => a - b).map(t => ({ value: String(t), label: PITCH_INFO[PITCH_TYPES[t]].nameKo }))], typeSel, v => { typeSel = v; ctx.refresh() })),
    h('h3', {}, by === 'type' ? (role === 'pit' ? '구종 완성도(내가 던진 구종)' : '구종 대응력(내가 상대한 구종)') : '구속 구간별'),
    pagedTable(`pitch:${by}`, [by === 'type' ? '구종' : `구속(${speedUnit()})`, '투구', '비중', '구종가치', '100구당', '평균 구속', '스윙률', '컨택률', '헛스윙률', '스트라이크율', role === 'pit' ? '피안타율(인플레이)' : '안타율(인플레이)'],
      g.map(x => { const rv = role === 'pit' ? x.rv : -x.rv; return [by === 'speed' ? x.label.replace(/\d+/g, n => String(Math.round(speedNum(+n)))) : x.label, x.n, pc(x.share), signed(rv, 1), x.n ? signed(rv / x.n * 100, 2) : '-', speed(x.mph), pc(x.swing), pc(x.contact), pc(x.whiff), pc(x.strike), x.bip ? `${rate3(x.hit)} (${x.bip})` : '-'] })),
    h('p', { className: 'note' }, `구종가치는 그 ${role === 'pit' ? '구종으로 막아 낸' : '구종을 상대로 만든'} 점수입니다(공마다 볼카운트와 타석 결과의 득점 가치 합, +가 좋음, 메이저 평균 기준). 스윙률·스트라이크율은 투구 대비, 컨택률·헛스윙률은 스윙 대비입니다. 인플레이 안타율은 그 구종으로 타석이 끝난 타구 기준(홈런 포함)입니다.`),
  ]
}

/** 수비·주루는 시즌 기록으로만 조회된다 */
function fieldPane(w: NonNullable<Ctx['world']>): HTMLElement[] {
  const rows = fieldingRows(w), calls = catcherCalls(w)
  return [
    h('h3', {}, '수비(올 시즌, 포지션별)'),
    rows.length ? table(['포지션', '기회', '아웃', '처리율', '실책', '기대 아웃', '기대 대비', '풋아웃', '보살'], rows) : h('p', {}, '아직 수비 기록이 없습니다.'),
    ...(calls ? [h('p', {}, calls)] : []),
    h('p', { className: 'note' }, '수비와 주루는 시즌 기록으로만 조회됩니다(상대·상황별 구분은 없습니다). 기대 아웃은 평균 수비력의 야수가 같은 타구를 처리했을 때의 기대치입니다.'),
  ]
}
function runPane(w: NonNullable<Ctx['world']>): HTMLElement[] {
  const r = runningRow(w)
  return [
    h('h3', {}, '주루(올 시즌)'),
    r ? table(['도루', '도루 실패', '도루 성공률', '추가 진루 기회', '추가 진루', '추가 진루율', '진루사'], [r]) : h('p', {}, '아직 주루 기록이 없습니다.'),
    h('p', { className: 'note' }, '수비와 주루는 시즌 기록으로만 조회됩니다(상대·상황별 구분은 없습니다).'),
  ]
}

/** 상대적 경쟁력: 리그·팀·같은 포지션 평균과 백분위 */
function rankPane(w: NonNullable<Ctx['world']>): HTMLElement[] {
  const c = competitiveness(w), level = reportLevel(w)
  const { rows, pitcher, long, spread } = recentSeasons(w)
  const fmtStat = (x: number) => pitcher ? x.toFixed(2) : rate3(x)
  const title = h('p', { className: 'note' }, (w.phase === 'offseason' ? '지난 시즌' : '올 시즌') + '(' + level + ') 기준')
  const flow = [
    h('h3', {}, '최근 시즌 흐름'),
    ...(rows.length ? [
      table(['시즌', '레벨', pitcher ? '아웃' : '타석', pitcher ? '평균자책점' : 'wOBA', '레벨 평균', '점수'],
        rows.map(r => [r.year, r.level, r.n, fmtStat(r.value), fmtStat(r.mean), r.score?.toFixed(2) ?? '-'])),
      h('p', { className: 'note' }, '다년 수준 ' + long.toFixed(2) + '점 · 꾸준함 ' + (spread === undefined ? '표본 부족' : '시즌별 표준편차 ' + spread.toFixed(2) + '점 (작을수록 꾸준합니다)')),
    ] : [h('p', {}, '아직 출전 기록이 없습니다.')]),
  ]
  if (!c || !c.rows.length || c.rows[0].n < 5) return [title, h('p', {}, '비교할 선수들의 기록이 아직 쌓이지 않았습니다.'), ...flow]
  const fmt = (label: string, v: number) => (label.includes('%') ? `${(v * 100).toFixed(1)}%` : rate3(v))
  const meter = (pct: number) => h('div', { style: 'position:relative;height:10px;width:96px;background:#eef0f3;border-radius:99px;display:inline-block;vertical-align:middle' },
    h('i', { style: `position:absolute;left:0;top:0;bottom:0;width:${Math.round(pct)}%;background:${pct >= 75 ? '#16a34a' : pct >= 40 ? '#3b82f6' : '#f59e0b'};border-radius:99px` }))
  return [
    title, h('h3', {}, `${({ SP: '선발', RP: '구원' } as Record<string, string>)[c.group] ?? POSITION_KO[c.group as keyof typeof POSITION_KO] ?? c.group} 평균과 비교`),
    table(['지표', '내 값', '리그', '팀', c.role === 'pit' ? '선발·구원' : '같은 포지션', '리그 백분위', '포지션 백분위'],
      c.rows.map(r => [r.label, fmt(r.label, r.value), fmt(r.label, r.league), r.team ? fmt(r.label, r.team) : '-', r.pos ? fmt(r.label, r.pos) : '-',
        h('span', {}, meter(r.pctLeague), ` ${Math.round(r.pctLeague)}`), h('span', {}, meter(r.pctPos), ` ${Math.round(r.pctPos)}`)])),
    h('p', { className: 'note' }, `백분위는 높을수록 좋다는 뜻입니다(낮을수록 좋은 지표는 뒤집어 계산). 이 레벨에서 ${c.role === 'pit' ? '상대 타자 수' : '타석 수'} 기준을 채운 ${c.rows[0].n}명과 비교합니다.`),
    ...flow,
  ]
}

function summary(rows: ScoutRow[], role: 'bat' | 'pit', seasons: number[]): HTMLElement[] {
  const label = role === 'bat' ? '내 타석' : '내가 상대한 타석'
  return [
    h('h3', {}, `${label} 요약`), table(['구분', ...lineHead(role)], [['합계', ...lineOf(totalOf(rows))],
      ...seasons.map(y => [`${y}년`, ...lineOf(totalOf(rows.filter(r => r.y === y)))])]),
    h('p', { className: 'note' }, '기대 지표는 맞은(친) 타구(속도·각도·방향)와 상대 수비로 계산한 기대 결과입니다. 기대 홈런은 같은 타구가 메이저 30개 구장에서 평균 날씨로 담장을 넘을 비율입니다(예전 기록은 타구의 종류와 질로 계산). 실제와의 차이가 크면 결과가 운에 좌우됐다는 뜻입니다.'),
    ...ballSummaryBlock(rows, role),
  ]
}

function dimTable(ctx: Ctx, dim: Group, rows: ScoutRow[], cmpOpt?: { league: boolean; team: boolean; pos: boolean }): HTMLElement {
  const w = ctx.world!, g = groupBy(w, dim as Dim, rows), role = roleOf(w)   // 쪽으로 나누므로 모든 구분을 보여 준다
  if (!g.length) return h('p', {}, '자료가 없습니다.')
  const total = aggOf(rows)
  const base = (k: 'league' | 'team' | 'pos', name: string) => (cmpOpt?.[k] ? [[`${name}(시즌 기록)`, ...(baselineLine(w, k) ?? ['-'])]] : [])
  // 구분별 행은 쪽으로 나누고, 본인 전체와 비교 대상은 아래에 늘 보이게 둔다
  return h('div', {}, pagedTable(`dim:${dim}`, [DIM_KO[dim as Dim], ...lineHead(role)], g.map(x => [x.label + (thin(x.agg) ? ' *' : ''), ...lineOf(x.agg)])),
    table(['합계·비교', ...lineHead(role)], [['본인 전체', ...lineOf(total)], ...base('league', '리그 평균'), ...base('team', '팀 평균'), ...base('pos', role === 'pit' ? '선발·구원 평균' : '같은 포지션 평균')]),
    h('p', { className: 'note' }, `* 표본이 작은 구분(${role === 'pit' ? '상대 타자 15명' : '15타석'} 미만)입니다. 비교 대상의 값은 시즌 기록 합계라 필터와 무관하며, 기대 지표 칸은 비어 있습니다.`))
}


function heatPane(ctx: Ctx, rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  const used = new Set(rows.flatMap(r => r.p.map(p => p[0])))
  const hm = heatmap(rows, typeSel === 'all' ? undefined : Number(typeSel)), zone = new Set([6, 7, 8, 11, 12, 13, 16, 17, 18])
  const vals = hm.cells.map(c => heatValue(c, metric, hm.total)), max = Math.max(0.0001, ...vals.map(v => v ?? 0))
  const fmt = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`)
  // 칸은 같은 크기로 고정한다(표가 화면 폭으로 늘어나지 않게). 스트라이크존은 굵은 테두리
  const grid = h('table', { className: 'heat' }, h('tbody', {}, ...[0, 1, 2, 3, 4].map(r => h('tr', {}, ...[0, 1, 2, 3, 4].map(c => {
    const i = r * 5 + c, v = vals[i]
    return h('td', { className: zone.has(i) ? 'in' : '', style: `background:rgba(59,130,246,${v === null ? 0 : (0.12 + 0.7 * v / max).toFixed(2)})`, title: `${i + 1}번 · 투구 ${hm.cells[i].n}` },
      h('small', {}, String(i + 1)), h('div', { className: v === null ? 'none' : '' }, fmt(v)))
  })))))
  const side = h('div', { className: 'heat-side' },
    h('div', { className: 'field' }, h('span', {}, '지표'), dropdown('지표', (Object.keys(HEAT_KO) as HeatMetric[]).map(m => ({ value: m, label: HEAT_KO[m] })), metric, v => { metric = v as HeatMetric; ctx.refresh() })),
    h('div', { className: 'field' }, h('span', {}, '구종'), dropdown('구종', [{ value: 'all', label: '전체' }, ...[...used].sort((a, b) => a - b).map(t => ({ value: String(t), label: PITCH_INFO[PITCH_TYPES[t]].nameKo }))], typeSel, v => { typeSel = v; ctx.refresh() })),
    h('p', { className: 'note' }, `포수 시점입니다. 번호는 위에서 아래·왼쪽에서 오른쪽이고, 굵은 테두리가 스트라이크존입니다. 값은 ${role === 'bat' ? '내가 상대한' : '내가 던진'} 투구이고, 색이 진할수록 큽니다.`),
    h('p', { className: 'note' }, `격자 밖 ${hm.off.n}구 · 전체 ${hm.total}구. 헛스윙률·안타율은 5회 이상 표본이 있는 칸만 보입니다.`))
  return [h('div', { className: 'heat-wrap' }, grid, side)]
}

function replayPane(ctx: Ctx, rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  const games = gamesOf(rows, role)
  if (!games.length) return [h('p', {}, '자료가 없습니다.')]
  if (!games.some(g => g.id === game)) game = games[0].id
  const list = rows.filter(r => gameId(r) === game)
  const me = ctx.world!.players[ctx.world!.me.playerId]
  // 타자가 선 쪽(홈런 방향에 쓴다): 내가 타자면 내 쪽(양타는 투수 반대), 내가 투수면 상대 타자의 쪽
  const air = list.filter(r => r.bl && r.wx && r.bl[3] > 0)   // 타구 상세는 날씨 기록이 있고 공중에 뜬 타구
  if (!air.some(r => String(list.indexOf(r)) === detail)) detail = air.length ? String(list.indexOf(air[0])) : ''
  const sideOf = (r: ScoutRow): 'L' | 'R' => role === 'bat' ? (me.bats === 'S' ? (r.hand === 'L' ? 'R' : 'L') : me.bats) : (r.hand === 'S' ? (me.throws === 'L' ? 'R' : 'L') : r.hand)
  return [
    h('div', { className: 'an-card' }, h('div', { className: 'field' }, h('span', {}, '경기'), dropdown('경기', games.slice(0, 60).map(g => ({ value: g.id, label: g.label })), game, v => { game = v; detail = ''; ctx.refresh() }))),
    h('div', { className: 'an-result' }, table(['회', '아웃', role === 'bat' ? '상대 투수' : '상대 타자', '투구', '결과', '타구'], list.map((r, i) => [`${r.inn}회`, r.outs, ctx.world!.players[r.who]?.name ?? r.who,
      h('div', {}, ...r.p.flatMap(p => { const c = challengeText(p); return [h('div', {}, pitchText(p)), ...(c ? [h('div', { className: 'note' }, c)] : [])] })), playText(r, sideOf(r)) + (r.rbi ? ` · ${r.rbi}타점` : ''), exitOf(r, i) ?? '-'])),
    h('p', { className: 'note' }, `상대 ${teamLabel(list[0].opp)}. 투구의 괄호는 포수 시점의 도착점(가운데에서 좌우 cm·땅에서 높이 cm), ms는 스윙 타이밍 오차입니다. ` + (list.some(r => r.bl) ? '타구 속도·각도·비거리는 경기에서 실제로 뽑힌 값입니다. 값이 없는 타석은 비거리를 적지 않습니다.' : '타구 속도·각도는 타구의 종류와 질로 환산한 표시용 값이며 경기 계산에는 쓰이지 않습니다.'))),
    ...(air.length ? [h('div', { className: 'an-card' }, h('div', { className: 'field' }, h('span', {}, '타구 상세'),
      dropdown('타구 상세', air.map(r => ({ value: String(list.indexOf(r)), label: `${r.inn}회 ${playText(r, sideOf(r))} · ${speed(r.bl![0], 0)} · ${dist(r.bl![3])}` })), detail, v => { detail = v; ctx.refresh() }))),
      ballDetail(list[Number(detail)], sideOf(list[Number(detail)]))] : []),
  ]
}
