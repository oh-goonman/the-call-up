import { stepDay } from '../src/career/career'
import { ruleDecisions } from '../src/career/decisions'
import { clubKey, createWorld, type World } from '../src/career/world'
import { TEAMS } from '../src/data/teams'
import { hitterInput, nextWeek } from '../tests/support/career'
import { num, sec, table, type Opts, type Pool } from './stats'

// 국적 분포: 월드를 만들어 시즌과 비시즌을 아무 선택 없이 여러 해 진행하고(구단 운영 포함), 해마다 개막 시점의 메이저 26인 국적 비율을 센다.
// 새 선수 유입(드래프트·국제 계약·포스팅·은퇴 보충)이 쌓여 분포가 어디로 흘러가는지 본다.

export type NationsTask = { kind: 'nations'; seed: number; years: number }
export type NationsResult = { byYear: Record<string, number>[]; ms: number }

const mlbNations = (w: World): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const t of TEAMS) for (const id of w.clubs[clubKey(t.id, 'MLB')]) { const n = w.players[id].nationality; out[n] = (out[n] ?? 0) + 1 }
  return out
}

export async function nationsTask(t: NationsTask): Promise<NationsResult> {
  const t0 = performance.now(), w = createWorld({ seed: t.seed, me: hitterInput }), byYear = [mlbNations(w)]
  try {
    for (let y = 0; y < t.years; y++) {
      for (let d = 0; w.phase !== 'offseason' && d < 700; d++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
      for (let i = 0; i < 21 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
      byYear.push(mlbNations(w))
    }
  } catch (e) {
    // 멈춘 곳과 내 구단 각 레벨의 투수·야수 수를 남긴다
    const shape = Object.entries(w.clubs).filter(([k]) => k.startsWith(`${w.me.teamId}:`)).map(([k, ids]) => `${k} 투수${ids.filter(id => w.players[id].position === 'P').length}·야수${ids.filter(id => w.players[id].position !== 'P').length}`)
    throw new Error(`씨앗 ${t.seed} ${w.year}년 ${w.phase} 날 ${w.dayIndex} 주 ${w.offseasonWeek} 내 레벨 ${w.me.level} | ${shape.join(' / ')} | ${e instanceof Error ? e.message : e}`)
  }
  return { byYear, ms: performance.now() - t0 }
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
  console.log(`\n월드 ${seeds}개 × ${years}년 · 월드당 ${sec(res.reduce((s, r) => s + r.ms, 0) / res.length)} · 전체 ${sec(performance.now() - t0)}`)
}
