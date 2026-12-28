import { stepDay } from '../src/career/career'
import { ruleDecisions } from '../src/career/decisions'
import { clubKey, createWorld, type World } from '../src/career/world'
import { LEVELS, TEAMS } from '../src/data/teams'
import { cbtTax, effectiveBudget, marketValue, payroll, salaryOf } from '../src/career/market'
import { overall } from '../src/career/overall'
import { serviceYears } from '../src/career/roster'
import { hitterInput, nextWeek } from '../tests/support/career'
import { num, sec, table, type Opts, type Pool } from './stats'

// 국적 분포: 월드를 만들어 시즌과 비시즌을 아무 선택 없이 여러 해 진행하고(구단 운영 포함), 해마다 개막 시점의 메이저 26인 국적 비율을 센다.
// 새 선수 유입(드래프트·국제 계약·포스팅·은퇴 보충)이 쌓여 분포가 어디로 흘러가는지 본다.

export type NationsTask = { kind: 'nations'; seed: number; years: number }
export type NationsResult = { ageSvc: Record<string, number[]>; byYear: Record<string, number>[]; deals: { ext: number; fa: number; cbt: number; payroll: number; budget: number; value: number; ovr: number; arb: number; arbN: number; svc: number[]; svcMlb: number[]; debuts: number; debutAge: number; mlbAge: number; young: number; levelOvr: number[] }[]; ms: number }

/** 서비스 연차 분포(0년 / 1~2년 / 3~5년 / 6년 이상, 구단당 인원) */
const bucket = (w: World, ids: string[]): number[] => {
  const b = [0, 0, 0, 0]
  for (const id of ids) { const v = serviceYears(w.status[id]); b[v === 0 ? 0 : v < 3 ? 1 : v < 6 ? 2 : 3]++ }
  return b.map(x => x / TEAMS.length)
}

const mlbNations = (w: World): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')]) { const n = w.players[id].nationality; out[n] = (out[n] ?? 0) + 1 }
  return out
}

export async function nationsTask(t: NationsTask): Promise<NationsResult> {
  const t0 = performance.now(), w = createWorld({ seed: t.seed, me: hitterInput }), byYear = [mlbNations(w)], deals: NationsResult['deals'] = []
  // 해마다 연장 계약·FA 계약 수(새로 붙은 소식의 꼬리표로 센다), 비시즌이 끝난 뒤 사치세 구단 수와 평균 연봉 총액
  const seen = new WeakSet<object>(), tally = { ext: 0, fa: 0 }
  const count = () => { for (const n of w.news) if (!seen.has(n)) { seen.add(n); if (n.tag === '연장 계약') tally.ext++; else if (n.tag === 'FA 계약') tally.fa++ } }
  count(); tally.ext = tally.fa = 0
  let played = new Set(Object.keys(w.status).filter(id => w.status[id].mlbDays > 0))   // 메이저 서비스가 있는 선수(데뷔를 센다)
  try {
    for (let y = 0; y < t.years; y++) {
      for (let d = 0; w.phase !== 'offseason' && d < 700; d++) { await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true }); count() }
      for (let i = 0; i < 21 && w.phase === 'offseason'; i++) { await nextWeek(w, ruleDecisions); count() }
      byYear.push(mlbNations(w))
      const per = (f: (t: string) => number) => Math.round(TEAMS.reduce((s, x) => s + f(x.id), 0) / TEAMS.length)
      const mlb = TEAMS.flatMap(x => w.clubs[clubKey(x.id, 'MLB')])
      deals.push({ ...tally, cbt: TEAMS.filter(x => cbtTax(w, x.id) > 0).length, payroll: per(t => payroll(w, t)), budget: per(t => effectiveBudget(w, t)),
        value: per(t => w.forty[t].reduce((s, id) => s + marketValue(w, id), 0)), ovr: mlb.reduce((s, id) => s + overall(w.players[id]), 0) / mlb.length,
        arb: per(t => w.forty[t].filter(id => { const v = serviceYears(w.status[id]); return v >= 3 && v < 6 }).reduce((s, id) => s + salaryOf(w, id), 0)),
        ...(() => { const now = Object.keys(w.status).filter(id => w.status[id].mlbDays > 0), fresh = now.filter(id => !played.has(id) && w.players[id]); played = new Set(now)
          return { debuts: fresh.length / TEAMS.length, debutAge: fresh.reduce((s, id) => s + w.players[id].age, 0) / Math.max(1, fresh.length) } })(),
        mlbAge: mlb.reduce((s, id) => s + w.players[id].age, 0) / mlb.length, young: mlb.filter(id => w.players[id].age <= 24).length / mlb.length,
        levelOvr: LEVELS.map(l => { const ids = TEAMS.flatMap(x => w.clubs[clubKey(x.id, l)]); return ids.reduce((s, id) => s + overall(w.players[id]), 0) / ids.length }),
        svc: bucket(w, TEAMS.flatMap(x => w.forty[x.id])), svcMlb: bucket(w, TEAMS.flatMap(x => w.clubs[clubKey(x.id, 'MLB')])),
        arbN: TEAMS.reduce((s, x) => s + w.forty[x.id].filter(id => { const v = serviceYears(w.status[id]); return v >= 3 && v < 6 }).length, 0) / TEAMS.length })
      tally.ext = tally.fa = 0
    }
  } catch (e) {
    // 멈춘 곳과 내 구단 각 레벨의 투수·야수 수를 남긴다
    const shape = Object.entries(w.clubs).filter(([k]) => k.startsWith(`${w.me.teamId}:`)).map(([k, ids]) => `${k} 투수${ids.filter(id => w.players[id].position === 'P').length}·야수${ids.filter(id => w.players[id].position !== 'P').length}`)
    throw new Error(`씨앗 ${t.seed} ${w.year}년 ${w.phase} 날 ${w.dayIndex} 주 ${w.offseasonWeek} 내 레벨 ${w.me.level} | ${shape.join(' / ')} | ${e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 6).join(' / ') : e}`)
  }
  // 마지막 해의 나이별 서비스 분포(메이저 / 40인의 마이너 선수): [인원, 0년, 1~2년, 3~5년, 6년 이상]
  const ageSvc: Record<string, number[]> = {}
  const mlbIds = new Set(TEAMS.flatMap(x => w.clubs[clubKey(x.id, 'MLB')]))
  for (const x of TEAMS) for (const id of w.forty[x.id]) {
    const k = `${mlbIds.has(id) ? 'mlb' : 'minor'}:${w.players[id].age}`, v = serviceYears(w.status[id]), b = (ageSvc[k] ??= [0, 0, 0, 0, 0])
    b[0]++; b[v === 0 ? 1 : v < 3 ? 2 : v < 6 ? 3 : 4]++
  }
  return { ageSvc, byYear, deals, ms: performance.now() - t0 }
}

export async function runNations(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), years = num(o, 'years', 6), t0 = performance.now()
  const res = await pool.run<NationsResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'nations', seed: seed + i, years })))
  const nations = [...new Set(res.flatMap(r => r.byYear.flatMap(Object.keys)))]
  const share = (y: number, n: string) => {
    const tot = res.reduce((s, r) => s + Object.values(r.byYear[y]).reduce((a, b) => a + b, 0), 0)
    return res.reduce((s, r) => s + (r.byYear[y][n] ?? 0), 0) / tot
  }
  nations.sort((a, b) => share(years, b) - share(years, a))
  const head = ['국적', ...Array.from({ length: years + 1 }, (_, y) => (y === 0 ? '시작' : `${y}년 뒤`))]
  console.log(table([head, ...nations.map(n => [n, ...Array.from({ length: years + 1 }, (_, y) => (100 * share(y, n)).toFixed(1))])]))
  const avg = (y: number, k: Exclude<keyof NationsResult['deals'][number], 'svc' | 'svcMlb' | 'levelOvr'>) => (res.reduce((s, r) => s + r.deals[y][k], 0) / res.length)
  console.log('\n' + table([['해', '연장', 'FA 계약', '사치세 구단', '연봉 총액', '예산', '40인 시장 가치 합', '조정 연차 연봉', '조정 연차 인원', '메이저 평균 종합'], ...Array.from({ length: years }, (_, y) => [`${y + 1}년`, avg(y, 'ext').toFixed(1), avg(y, 'fa').toFixed(1), avg(y, 'cbt').toFixed(1), (avg(y, 'payroll') / 10).toFixed(0), (avg(y, 'budget') / 10).toFixed(0), (avg(y, 'value') / 10).toFixed(0), (avg(y, 'arb') / 10).toFixed(0), avg(y, 'arbN').toFixed(1), avg(y, 'ovr').toFixed(2)])]))
  const sv = (y: number, k: 'svc' | 'svcMlb') => [0, 1, 2, 3].map(i => (res.reduce((s, r) => s + r.deals[y][k][i], 0) / res.length).toFixed(1)).join(' / ')
  console.log('\n' + table([['해', '40인 서비스 0 / 1~2 / 3~5 / 6+', '메이저 26인 0 / 1~2 / 3~5 / 6+'], ...Array.from({ length: years }, (_, y) => [`${y + 1}년`, sv(y, 'svc'), sv(y, 'svcMlb')])]))
  const one = (y: number, f: (d: NationsResult['deals'][number]) => number) => res.reduce((s, r) => s + f(r.deals[y]), 0) / res.length
  console.log('\n' + table([['해', '데뷔(구단당)', '데뷔 나이', '메이저 평균 나이', '메이저 24세 이하', '평균 종합 ROK / A / A+ / AA / AAA / MLB'], ...Array.from({ length: years }, (_, y) => [`${y + 1}년`, one(y, d => d.debuts).toFixed(1), one(y, d => d.debutAge).toFixed(1), one(y, d => d.mlbAge).toFixed(1), `${(100 * one(y, d => d.young)).toFixed(0)}%`, LEVELS.map((_, i) => one(y, d => d.levelOvr[i]).toFixed(1)).join(' / ')])]))
  const agg: Record<string, number[]> = {}
  for (const r of res) for (const [k, b] of Object.entries(r.ageSvc)) { const a = (agg[k] ??= [0, 0, 0, 0, 0]); b.forEach((x, i) => (a[i] += x)) }
  for (const g of ['mlb', 'minor']) console.log(`\n마지막 해 ${g === 'mlb' ? '메이저' : '40인 마이너'} 나이별 서비스(인원: 0 / 1~2 / 3~5 / 6+ 비율) ` + Object.keys(agg).filter(k => k.startsWith(g)).sort((a, b) => +a.split(':')[1] - +b.split(':')[1])
    .map(k => { const b = agg[k]; return `${k.split(':')[1]}세 ${b[0]}: ${b.slice(1).map(x => (x / b[0]).toFixed(2)).join('/')}` }).join(' | '))
  console.log(`\n월드 ${seeds}개 × ${years}년 · 월드당 ${sec(res.reduce((s, r) => s + r.ms, 0) / res.length)} · 전체 ${sec(performance.now() - t0)}`)
}
