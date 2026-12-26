import { raceOf } from './front-context'
import { mentalOf } from './style'
import type { PenRole, World } from './world'

/**
 * 부담감(−5~+5, 0이 보통). 자신감과 같은 척도다. +는 압박이 큰 쪽이고 승부처(득점권·후반 접전)에서만 능력치에서 깎인다.
 * 홀가분한 쪽(−)은 보너스가 절반뿐이다. 모든 선수가 갖지만 메이저 구단 선수와 내 선수만 계산한다(나머지는 0).
 */
export const PRESS = {
  max: 5,
  rate: 0.15,                 // 하루에 목표 쪽으로 올라가는 비율
  rateDown: 0.07,             // 내려갈 때의 비율: 한 번 쌓인 부담은 원인이 사라져도 천천히 풀린다(부담을 덜어 준 동안은 rate)
  postseason: 2.5, contend: 1, contendLate: 1.5, lateDay: 110, skid: 0.8, finalYear: 1, rookie: 0.7, opener: 1.5, vet: -0.7, slump: 0.25,
  rookieAb: 130, rookieOuts: 150,
  role: { closer: 1, setup: 0.5, oneout: 0.3, mopup: -0.3 } as Partial<Record<PenRole, number>>, // 맡은 불펜 보직의 무게(접전 후반일수록 크다)
} as const

const clamp = (x: number) => Math.min(PRESS.max, Math.max(-PRESS.max, x))


/** 그 날 선수가 향하는 부담감 */
function targetOf(world: World, id: string, level: string, ctx: { race: string; skid: boolean; alive: boolean; roles?: Record<string, PenRole> }): number {
  const p = world.players[id], st = world.status[id], m = mentalOf(world, id)
  const mlb = level === 'MLB'
  let t = 0
  if (mlb) {
    const late = world.dayIndex >= PRESS.lateDay
    if (world.phase === 'postseason' && ctx.alive) t += PRESS.postseason * (m.bigGame ? 0.3 : 1) // 큰경기형은 큰 무대의 압박을 덜 받는다
    else if (world.phase === 'season' && ctx.race === 'contend') t += late ? PRESS.contendLate : PRESS.contend
    if (ctx.skid) t += PRESS.skid
    if (st.contract && st.contract.yearsLeft <= 1) t += PRESS.finalYear
    const ab = st.seasonMlbAb ?? 0, outs = st.seasonMlbOuts ?? 0
    if (st.mlbDays < 60 && ab < PRESS.rookieAb && outs < PRESS.rookieOuts) t += PRESS.rookie
    if (p.age >= 30 && st.mlbDays >= 365) t += PRESS.vet
    if (world.phase === 'season' && world.dayIndex === 0) t += PRESS.opener
  }
  const role = ctx.roles?.[id]
  if (role) t += PRESS.role[role] ?? 0 // 클로저·셋업맨은 늘 접전 끝에 나선다
  t -= (st.form ?? 0) * PRESS.slump // 부진하면 마음이 급해진다
  return clamp(t * m.press)
}

/** 하루치: 부담감을 목표 쪽으로 옮긴다. 메이저 구단 선수와 내 선수만. 월드 RNG를 쓰지 않는다 */
export function tickPressure(world: World): void {
  const ps = world.postseason
  for (const [key, ids] of Object.entries(world.clubs)) {
    const [teamId, level] = key.split(':')
    const mlb = level === 'MLB'
    const s = mlb ? world.standings[key] : undefined
    const ctx = { roles: world.phase !== 'offseason' ? world.pen?.[key as keyof NonNullable<World['pen']>]?.roles : undefined, race: mlb ? raceOf(world, teamId) : 'mid', skid: !!s?.last && s.last.endsWith('LLLLL'), alive: !!ps && ps.round !== 'done' && !ps.eliminated.includes(teamId) && (ps.seeds.AL.includes(teamId) || ps.seeds.NL.includes(teamId)) }
    for (const id of ids) {
      const mine = id === world.me.playerId
      if (!mlb && !mine) continue
      const st = world.status[id]
      const m = mentalOf(world, id)
      const calm = st.calm && st.calm.year === world.year && st.calm.until >= world.dayIndex ? st.calm.amount : 0
      if (st.calm && !calm) delete st.calm
      const target = clamp(targetOf(world, id, level, ctx) - calm), cur = st.press ?? 0
      const rate = target > cur || calm ? PRESS.rate : PRESS.rateDown
      const next = cur + (target - cur) * Math.min(1, rate * (m.pressRate ?? 1))
      // 목표도 0 근처일 때만 지운다(작은 목표를 향해 처음 한 걸음이 0.1보다 작아도 쌓여 가게)
      if (Math.abs(next) < 0.1 && Math.abs(target) < 0.1) delete st.press
      else st.press = next
    }
  }
}

/** 지금 부담감 단계(표시용) */
export function pressLevel(p: number | undefined): { label: string; tone: 'best' | 'good' | 'normal' | 'bad' | 'worst' } {
  const d = Math.trunc(p ?? 0)
  return d <= -2 ? { label: '홀가분', tone: 'best' } : d < 2 ? { label: '보통', tone: 'normal' } : d < 4 ? { label: '부담', tone: 'bad' } : { label: '큰 부담', tone: 'worst' }
}
