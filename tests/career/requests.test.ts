import { describe, expect, it } from 'vitest'
import { absDay } from '../../src/career/form'
import { onRecovery } from '../../src/career/medical'
import { ask, asksFor, linesOf, ruleLine, type RequestId } from '../../src/career/requests'
import { REQUEST_LINES } from '../../src/career/request-lines'
import { boostedKinds } from '../../src/career/training'
import type { World } from '../../src/career/world'
import { askNpc } from '../../src/npc/request-line'
import { npcOf, type NpcRole } from '../../src/npc/state'
import { withPenRole } from '../../src/career/lineup'
import type { GamePlan } from '../../src/sim/plan'
import { newWorld } from './fixtures'

const season = (): World => { const w = newWorld(1); w.phase = 'season'; w.dayIndex = 20; return w }
const trust = (w: World, role: NpcRole, v: number) => { npcOf(w, role).trust = v }
/** 날마다 굴림이 달라지므로, 원하는 결과가 나오는 날까지 하루씩 넘긴다 */
function tryDays(make: () => World, id: RequestId, want: boolean, arg?: Parameters<typeof ask>[2]) {
  for (let d = 20; d < 80; d++) { const w = make(); w.dayIndex = d; const r = ask(w, id, arg); if (r.ok === want) return { w, r } }
  throw new Error('원하는 결과가 안 나옵니다')
}
const hurtMe = (w: World, days = 10) => {
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: days, spec: { name: '염좌', severity: 'moderate', minDays: 5, maxDays: 20 } }
  ;(w.me.health ??= {}).injury = { total: days }
}

describe('면담 요청', () => {
  it('하루 휴식: 수락되면 다음 경기를 쉬고 피로가 줄며, 피로와 상관없이 요청할 수 있다', () => {
    const make = () => { const w = season(); trust(w, 'manager', 90); w.status[w.me.playerId].fatigue = 0; return w }
    expect(asksFor(make(), 'manager').find(a => a.id === 'mgr.rest')!.why).toBeNull()
    const { w } = tryDays(make, 'mgr.rest', true)
    expect(w.me.usage?.sit?.length).toBe(1)
  })
  it('거절되면 신뢰가 깎이고, 쿨다운 동안은 다시 할 수 없다', () => {
    const { w, r } = tryDays(() => { const w = season(); trust(w, 'manager', 25); return w }, 'mgr.rest', false)
    expect(r.key).toMatch(/^mgr\.rest\.no\./)
    expect(npcOf(w, 'manager').trust).toBeLessThan(25)
    expect(asksFor(w, 'manager').find(a => a.id === 'mgr.rest')!.why).toMatch(/뒤에 다시/)
    expect(() => ask(w, 'mgr.rest')).toThrow()
    w.dayIndex += 8
    expect(asksFor(w, 'manager').find(a => a.id === 'mgr.rest')!.why).toBeNull()
  })
  it('타자·선발·불펜에 따라 감독에게 하는 요청이 다르다', () => {
    const names = (w: World) => asksFor(w, 'manager').map(a => a.id)
    expect(names(season())).toEqual(['mgr.start', 'mgr.slot', 'mgr.slot', 'mgr.rest']) // 타순은 올리기·내리기
    const pitcher = (seed: number) => { const p = newWorld(seed, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }); p.phase = 'season'; return p }
    expect(names(pitcher(1))).toEqual([...Array(7).fill('mgr.role'), 'mgr.b2b', 'mgr.rest']) // 불펜: 지금 보직과 오프너를 뺀 일곱
    expect(names(pitcher(11))).toEqual(['mgr.rotation', 'mgr.rest']) // 선발
  })
  it('로테이션 변경: 수락되면 다음 팀 경기 5번을 거른다', () => {
    const { w } = tryDays(() => { const x = newWorld(11, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }); x.phase = 'season'; trust(x, 'manager', 95); x.status[x.me.playerId].fatigue = 90; return x }, 'mgr.rotation', true)
    expect(w.me.usage?.sit).toHaveLength(5)
  })
  it('타순 변경: 올리기와 내리기는 방향이 반대고, 내리기는 대체로 받아 준다', () => {
    const up = tryDays(() => { const x = season(); trust(x, 'manager', 95); x.status[x.me.playerId].fatigue = 0; return x }, 'mgr.slot', true, 'up')
    expect(up.w.me.usage?.order?.delta).toBeLessThan(0)
    const down = tryDays(() => season(), 'mgr.slot', true, 'down')
    expect(down.w.me.usage?.order?.delta).toBeGreaterThan(0)
    expect(down.r.key).toBe('mgr.slot.yes.down')
  })
  it('불펜 보직 변경: 수락되면 그 보직을 맡고, 모든 결과에 대사가 있다', () => {
    const rp = () => { const x = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }); x.phase = 'season'; x.dayIndex = 20; return x }
    const w0 = rp()
    const roles = asksFor(w0, 'manager').filter(a => a.id === 'mgr.role')
    expect(roles.length).toBe(7) // 시드 1의 투수는 불펜이고, 지금 보직과 오프너를 뺀 일곱을 고를 수 있다
    for (const a of roles) for (const t of [10, 95]) for (let d = 20; d < 50; d++) {
      const x = rp(); x.dayIndex = d; trust(x, 'manager', t)
      expect(linesOf(ask(x, 'mgr.role', a.arg)), `${a.arg}`).toBeDefined()
    }
    const { w } = tryDays(() => { const x = rp(); trust(x, 'manager', 95); return x }, 'mgr.role', true, 'long')
    expect(w.me.usage?.bullpen?.role).toBe('long')
  })
  it('withPenRole: 내 투수를 원하는 보직에 넣고 다른 목록에서는 뺀다', () => {
    const plan = { closerId: 'a', setupIds: ['b', 'c'], longReliefIds: ['d'] } as GamePlan, rel = ['a', 'b', 'c', 'd', 'me']
    expect(withPenRole(plan, 'me', 'closer', rel)).toMatchObject({ closerId: 'me', setupIds: ['a', 'b'], longReliefIds: ['d'] })
    expect(withPenRole(plan, 'me', 'setup', rel)).toMatchObject({ closerId: 'a', setupIds: ['me', 'b'] })
    expect(withPenRole(plan, 'me', 'long', rel)).toMatchObject({ longReliefIds: ['me', 'd'] })
    expect(withPenRole({ ...plan, closerId: 'me', setupIds: ['b'] } as GamePlan, 'me', 'middle', rel)).toMatchObject({ closerId: 'a', setupIds: ['b'] })
    expect(withPenRole(plan, 'me', 'swing', rel)).toMatchObject({ longReliefIds: ['me', 'd'] })
    const roled = { ...plan, closerId: 'me', roles: { me: 'closer', a: 'setup', b: 'setup' } } as GamePlan
    expect(withPenRole(roled, 'me', 'mopup', rel).roles).toMatchObject({ me: 'mopup', a: 'closer' }) // 마무리를 내놓으면 다음 투수가 맡는다
    expect(withPenRole(plan, 'me', 'closer', ['a', 'b'])).toBe(plan) // 불펜 명단에 없으면 그대로
  })
  it('시즌이 아니면 감독 요청은 못 한다', () => {
    const w = newWorld(1); w.phase = 'offseason'
    for (const a of asksFor(w, 'manager')) expect(a.why).toBe('시즌 중에만 할 수 있습니다')
  })
  it('집중 훈련: 훈련 일정과 같은 유형만 고르고, 수락되면 그 훈련의 능력치에 배율이 붙는다', () => {
    const w0 = season()
    const kinds = asksFor(w0, 'coach').map(a => a.arg)
    expect(kinds).toEqual(['batting', 'fielding', 'conditioning', 'allround']) // 야수: 투구 없음, 휴식 없음
    const { w } = tryDays(() => { const x = season(); trust(x, 'coach', 90); return x }, 'coach.focus', true, 'batting')
    expect(boostedKinds(w)).toContain('batting')
    expect(boostedKinds(w)).not.toContain('conditioning')
    expect(asksFor(w, 'coach').find(a => a.arg === 'batting')!.why).toMatch(/이미/)
  })
  it('트레이드 요청: 까닭이 없으면 거절하고, 요청 중이면 남은 일수를 보여 준다', () => {
    const w = season()
    const r = ask(w, 'front.trade')
    expect(r.ok).toBe(false)
    expect(r.key).toBe('front.trade.no.noReason')
    expect(w.me.tradeRequest).toBeUndefined() // 바로 이적하지 않고 요청 상태도 만들지 않는다
    const v = season(); v.me.tradeRequest = { club: 'x' as never, until: absDay(v) + 12 }
    expect(asksFor(v, 'front').find(a => a.id === 'front.trade')!.why).toBe('이적 요청 중 · 남은 12일')
  })
  it('복귀 미루기: 일수가 늘고 적응 기간이 짧아지며 복귀 뒤 위험이 낮아진다. 앞당기기와 같이 쓸 수 없다', () => {
    const { w } = tryDays(() => { const x = season(); hurtMe(x); trust(x, 'medical', 90); return x }, 'med.delay', true)
    const inj = w.status[w.me.playerId].injury!
    expect(inj.daysLeft).toBe(13) // ceil(10 × 1.25)
    expect(w.me.health!.injury).toMatchObject({ delayed: true, slow: true })
    expect(asksFor(w, 'medical').find(a => a.id === 'med.rush')!.why).toMatch(/이미/)
    onRecovery(w)
    expect(w.me.health!.risk![0].mult).toBeLessThan(1)
  })
  it('복귀 앞당기기·미루기는 부상 중에만 되고, 관리 프로그램은 부상 중에 안 된다', () => {
    const w = season()
    const by = (id: string) => asksFor(w, 'medical').find(a => a.id === id)!.why
    expect(by('med.rush')).toBe('부상 중에만 할 수 있습니다')
    expect(by('med.program')).toBeNull()
    hurtMe(w)
    expect(by('med.rush')).toBeNull()
    expect(by('med.program')).toBe('부상 중에는 할 수 없습니다')
  })
})

describe('면담 대사', () => {
  it('모든 결과에 템플릿이 8개 이상 있고 서로 겹치지 않는다', () => {
    for (const [key, list] of Object.entries(REQUEST_LINES)) { expect(list.length, key).toBeGreaterThanOrEqual(8); expect(new Set(list).size, key).toBe(list.length) }
  })
  it('요청이 만들 수 있는 모든 결과 키에 템플릿이 있다', () => {
    const w = season(); hurtMe(w)
    for (const [id, role] of [['mgr.start', 'manager'], ['mgr.slot', 'manager'], ['mgr.rest', 'manager'], ['front.extend', 'front'], ['med.rush', 'medical'], ['med.delay', 'medical'], ['med.program', 'medical']] as const) {
      for (const trustV of [10, 90]) for (let d = 20; d < 60; d++) {
        const x = season(); x.dayIndex = d; trust(x, role, trustV); x.status[x.me.playerId].fatigue = trustV
        if (id.startsWith('med.') && id !== 'med.program') hurtMe(x)
        if (asksFor(x, role).find(a => a.id === id)!.why) continue
        const arg = id === 'mgr.slot' ? 'up' : undefined
        expect(linesOf(ask(x, id, arg)), id).toBeDefined()
      }
    }
  })
  it('규칙으로 고를 때 같은 날 같은 결과는 같은 문장이고, 신뢰가 높을수록 앞쪽(따뜻한) 문장을 쓴다', () => {
    const w = season(); trust(w, 'manager', 95)
    const r = { id: 'mgr.rest', role: 'manager', label: '', ok: true, key: 'mgr.rest.yes.ok', effect: '' } as const
    const warm = ruleLine(w, r)
    expect(ruleLine(w, r)).toBe(warm)
    trust(w, 'manager', 5)
    const list = REQUEST_LINES[r.key]
    expect(list.indexOf(ruleLine(w, r))).toBeGreaterThan(list.indexOf(warm))
  })
  it('LLM이 번호를 고르면 그 문장, 고르지 못하면 규칙 문장을 쓴다', async () => {
    const make = () => { const w = season(); trust(w, 'manager', 90); return w }
    const pickRouter = { ask: async () => ({ index: 3 }), ping: async () => null } as never
    const failRouter = { ask: async () => null, ping: async () => null } as never
    const got = await askNpc(make(), pickRouter, 'mgr.rest')
    expect(Object.values(REQUEST_LINES).some(l => l[3] === got.line)).toBe(true) // 네 번째 후보
    const b = make(); const fb = await askNpc(b, failRouter, 'mgr.rest')
    expect(Object.values(REQUEST_LINES).some(l => l.includes(fb.line))).toBe(true)
  })
})

describe('거절 이유는 실제 판단 근거를 따른다', () => {
  /** 같은 자리 경쟁자(야수 전체)의 타격·수비를 v로 맞추고 반복해서 요청한다 */
  const results = (id: 'mgr.start' | 'mgr.slot', v: number) => {
    const out: { ok: boolean; key: string }[] = []
    for (let d = 20; d < 120; d++) {
      const w = season(); w.dayIndex = d; trust(w, 'manager', 90)
      for (const q of w.clubs[`${w.me.teamId}:${w.me.level}`]) if (q !== w.me.playerId && w.players[q].position !== 'P') for (const k of Object.keys(w.players[q].bat)) (w.players[q].bat as unknown as Record<string, number>)[k] = v
      if (asksFor(w, 'manager').find(a => a.id === id)!.why) continue
      out.push(ask(w, id, id === 'mgr.slot' ? 'up' : undefined))
    }
    return out
  }
  for (const id of ['mgr.start', 'mgr.slot'] as const) it(`${id}: 경쟁자가 나을 때만 경쟁자 탓을 하고, 그만큼 덜 받아 준다`, () => {
    const weak = results(id, 20), strong = results(id, 80)
    expect(weak.some(r => r.key.endsWith('.depth'))).toBe(false)
    expect(strong.some(r => r.key.endsWith('.depth'))).toBe(true)
    expect(strong.filter(r => r.ok).length).toBeLessThan(weak.filter(r => r.ok).length)
  })
  const extend = (make: (w: World) => void) => {
    const keys: string[] = []
    for (let d = 20; d < 120; d++) {
      const w = season(); w.dayIndex = d; trust(w, 'front', 60)
      w.status[w.me.playerId].mlbDays = 172 * 4
      w.status[w.me.playerId].contract = { salaryK: 1000, yearsLeft: 1 }
      make(w)
      keys.push(ask(w, 'front.extend').key)
    }
    return keys
  }
  it('연장 문의: 예산·나이 탓은 실제로 모자라거나 많을 때만', () => {
    const rich = extend(w => { w.cash = { [w.me.teamId]: 10_000_000 } })
    expect(rich.some(k => /\.no\.(budget|age)$/.test(k))).toBe(false)
    const poor = extend(w => { w.cash = { [w.me.teamId]: -10_000_000 }; w.players[w.me.playerId].bat = { contact: 70, power: 70, eye: 70, speed: 70, fielding: 70, arm: 70 } })
    expect(poor.some(k => k.endsWith('.no.budget'))).toBe(true)
    const old = extend(w => { w.cash = { [w.me.teamId]: 10_000_000 }; w.players[w.me.playerId].age = 38 })
    expect(old.some(k => k.endsWith('.no.age'))).toBe(true)
    expect(old.filter(k => k.includes('.yes.')).length).toBeLessThan(rich.filter(k => k.includes('.yes.')).length)
  })
})
