import { stepDay } from '../src/career/career'
import { ruleDecisions } from '../src/career/decisions'
import { SERVICE_DAYS_PER_YEAR } from '../src/career/rules'
import { clubKey, createWorld, type World } from '../src/career/world'
import { LEVELS, TEAMS } from '../src/data/teams'
import { hitterInput, nextWeek } from '../tests/support/career'
import { num, sec, table, type Opts, type Pool } from './stats'

// 선수 경력 진단: 처음과 해마다 비시즌이 끝난 때(개막 직전)에 모든 선수의 소속과 서비스를 찍고, 해와 해 사이를 견준다.
// - 메이저 선수가 다음 해에 어디 있나(메이저·마이너·FA 풀·은퇴), 나이·서비스 구간별
// - 메이저 선수가 한 해에 쌓는 서비스
// - 데뷔한 선수가 다음 해·그다음 해 개막에 메이저에 있나
// - 마지막 해 메이저 서비스 6년 이상 선수의 출신(처음 메이저·처음 마이너·나중에 들어옴)

type Where = 'mlb' | 'minor' | 'fa'
type Snap = Map<string, { where: Where; svc: number; age: number }>
type Count = { n: number; mlb: number; minor: number; fa: number; gone: number }
export type CareersTask = { kind: 'careers'; seed: number; years: number }
export type CareersResult = {
  byAge: Record<string, Count>; bySvc: Record<string, Count>; accrual: { n: number; years: number; full: number }
  debut: { n: number; next: number; second: number; played1: number; played2: number }; down: Record<string, number>; up: Record<string, number>; used: number[]; gain: Record<string, number[]>; veterans: { n: number; startMlb: number; startMinor: number; later: number }
}

const AGE = (a: number) => (a <= 26 ? '26세 이하' : a <= 29 ? '27~29세' : a <= 32 ? '30~32세' : '33세 이상')
const SVC = (s: number) => (s < 3 ? '0~2년' : s < 6 ? '3~5년' : '6년 이상')
const empty = (): Count => ({ n: 0, mlb: 0, minor: 0, fa: 0, gone: 0 })

function snap(w: World): Snap {
  const out: Snap = new Map()
  const put = (id: string, where: Where) => out.set(id, { where, svc: w.status[id].mlbDays / SERVICE_DAYS_PER_YEAR, age: w.players[id].age })
  for (const t of TEAMS) for (const l of LEVELS) for (const id of w.clubs[clubKey(t.id, l)]) put(id, l === 'MLB' ? 'mlb' : 'minor')
  for (const id of w.freeAgents) if (w.players[id]) put(id, 'fa')
  return out
}

export async function careersTask(t: CareersTask): Promise<CareersResult> {
  const w = createWorld({ seed: t.seed, me: hitterInput }), snaps: Snap[] = [snap(w)]
  // 메이저 명단이 바뀐 경로: 서비스 3년 미만 선수가 메이저를 떠난 경로(down)와 데뷔 경로(up)
  const down: Record<string, number> = {}, up: Record<string, number> = {}
  const mlbOf = () => new Map(TEAMS.map(x => [x.id, new Set(w.clubs[clubKey(x.id, 'MLB')])]))
  const ilOf = () => new Set(Object.keys(w.status).filter(id => w.status[id].il))
  const tally = (bag: Record<string, number>, k: string) => { bag[k] = (bag[k] ?? 0) + 1 }
  const compare = (before: Map<string, Set<string>>, ilBefore: Set<string>, svcBefore: Map<string, number>, expandedBefore: boolean, offseason: boolean) => {
    const now = mlbOf(), anywhere = new Set([...now.values()].flatMap(x => [...x])), ilNow = ilOf()
    for (const [team, ids] of before) {
      const cur = now.get(team)!
      const activated = [...cur].some(id => ilBefore.has(id) && !ilNow.has(id)), placed = [...cur].some(id => !ilBefore.has(id) && ilNow.has(id))
      for (const id of ids) if (!cur.has(id) && !anywhere.has(id) && w.players[id] && (svcBefore.get(id) ?? 0) < 3 * SERVICE_DAYS_PER_YEAR)
        tally(down, offseason ? '비시즌·개막 명단' : expandedBefore && !w.expanded ? '9월 확대 끝' : activated ? '부상 복귀에 자리 내줌' : '구단 교체(승격·DFA)')
      for (const id of cur) if (!ids.has(id) && (svcBefore.get(id) ?? 1) === 0)
        tally(up, offseason ? '개막 명단' : !expandedBefore && w.expanded ? '9월 확대' : placed ? '부상 대체' : '구단 교체(승격·DFA)')
    }
  }
  const svcNow = () => new Map(Object.keys(w.status).map(id => [id, w.status[id].mlbDays]))
  const used: number[] = []   // 해마다 구단이 메이저에서 쓴 선수 수(정규시즌 중 한 번이라도 메이저 명단)
  // 한 해에 쌓은 서비스(0 초과)의 분포: 개막 메이저였던 선수(opening)와 아니었던 선수(callup) [0.25년 이하, 0.25~0.75, 0.75 넘음]
  const gain: Record<string, number[]> = { opening: [0, 0, 0], callup: [0, 0, 0] }
  for (let y = 0; y < t.years; y++) {
    const seen = new Map(TEAMS.map(x => [x.id, new Set(w.clubs[clubKey(x.id, 'MLB')])])), openMlb = new Set(TEAMS.flatMap(x => w.clubs[clubKey(x.id, 'MLB')])), svc0 = svcNow()
    for (let d = 0; w.phase !== 'offseason' && d < 700; d++) {
      if (w.phase === 'season') for (const x of TEAMS) for (const id of w.clubs[clubKey(x.id, 'MLB')]) seen.get(x.id)!.add(id)
      const before = mlbOf(), il = ilOf(), svc = svcNow(), exp = !!w.expanded, season = w.phase === 'season'
      await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
      if (season) compare(before, il, svc, exp, false)
    }
    used.push([...seen.values()].reduce((s, x) => s + x.size, 0) / TEAMS.length)
    for (const [id, d0] of svc0) { const now = w.status[id]?.mlbDays; if (now === undefined || now <= d0) continue
      const g = (now - d0) / SERVICE_DAYS_PER_YEAR, b = gain[openMlb.has(id) ? 'opening' : 'callup']; b[g <= 0.25 ? 0 : g <= 0.75 ? 1 : 2]++ }
    const before = mlbOf(), il = ilOf(), svc = svcNow()
    for (let i = 0; i < 21 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
    compare(before, il, svc, false, true)
    snaps.push(snap(w))
  }
  const r: CareersResult = { byAge: {}, bySvc: {}, accrual: { n: 0, years: 0, full: 0 }, debut: { n: 0, next: 0, second: 0, played1: 0, played2: 0 }, down, up, used, gain, veterans: { n: 0, startMlb: 0, startMinor: 0, later: 0 } }
  for (let y = 0; y + 1 < snaps.length; y++) {
    const a = snaps[y], b = snaps[y + 1]
    for (const [id, s] of a) {
      const to = b.get(id)
      if (s.where === 'mlb') {
        for (const [key, bag] of [[AGE(s.age), r.byAge], [SVC(s.svc), r.bySvc]] as const) {
          const c = (bag[key] ??= empty()); c.n++; c[to ? to.where : 'gone']++
        }
        if (to) { const gain = to.svc - s.svc; r.accrual.n++; r.accrual.years += gain; if (gain >= 0.95) r.accrual.full++ }
      }
      // 데뷔: 이 해 개막에 서비스가 없었고 다음 개막까지 생겼다
      if (s.svc === 0 && to && to.svc > 0) {
        r.debut.n++
        if (to.where === 'mlb') r.debut.next++
        if (snaps[y + 2]?.get(id)?.where === 'mlb') r.debut.second++
        // 실제와 같은 기준: 다음 해·그다음 해에 메이저 서비스를 0.25년(약 43일) 넘게 쌓았나
        const s2 = snaps[y + 2]?.get(id), s3 = snaps[y + 3]?.get(id)
        if (s2 && s2.svc - to.svc > 0.25) r.debut.played1++
        if (s2 && s3 && s3.svc - s2.svc > 0.25) r.debut.played2++
      }
    }
  }
  const last = snaps.at(-1)!, first = snaps[0]
  for (const [id, s] of last) if (s.where === 'mlb' && s.svc >= 6) {
    r.veterans.n++
    const was = first.get(id)?.where
    if (was === 'mlb') r.veterans.startMlb++; else if (was) r.veterans.startMinor++; else r.veterans.later++
  }
  return r
}

export async function runCareers(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), years = num(o, 'years', 8), t0 = performance.now()
  const res = await pool.run<CareersResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'careers', seed: seed + i, years })))
  const merge = (k: 'byAge' | 'bySvc') => {
    const out: Record<string, Count> = {}
    for (const r of res) for (const [key, c] of Object.entries(r[k])) { const m = (out[key] ??= empty()); for (const f of Object.keys(c) as (keyof Count)[]) m[f] += c[f] }
    return out
  }
  const pct = (x: number, n: number) => `${(100 * x / Math.max(1, n)).toFixed(0)}%`
  for (const [title, k, order] of [['나이별', 'byAge', ['26세 이하', '27~29세', '30~32세', '33세 이상']], ['서비스별', 'bySvc', ['0~2년', '3~5년', '6년 이상']]] as const) {
    const m = merge(k)
    console.log(`\n개막 메이저 선수의 다음 해 개막(${title})`)
    console.log(table([['구간', '인원', '메이저', '마이너', 'FA 풀', '은퇴'], ...order.map(key => { const c = m[key] ?? empty(); return [key, String(c.n), pct(c.mlb, c.n), pct(c.minor, c.n), pct(c.fa, c.n), pct(c.gone, c.n)] })]))
  }
  const sum = <K extends keyof CareersResult>(k: K, f: string) => res.reduce((s, r) => s + (r[k] as Record<string, number>)[f], 0)
  console.log(`\n메이저 선수가 한 해에 쌓는 서비스: 평균 ${(sum('accrual', 'years') / sum('accrual', 'n')).toFixed(2)}년, 거의 한 해 가득(0.95년 이상) ${pct(sum('accrual', 'full'), sum('accrual', 'n'))}`)
  console.log(`데뷔 ${sum('debut', 'n')}명: 다음 해 개막 메이저 ${pct(sum('debut', 'next'), sum('debut', 'n'))}, 그다음 해 ${pct(sum('debut', 'second'), sum('debut', 'n'))} | 다음 해 0.25년 넘게 뜀 ${pct(sum('debut', 'played1'), sum('debut', 'n'))}, 그다음 해 ${pct(sum('debut', 'played2'), sum('debut', 'n'))} (실제 다음 해 100타석 상당 이상 50%, 그다음 해 50%)`)
  const paths = (k: 'down' | 'up', title: string) => {
    const m: Record<string, number> = {}
    for (const r of res) for (const [key, n] of Object.entries(r[k])) m[key] = (m[key] ?? 0) + n
    const tot = Object.values(m).reduce((a, b) => a + b, 0)
    console.log(`${title} ${(tot / TEAMS.length / seeds / years).toFixed(1)}명/구단·해: ` + Object.entries(m).sort((a, b) => b[1] - a[1]).map(([key, n]) => `${key} ${pct(n, tot)}`).join(', '))
  }
  console.log(`구단이 한 시즌에 메이저에서 쓴 선수(해마다): ${Array.from({ length: years }, (_, y) => (res.reduce((s, r) => s + r.used[y], 0) / res.length).toFixed(1)).join(' / ')} (실제 약 55명)`)
  for (const k of ['opening', 'callup'] as const) { const b = [0, 1, 2].map(i => res.reduce((s, r) => s + r.gain[k][i], 0)), n = b[0] + b[1] + b[2]
    console.log(`한 해 서비스를 쌓은 선수 중 ${k === 'opening' ? '개막 메이저였던' : '개막 메이저가 아니었던'} 선수 ${(n / TEAMS.length / seeds / years).toFixed(1)}명/구단·해: 0.25년 이하 ${pct(b[0], n)}, 0.25~0.75년 ${pct(b[1], n)}, 0.75년 넘음 ${pct(b[2], n)}`) }
  paths('down', '서비스 3년 미만 선수가 시즌 중·비시즌에 메이저를 떠난 경로')
  paths('up', '데뷔 경로')
  const v = sum('veterans', 'n')
  console.log(`${years}년 뒤 메이저 6년 이상 ${v}명(구단당 ${(v / TEAMS.length / seeds).toFixed(1)}): 처음에 메이저 ${pct(sum('veterans', 'startMlb'), v)}, 처음에 마이너 ${pct(sum('veterans', 'startMinor'), v)}, 나중에 들어옴 ${pct(sum('veterans', 'later'), v)}`)
  console.log(`\n월드 ${seeds}개 × ${years}년 · ${sec(performance.now() - t0)}`)
}
