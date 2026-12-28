import { stepDay } from '../src/career/career'
import { respondChoice } from '../src/career/choices'
import { ruleDecisions } from '../src/career/decisions'
import { faOffers, mustDecide, signWith } from '../src/career/my-contract'
import { respondConsent, respondPosition } from '../src/career/offseason'
import { rosterProblems } from '../src/career/roster'
import { respondTrade } from '../src/career/trade'
import { validateAction } from '../src/career/training'
import { createWorld, type MyAction, type World } from '../src/career/world'
import { createRng, hashSeed, type Rng } from '../src/sim/rng'
import { hitterInput, nextWeek, pitcherInput } from '../tests/support/career'
import { num, sec, table, type Opts, type Pool } from './stats'

// 버그 사냥: 월드를 여러 해 진행하며 내 선수가 날마다 무작위로 훈련을 고르고 기다리는 선택(제안·트레이드 동의·포지션 권유·FA 서명)에 무작위로 답한다.
// 예외로 멈추면 씨앗·날짜·대기 상태를 남기고, 해마다 명단 규칙(rosterProblems)과 선수 수를 점검한다. 반은 타자, 반은 투수로 만든다.

export type FuzzTask = { kind: 'fuzz'; seed: number; years: number }
export type FuzzResult = { seed: number; pitcher: boolean; years: number; error?: string; problems: string[]; players: number[]; ms: number }

const ACTIONS: MyAction[] = [{ kind: 'rest' }, { kind: 'batting' }, { kind: 'fielding' }, { kind: 'conditioning' }, { kind: 'pitching' }, { kind: 'allround' }]

/** 기다리는 선택에 무작위로 답한다(반쯤은 그냥 둬서 기본값 처리도 지나가게) */
function answer(w: World, rng: Rng): void {
  const yes = () => rng.next() < 0.5
  if (w.me.choice && yes()) respondChoice(w, yes())
  if (w.me.pendingTrade && yes()) respondTrade(w, yes())
  if (w.me.pendingConsent && yes()) respondConsent(w, yes())
  if (w.me.pendingOffer && yes()) respondPosition(w, yes())
  if (w.phase !== 'offseason' && mustDecide(w)) { const offers = faOffers(w); signWith(w, offers[Math.floor(rng.next() * offers.length)].teamId) }
}

function action(w: World, rng: Rng): MyAction {
  const ok = ACTIONS.filter(a => validateAction(w, a) === null)
  return ok.length ? ok[Math.floor(rng.next() * ok.length)] : { kind: 'rest' }
}

export async function fuzzTask(t: FuzzTask): Promise<FuzzResult> {
  const t0 = performance.now(), pitcher = t.seed % 2 === 0
  const w = createWorld({ seed: t.seed, me: pitcher ? pitcherInput : hitterInput }), rng = createRng(hashSeed(t.seed, 'fuzz'))
  const out: FuzzResult = { seed: t.seed, pitcher, years: 0, problems: [], players: [Object.keys(w.players).length], ms: 0 }
  let where = ''
  try {
    for (let y = 0; y < t.years && !w.me.retired; y++) {
      for (let d = 0; w.phase !== 'offseason' && d < 700; d++) {
        where = `${w.year}년 ${w.phase} 날 ${w.dayIndex}`
        answer(w, rng)
        await stepDay(w, action(w, rng), ruleDecisions, { fast: true })
      }
      for (let i = 0; i < 21 && w.phase === 'offseason'; i++) {
        where = `${w.year}년 비시즌 ${w.offseasonWeek}주`
        answer(w, rng)
        await nextWeek(w, ruleDecisions)
      }
      out.years++
      out.players.push(Object.keys(w.players).length)
      for (const p of rosterProblems(w)) out.problems.push(`${w.year}년: ${p}`)
    }
  } catch (e) {
    const pending = [w.me.choice && `선택 ${w.me.choice.kind}`, w.me.pendingTrade && '트레이드 동의', w.me.pendingConsent && '이적 동의', w.me.pendingOffer && '포지션 권유', w.me.freeAgent && 'FA'].filter(Boolean).join(', ')
    out.error = `${where} 레벨 ${w.me.level}${pending ? ` (${pending})` : ''}: ${e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 4).join(' / ') : e}`
  }
  out.ms = performance.now() - t0
  return out
}

export async function runFuzz(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), years = num(o, 'years', 10), t0 = performance.now()
  const res = await pool.run<FuzzResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'fuzz', seed: seed + i, years })))
  console.log(table([['씨앗', '선수', '진행한 해', '선수 수(처음→끝)', '결과'], ...res.map(r => [String(r.seed), r.pitcher ? '투수' : '타자', String(r.years),
    `${r.players[0]}→${r.players.at(-1)}`, r.error ? '멈춤' : r.problems.length ? `명단 문제 ${r.problems.length}` : '정상'])]))
  for (const r of res) {
    if (r.error) console.log(`\n씨앗 ${r.seed} 멈춤: ${r.error}`)
    for (const p of r.problems.slice(0, 5)) console.log(`씨앗 ${r.seed} 명단 문제: ${p}`)
  }
  console.log(`\n월드 ${seeds}개 × 최대 ${years}년 · ${sec(performance.now() - t0)}`)
}
