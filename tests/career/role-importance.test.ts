import { marketValue } from '../../src/career/market'
import { refreshPen } from '../../src/career/pen'
import { evalBonus, levelPerfBonus, perfBonus, roleWeight } from '../../src/career/perf'
import { tickPressure } from '../../src/career/pressure'
import { PEN } from '../../src/career/rules'
import { clubKey, emptyStat, type PenRole, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const mlbPen = () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30
  refreshPen(w)
  const key = clubKey(TEAM(w), 'MLB'), roles = w.pen![key].roles
  const of = (r: PenRole) => Object.keys(roles).find(id => roles[id] === r)!
  /** 부담감·보직 가산이 없는 평범한 보직의 투수 n명(불펜 구성에 따라 중간계투가 없을 수 있다) */
  const plain = (n: number) => Object.keys(roles).filter(id => ['middle', 'chase', 'swing'].includes(roles[id])).slice(0, n)
  return { w, key, roles, of, plain }
}
const TEAM = (w: World) => w.me.teamId
/** 같은 성적을 준다(시즌 표본을 채운다) */
const line = (w: World, id: string, good: boolean) => {
  const s = emptyStat(); s.g = 40
  Object.assign(s.pitch, good ? { outs: 150, bf: 190, h: 30, r: 8, bb: 10, hr: 2, k: 70 } : { outs: 150, bf: 230, h: 60, r: 40, bb: 30, hr: 10, k: 30 })
  w.stats[id] = s
}

test('보직 중요도: 같은 성적이라도 클로저는 크게, 패전조·롱릴리프는 작게 본다(좋든 나쁘든)', () => {
  const { w, of } = mlbPen()
  const closer = of('closer'), long = of('long')
  for (const good of [true, false]) {
    line(w, closer, good); line(w, long, good)
    expect(perfBonus(w, closer)).toBeCloseTo(perfBonus(w, long), 6) // 성적 점수 자체는 같다
    const c = levelPerfBonus(w, closer), l = levelPerfBonus(w, long)
    expect(Math.abs(c)).toBeGreaterThan(Math.abs(l))
    expect(c).toBeCloseTo(perfBonus(w, closer) * PEN.weight.closer, 6)
    expect(evalBonus(w, closer)).toBeCloseTo(evalBonus(w, closer, 'MLB'), 6)
  }
  expect(roleWeight(w, closer, 'AAA')).toBe(1) // 다른 레벨과 견줄 때는 붙이지 않는다
})

test('연봉 평가: 세이브를 쌓은 구원 투수는 같은 능력·성적의 중간계투보다 비싸다(FA여도)', () => {
  const { w, roles, plain } = mlbPen()
  const [a, b] = plain(2)
  roles[a] = 'middle'; roles[b] = 'middle'
  w.players[b] = { ...w.players[b], pitch: { ...w.players[a].pitch! }, bat: { ...w.players[a].bat }, age: w.players[a].age }
  line(w, a, true); line(w, b, true)
  const base = marketValue(w, a)
  w.stats[b].pitch.sv = 25
  expect(marketValue(w, b)).toBeGreaterThan(base)
  // 보직표에서 빠져도(FA) 세이브 기록으로 본다
  for (const k of Object.keys(w.clubs)) w.clubs[k as keyof typeof w.clubs] = w.clubs[k as keyof typeof w.clubs].filter(id => id !== b)
  expect(marketValue(w, b)).toBeGreaterThan(base)
})

test('부담감: 같은 투수라도 클로저를 맡으면 중간계투일 때보다 부담이 더 쌓인다', () => {
  const a = mlbPen(), b = mlbPen()
  const closer = a.of('closer'), [middle] = a.plain(1)
  a.roles[middle] = 'middle'
  b.roles[closer] = 'middle'; b.roles[middle] = 'closer' // 같은 두 투수의 보직만 바꾼다
  for (let i = 0; i < 40; i++) { tickPressure(a.w); tickPressure(b.w) }
  expect(a.w.status[closer].press ?? 0).toBeGreaterThan((b.w.status[closer].press ?? 0) + 0.5)
  expect(b.w.status[middle].press ?? 0).toBeGreaterThan((a.w.status[middle].press ?? 0) + 0.5)
})
