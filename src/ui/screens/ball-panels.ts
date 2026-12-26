import { weatherOf, ballSummary, envEffect, hasBall, isBarrel, isHard, otherParks, parkFit, regrets, replay, shapeOf, weatherTable, homerParkCount } from '../../career/ball-view'
import { dist as len, localizeTemp, speed, speedNum, temp } from '../../units'
import { playText } from '../../career/scout-view'
import type { ScoutRow } from '../../career/scout'
import { teamLabel } from '../../career/scout'
import { MLB_PARKS, fenceAt } from '../../data/parks-geometry'
import { parkNameOf } from '../../data/ballparks'
import { parkGeometryOf } from '../../data/parks-virtual'
import type { Level } from '../../data/teams'
import { barChart, chartFrame, svg } from '../charts'
import { dropdown } from '../dropdown'
import { h, table } from '../dom'
import { windText } from '../../sim/weather'
import { tabBar } from '../shell'
import { pagedTable } from '../paged'

const ft = (v: number) => `${v >= 0 ? '+' : '−'}${len(Math.abs(v))}`
const num = (v: number, d = 1) => v.toFixed(d).replace(/\.0+$/, '')

/** 복기에서 고른 타구 한 개의 상세: 타구값, 비거리·체공, 담장 대비, 환경 기여, 다른 구장이었다면 */
export function ballDetail(r: ScoutRow, side: 'L' | 'R'): HTMLElement {
  const [ev, la, sa, dist] = r.bl!, p = replay(r), env = envEffect(r), parks = otherParks(r)
  const tags = [isHard(ev) ? '강타' : '', isBarrel(ev, la) ? '배럴(속도·각도 기준)' : ''].filter(Boolean)
  const out: (HTMLElement | null)[] = [
    h('h3', {}, `${r.inn}회 · ${playText(r, side)}`),
    h('p', {}, `타구 속도 ${speed(ev)} · 발사각 ${num(la)}° · 좌우각 ${num(sa)}°`, dist ? ` · 비거리 ${len(dist)}` : '', p ? ` · 체공 ${num(p.hang)}초 · 정점 ${len(p.apex)}` : '', tags.length ? ` — ${tags.join(', ')}` : ''),
    h('p', { className: 'note' }, '좌우각은 좌측 파울 라인이 0°, 우측 파울 라인이 90°입니다.'),
  ]
  if (p && p.margin.kind === 'none') out.push(h('p', { className: 'note' }, '내야 구역으로 간 타구라 담장과 홈런 비교는 하지 않습니다.'))
  else if (p) {
    const m = p.margin
    const wallText = m.kind === 'over' ? `담장 위로 ${len(m.ft, 1)} 높이로 넘어갔습니다.` : m.kind === 'below' ? `담장 앞에서 담장보다 ${len(m.ft, 1)} 낮았습니다.` : m.kind === 'short' ? `담장까지 ${len(m.ft)} 모자랐습니다.` : ''
    out.push(h('p', {}, `그 방향 담장: 거리 ${len(p.wall.dist)} · 높이 ${len(p.wall.height, 1)} — ${wallText}`))
  }
  if (env) out.push(h('p', {}, `환경이 비거리에 더한 값(${temp(22)}·해수면·무풍 기준): 고도 ${ft(env.alt)} · 기온 ${ft(env.temp)} · 바람 ${ft(env.wind)} → 합계 ${ft(env.total)}`
      + (Math.abs(env.drift) >= 1 ? ` · 옆바람에 ${env.drift > 0 ? '우익' : '좌익'} 쪽으로 ${len(Math.abs(env.drift))} 밀림` : '')),
    h('p', { className: 'note' }, `그날 ${temp(r.wx![0])} · ${windText(weatherOf(r))}. 고도·기온·바람(진행 방향 성분)을 차례로 켜 가며 비거리 변화를 나눈 값이고, 옆바람은 낙하 지점을 좌우로 민 거리입니다.`))
  if (parks && p?.margin.kind !== 'none') {
    const n = parks.filter(x => x.homer).length
    out.push(h('h3', {}, `같은 날씨에서 다른 메이저 구장이었다면: 홈런 ${n}곳`),
      pagedTable('ball:parks', ['구장', '구단', '담장 거리', '담장 높이', '홈런'], parks.map(x => [x.name, teamLabel(x.team), len(x.dist), len(x.height, 1), x.homer ? '○' : '×'])))
  }
  return h('div', { className: 'an-card' }, ...out)
}

const pc = (x: number) => `${Math.round(x * 100)}%`

/** 타구 요약 표(타자: 친 타구, 투수: 허용한 타구) */
export function ballSummaryBlock(rows: ScoutRow[], role: 'bat' | 'pit'): HTMLElement[] {
  const s = ballSummary(rows)
  if (!s) return []
  const head = role === 'bat' ? ['타구 수', '평균 타구 속도', '최고', '평균 발사각', `강타(${speed(95, 0)}↑)`, '배럴(속도·각도)', '홈런 평균 비거리', '홈런 최장']
    : ['허용 타구 수', '허용 평균 타구 속도', '최고', '평균 발사각', '땅볼', '뜬공·팝업', `허용 강타(${speed(95, 0)}↑)`, '허용 배럴(속도·각도)']
  const rowv = role === 'bat' ? [s.n, speed(s.ev), speed(s.evMax), `${s.la.toFixed(1)}°`, pc(s.hard), pc(s.barrel), s.hr ? len(s.hrDist) : '-', s.hr ? len(s.hrMax) : '-']
    : [s.n, speed(s.ev), speed(s.evMax), `${s.la.toFixed(1)}°`, pc(s.gb), pc(s.fb), pc(s.hard), pc(s.barrel)]
  return [h('h3', {}, role === 'bat' ? '타구 요약' : '허용한 타구 요약'), table(head, [rowv]),
    h('p', { className: 'note' }, `강타는 타구 속도 ${speed(95, 0)} 이상, 배럴은 속도·발사각 기준(${speed(98, 0)} 이상이고 발사각이 알맞은 구간)입니다. 물리 엔진으로 기록된 타구만 셉니다. 땅볼은 발사각 10° 미만, 뜬공·팝업은 25° 초과입니다.`)]
}

const OUT_COLOR = (o: string): string => (o === 'HR' ? '#dc2626' : o === '3B' || o === '2B' ? '#16a34a' : o === '1B' ? '#65a30d' : '#9ca3af')
const OUT_LEGEND = [['홈런', '#dc2626'], ['2·3루타', '#16a34a'], ['1루타', '#65a30d'], ['아웃', '#9ca3af']] as const
const legend = () => h('p', { className: 'note' }, ...OUT_LEGEND.flatMap(([t, c]) => [h('span', { style: `color:${c}` }, '● '), `${t}  `]))
const resultKo = (o: string) => ({ HR: '홈런', '3B': '3루타', '2B': '2루타', '1B': '안타', OUT: '아웃' } as Record<string, string>)[o] ?? o

export type BallCtx = { rows: ScoutRow[]; role: 'bat' | 'pit'; sideOf: (r: ScoutRow) => 'L' | 'R'; team: string; level: Level; refresh: () => void }
type View = 'spray' | 'scatter' | 'dist' | 'fit' | 'weather' | 'regret'
const VIEWS = [['spray', '스프레이 차트'], ['scatter', '속도×발사각'], ['dist', '분포'], ['fit', '구장 적합도'], ['weather', '날씨별'], ['regret', '아쉬운 타구']] as const
let view: View = 'spray', sprayPark = 'home'

/** 타구 영역: 선택한 필터로 걸러진 타석 가운데 물리 엔진 타구를 보여 준다 */
export function ballPane(c: BallCtx): HTMLElement[] {
  const balls = c.rows.filter(hasBall), air = balls.filter(r => r.wx)
  const bar = tabBar(VIEWS, view, id => { view = id; c.refresh() })
  if (!balls.length) return [h('p', { className: 'note' }, '물리 엔진으로 기록된 타구가 아직 없습니다. 새로 치른(던진) 경기부터 쌓입니다.')]
  const body = view === 'spray' ? spray(c, balls) : view === 'scatter' ? scatter(balls) : view === 'dist' ? dist(c, balls) : view === 'fit' ? fit(c, air) : view === 'weather' ? weather(air) : regret(air)
  return [h('p', { className: 'note' }, `물리 엔진 기록 타구 ${balls.length}개(조건에 맞는 타석 ${c.rows.length}개 중). 최근 3시즌의 상세 기록만 쓰입니다.`), bar, ...body]
}

/** 비거리 기록이 없는 땅볼은 내야 구역 깊이로 놓는다(같은 타석은 늘 같은 자리) */
const landing = (r: ScoutRow): number => r.bl![3] || 92 + (((r.d * 17 + r.inn * 13 + Math.round(r.bl![2])) % 9) - 4) * 4

function spray(c: BallCtx, balls: ScoutRow[]): HTMLElement[] {
  const home = { geo: parkGeometryOf(c.team, c.level), name: parkNameOf(c.team, c.level) }
  const opts = [{ value: 'home', label: `내 홈구장 · ${home.name}` }, ...Object.keys(MLB_PARKS).map(t => ({ value: t, label: `${parkNameOf(t, 'MLB')} (${teamLabel(t)})` }))]
  if (!opts.some(o => o.value === sprayPark)) sprayPark = 'home'
  const geo = sprayPark === 'home' ? home.geo : MLB_PARKS[sprayPark]
  const W = 600, H = 460, cx = W / 2, cy = H - 26, k = (H - 56) / Math.max(geo.deepest, 420)
  const pt = (sa: number, d: number): [number, number] => { const t = ((sa - 45) * Math.PI) / 180; return [cx + d * k * Math.sin(t), cy - d * k * Math.cos(t)] }
  const fence = Array.from({ length: 31 }, (_, i) => { const a = i * 3, f = fenceAt(geo, a); return pt(a, f.dist) })
  const fmt = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`
  const base = (a: number, b: number) => fmt([cx + (a * k) * 1, cy - b * k])
  const kids: (SVGElement | null)[] = [
    svg('defs', {}, svg('clipPath', { id: 'field-clip' }, svg('polygon', { points: [fmt([cx, cy]), ...fence.map(fmt)].join(' ') }))),
    svg('polygon', { points: [fmt([cx, cy]), ...fence.map(fmt)].join(' '), fill: '#ecfdf3', stroke: '#86a98f' }),
    svg('polygon', { points: [fmt([cx, cy]), base(63.6, 63.6), base(0, 127.3), base(-63.6, 63.6)].join(' '), fill: '#fef3c7', stroke: '#d6b656', opacity: 0.8 }),
    ...[200, 300, 400].map(d => svg('path', { d: `M ${fmt(pt(0, d))} A ${d * k} ${d * k} 0 0 1 ${fmt(pt(90, d))}`, fill: 'none', stroke: '#c7d2c9', 'stroke-dasharray': '4 4', 'clip-path': 'url(#field-clip)' })),
    ...[200, 300, 400].map(d => svg('text', { x: pt(45, d)[0] + 4, y: pt(45, d)[1] + 12, 'font-size': 10, fill: '#8a9a8e' }, len(d))),
    ...[0, 45, 90].map(a => { const f = fenceAt(geo, a), p = pt(a, f.dist); return svg('text', { x: p[0], y: p[1] - 5, 'text-anchor': a === 0 ? 'start' : a === 90 ? 'end' : 'middle', 'font-size': 11, fill: '#344054' }, `${len(f.dist)} · ${len(f.height, 1)}`) }),
    ...balls.map(r => { const [x, y] = pt(r.bl![2], landing(r)), hr = r.o === 'HR'
      return svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: hr ? 5 : 3.6, fill: OUT_COLOR(r.o), opacity: 0.8, stroke: '#fff', 'stroke-width': 0.8 }, svg('title', {}, `${resultKo(r.o)} · ${speed(r.bl![0], 0)} · ${r.bl![1]}°${r.bl![3] ? ` · ${len(r.bl![3])}` : ''}`)) }),
  ]
  return [
    h('div', { className: 'field' }, h('span', {}, '구장'), dropdown('구장', opts, sprayPark, v => { sprayPark = v; c.refresh() })),
    legend(), h('div', {}, chartFrame(W, H, kids)),
    h('p', { className: 'note' }, '위에서 내려다본 모양입니다. 홈플레이트가 아래 가운데이고 왼쪽 위가 좌익 선상, 오른쪽 위가 우익 선상입니다. 담장 글자는 거리와 높이입니다. 점은 타구 낙하 위치이고, 땅볼은 비거리를 기록하지 않아 내야 구역 깊이에 둡니다. 구장을 바꿔도 점의 위치는 같고 담장만 바뀝니다.'),
  ]
}

function scatter(balls: ScoutRow[]): HTMLElement[] {
  const W = 600, H = 380, L = 52, R = 14, T = 12, B = 32, x0 = -30, x1 = 60, y0 = 50, y1 = 120
  const x = (la: number) => L + ((Math.max(x0, Math.min(x1, la)) - x0) / (x1 - x0)) * (W - L - R), y = (ev: number) => T + (1 - (Math.max(y0, Math.min(y1, ev)) - y0) / (y1 - y0)) * (H - T - B)
  const evs = Array.from({ length: 23 }, (_, i) => 98 + i)
  const barrel = [...evs.map(e => `${x(Math.min(50, 30 + 3 * (e - 98))).toFixed(1)},${y(e).toFixed(1)}`), ...[...evs].reverse().map(e => `${x(Math.max(8, 26 - 2 * (e - 98))).toFixed(1)},${y(e).toFixed(1)}`)].join(' ')
  const kids: (SVGElement | null)[] = [
    svg('rect', { x: L, y: y(y1), width: W - L - R, height: y(95) - y(y1), fill: '#f59e0b', opacity: 0.1 }),
    svg('polygon', { points: barrel, fill: '#dc2626', opacity: 0.14 }),
    ...[-30, -15, 0, 15, 30, 45, 60].map(v => svg('text', { x: x(v), y: H - 12, 'text-anchor': 'middle', 'font-size': 11, fill: '#667085' }, `${v}°`)),
    ...[60, 80, 95, 110].map(v => svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#667085' }, String(v))),
    ...[60, 80, 95, 110].map(v => svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#eef0f3' })),
    svg('text', { x: W - R - 4, y: y(95) - 4, 'text-anchor': 'end', 'font-size': 11, fill: '#b45309' }, `강타(${speed(95, 0)}~)`),
    svg('text', { x: x(30), y: y(116), 'text-anchor': 'middle', 'font-size': 11, fill: '#b91c1c' }, '배럴'),
    svg('line', { x1: L, x2: L, y1: T, y2: H - B, stroke: '#9ca3af' }), svg('line', { x1: L, x2: W - R, y1: H - B, y2: H - B, stroke: '#9ca3af' }),
    ...balls.map(r => svg('circle', { cx: x(r.bl![1]).toFixed(1), cy: y(r.bl![0]).toFixed(1), r: r.o === 'HR' ? 5 : 3.4, fill: OUT_COLOR(r.o), opacity: 0.75, stroke: '#fff', 'stroke-width': 0.8 }, svg('title', {}, `${resultKo(r.o)} · ${speed(r.bl![0], 0)} · ${r.bl![1]}°`))),
  ]
  return [legend(), h('div', {}, chartFrame(W, H, kids)), h('p', { className: 'note' }, '가로는 발사각, 세로는 타구 속도입니다. 노란 띠가 강타 구간, 붉은 영역이 배럴(속도·각도 기준)입니다.')]
}

const bars = (o: Parameters<typeof barChart>[0]): HTMLElement => h('div', {}, barChart(o))
function dist(c: BallCtx, balls: ScoutRow[]): HTMLElement[] {
  const dir = { pull: 0, center: 0, oppo: 0 }
  for (const r of balls) { const sa = r.bl![2], left = c.sideOf(r) === 'R' ? sa : 90 - sa; dir[left < 30 ? 'pull' : left > 60 ? 'oppo' : 'center']++ }
  const bin = (vals: number[], lo: number, hi: number, step: number) => { const n = Math.ceil((hi - lo) / step), out = Array.from({ length: n }, () => 0); for (const v of vals) out[Math.max(0, Math.min(n - 1, Math.floor((v - lo) / step)))]++; return out }
  const la = bin(balls.map(r => r.bl![1]), -30, 60, 5), ev = bin(balls.map(r => r.bl![0]), 50, 120, 5), sa = bin(balls.map(r => r.bl![2]), 0, 90, 10)
  const laColor = (lo: number) => ({ GB: '#64748b', LD: '#0ea5e9', FB: '#3b82f6', PU: '#a78bfa' })[shapeOf(lo + 2.5)]
  const n = balls.length, p = (v: number) => `${Math.round((v / n) * 100)}%`
  return [
    h('h3', {}, '방향 비율'),
    bars({ height: 180, bins: [{ label: `당겨침 ${p(dir.pull)}`, n: dir.pull, color: '#3b82f6' }, { label: `가운데 ${p(dir.center)}`, n: dir.center, color: '#64748b' }, { label: `밀어침 ${p(dir.oppo)}`, n: dir.oppo, color: '#0ea5e9' }] }),
    h('p', { className: 'note' }, c.role === 'bat' ? '타석 방향 기준입니다(우타자의 왼쪽 30° 이내가 당겨침, 오른쪽 30° 이내가 밀어침, 좌타자는 반대).' : '상대 타자의 타석 방향 기준입니다.'),
    h('h3', {}, '좌우각 분포'), bars({ height: 190, bins: sa.map((v, i) => ({ label: `${i * 10}°`, n: v })) }),
    h('p', { className: 'note' }, '0°가 좌측 파울 라인, 90°가 우측 파울 라인입니다(10° 단위).'),
    h('h3', {}, '발사각 분포'), bars({ height: 200, bins: la.map((v, i) => ({ label: `${-30 + i * 5}°`, n: v, color: laColor(-30 + i * 5) })) }),
    h('p', { className: 'note' }, '5° 단위. 색: 땅볼(10° 미만) · 라인드라이브 · 뜬공(25~50°) · 팝업(50° 초과). 첫 칸은 −30° 이하, 마지막 칸은 55° 이상을 합친 값입니다.'),
    h('h3', {}, '타구 속도 분포'), bars({ height: 200, bins: ev.map((v, i) => ({ label: String(Math.round(speedNum(50 + i * 5))), n: v, color: 50 + i * 5 >= 95 ? '#f59e0b' : '#3b82f6' })) }),
    h('p', { className: 'note' }, `${speed(5, 0)} 단위. 노란 막대가 강타(${speed(95, 0)} 이상)입니다. 첫 칸은 ${speed(55, 0)} 이하, 마지막 칸은 ${speed(115, 0)} 이상을 합친 값입니다.`),
  ]
}

function fit(c: BallCtx, air: ScoutRow[]): HTMLElement[] {
  const list = parkFit(air), n = air.filter(r => r.bl![1] >= 8).length
  const actual = new Map<string, number>()
  for (const r of air) if (r.o === 'HR' && r.lv === 'MLB') actual.set(r.park, (actual.get(r.park) ?? 0) + 1)
  const mine = c.team, total = air.filter(r => r.o === 'HR').length
  return [h('p', {}, `내 공중 타구 ${n}개를 메이저 30개 구장에 평균 날씨(${temp(21)}, 무풍)로 대입했을 때의 홈런 수입니다. 실제 홈런은 ${total}개였습니다.`),
    pagedTable('ball:fit', ['순위', '구장', '구단', '기대 홈런', '그 구장에서 친 홈런(실제)'], list.map((x, i) => [i + 1, x.team === mine ? h('strong', {}, `${x.name} (내 구단)`) : x.name, teamLabel(x.team), x.hr, actual.get(x.team) ?? 0])),
    h('p', { className: 'note' }, '구장마다 담장의 거리·높이·고도가 달라 같은 타구도 결과가 달라집니다. 내 타구가 당겨치는 쪽이 짧은 구장일수록 순위가 높아집니다. 마이너 경기의 타구도 같은 방식으로 메이저 구장에 대입합니다.')]
}

function weather(air: ScoutRow[]): HTMLElement[] {
  const w = weatherTable(air), rowv = (x: ReturnType<typeof weatherTable>['temp'][number]) => [localizeTemp(x.label), x.n, x.hr, x.dist === null ? '-' : len(x.dist)]
  return [h('h3', {}, '기온대별'), table(['기온', '공중 타구', '홈런', '평균 비거리'], w.temp.map(rowv)),
    h('h3', {}, '바람별'), table(['바람', '공중 타구', '홈런', '평균 비거리'], w.wind.map(rowv)),
    h('p', { className: 'note' }, '발사각 8° 이상의 공중 타구만 셉니다. 평균 비거리는 표본이 5개 이상일 때만 보입니다. 바람은 중견수 방향 기준이며 ±0.3 이내를 무풍으로 봅니다. 더운 날과 순풍에 비거리가 늘지만 상대·구장이 섞여 있어 참고용입니다.')]
}

function regret(air: ScoutRow[]): HTMLElement[] {
  const list = regrets(air)
  if (!list.length) return [h('p', {}, '아쉬운 타구가 없습니다.')]
  return [pagedTable('ball:regret', ['날짜', '결과', '타구', '비거리', '구장', '다른 구장에서 홈런'], list.map(g => { const r = g.row
    return [`${r.y}년 ${r.d + 1}일째 · ${r.inn}회`, resultKo(r.o) + (g.hard ? ' (강타)' : ''), `${speed(r.bl![0], 0)} · ${r.bl![1]}°`, r.bl![3] ? len(r.bl![3]) : '-', parkNameOf(r.park, r.lv as Level), g.parks ? `${g.parks}곳` : '-'] })),
    h('p', { className: 'note' }, `강타(${speed(95, 0)} 이상)였는데 아웃이 된 타구, 또는 홈런이 아니었지만 같은 날씨에서 다른 메이저 구장이었다면 홈런이 됐을 타구를 최근 순으로 최대 30개 보여 줍니다.`)]
}
void homerParkCount
