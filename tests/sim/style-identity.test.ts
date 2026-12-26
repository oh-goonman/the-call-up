import { expect, test } from 'vitest'
import { generatePlayer } from '../../src/career/generate'
import type { PaResult } from '../../src/sim/pa'
import { resolvePaPitches } from '../../src/sim/pitch'
import { createRng } from '../../src/sim/rng'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../../src/sim/styles'
import type { BatterStyles, PitcherStyles, Player } from '../../src/sim/types'
import { indoor } from './fixtures'

// 능력치 50인 타자·투수에 1축만 바꿔(스타일의 능력치 보정·경기 배수·타구 분포를 모두 넣어) 투구 단위 엔진으로 돌린다
const N = 30000
const withAlloc = <T extends Record<string, number>>(r: T, a: Partial<Record<string, number>> = {}): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v + (a[k] ?? 0)])) as T
const batter = (s1: BatterStyles['s1']): Player => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }), bats: 'R',
  bat: withAlloc({ contact: 50, power: 50, eye: 50, speed: 50, fielding: 50, arm: 50 }, BATTER_STYLES.s1[s1].ratings), batStyles: { s1, s2: 'guess', s3: 'calm' }, dist: { ...BASE_DIST, ...BATTER_STYLES.s1[s1].dist } })
const pitcher = (s1: PitcherStyles['s1']): Player => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }), throws: 'R',
  pitch: withAlloc({ velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }, PITCHER_STYLES.s1[s1].ratings), pitchStyles: { s1, s2: 'contact', s3: 'calculated' }, dist: { ...BASE_DIST, ...PITCHER_STYLES.s1[s1].dist } })
function line(b: Player, p: Player) {
  const r = createRng(5), rs = Array.from({ length: N }, () => resolvePaPitches({ batter: b, pitcher: p, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }, r) as PaResult)
  const rate = (f: (x: PaResult) => boolean) => rs.filter(f).length / N
  const bip = rs.filter(x => x.bbType).length || 1
  return { k: rate(x => x.outcome === 'K'), bb: rate(x => x.outcome === 'BB'), hr: rate(x => x.outcome === 'HR'), d: rate(x => x.outcome === '2B'),
    gb: rs.filter(x => x.bbType === 'GB').length / bip, fb: rs.filter(x => x.bbType === 'FB' || x.bbType === 'PU').length / bip }
}

test('타자 1축은 성적 모양이 갈린다: 컨택형 삼진 최소, 장타형·거포 선구안 삼진·홈런 최다, 선구안형 볼넷 최다, 갭히터 2루타, 강한 땅볼·당겨치는 뜬공의 타구', () => {
  const P = pitcher('funky'), L = Object.fromEntries((['power', 'contact', 'eye', 'gap', 'slugEye', 'allround', 'hardGb', 'pullAir'] as const).map(s => [s, line(batter(s), P)]))
  const others = (s: string) => Object.entries(L).filter(([k]) => k !== s).map(([, v]) => v)
  expect(Math.min(...others('contact').map(x => x.k))).toBeGreaterThan(L.contact.k)
  for (const s of ['power', 'slugEye']) { expect(L[s].k).toBeGreaterThan(L.allround.k * 1.1); expect(L[s].hr).toBeGreaterThan(L.allround.hr) }
  expect(Math.max(...others('eye').map(x => x.bb))).toBeLessThan(L.eye.bb)
  expect(L.slugEye.bb).toBeGreaterThan(L.power.bb)
  expect(L.gap.d).toBeGreaterThan(L.allround.d)
  expect(Math.max(...others('hardGb').map(x => x.gb))).toBeLessThan(L.hardGb.gb)
  expect(L.hardGb.hr).toBeLessThan(L.allround.hr)
  expect(L.pullAir.fb).toBeGreaterThan(L.allround.fb); expect(L.pullAir.hr).toBeGreaterThan(L.allround.hr); expect(L.pullAir.k).toBeLessThan(L.power.k)
})

test('투수 1축도 갈린다: 닥터K 삼진 최다, 제구파 볼넷 최소, 땅볼형 땅볼 최다, 뜬공형 뜬공 최다', () => {
  const B = batter('allround'), L = Object.fromEntries((['power', 'command', 'funky', 'groundball', 'flyball', 'eater', 'doctorK'] as const).map(s => [s, line(B, pitcher(s))]))
  const others = (s: string) => Object.entries(L).filter(([k]) => k !== s).map(([, v]) => v)
  expect(Math.max(...others('doctorK').map(x => x.k))).toBeLessThan(L.doctorK.k)
  expect(Math.min(...others('command').map(x => x.bb))).toBeGreaterThan(L.command.bb)
  expect(Math.max(...others('groundball').map(x => x.gb))).toBeLessThan(L.groundball.gb)
  expect(Math.max(...others('flyball').map(x => x.fb))).toBeLessThanOrEqual(L.flyball.fb + 0.005)
})
