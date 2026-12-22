import { idle } from '../../src/career/offseason'
import { merit } from '../../src/career/perf'
import { refreshPen } from '../../src/career/pen'
import { PEN } from '../../src/career/rules'
import { clubKey, emptyStat, type PenRole } from '../../src/career/world'
import { newWorld } from './fixtures'
import { FRONT_MOVE } from '../../src/career/front-move'
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 }) // 프런트 성향과 무관한 시험

test('성적이 있는 불펜 투수의 평가에는 보직 가치가 붙고, 다른 레벨과 견줄 때는 붙지 않는다', () => {
  const w = newWorld(1), key = clubKey(w.me.teamId, 'MLB')
  refreshPen(w)
  const id = Object.keys(w.pen![key].roles).find(x => x !== w.me.playerId)!
  w.stats[id] = emptyStat()
  const at = (r: PenRole, as?: 'MLB' | 'AAA') => { w.pen![key].roles[id] = r; return merit(w, id, as) }
  expect(at('closer') - at('mopup')).toBeCloseTo(PEN.value.closer - PEN.value.mopup)
  expect(at('closer', 'AAA')).toBeCloseTo(at('mopup', 'AAA')) // 위 레벨 자리와 견주면 보직은 보지 않는다
})

test('등판이 드문 보직은 거의 못 뛴다는 판정을 더 오래 본 뒤에 한다', () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.me.level = 'MLB'; w.phase = 'season'; w.dayIndex = 40
  refreshPen(w)
  const club = clubKey(w.me.teamId, 'MLB'), roles = w.pen![club].roles
  w.me.log = Array.from({ length: 16 }, (_, d) => ({ y: w.year, d, club, played: false, started: false, slot: null, role: null, bat: null, pitch: null }))
  roles[w.me.playerId] = 'middle'; expect(idle(w)).toBe(true) // 15경기 중 1경기 이하
  roles[w.me.playerId] = 'mopup'; expect(idle(w)).toBe(false) // 패전조는 30경기를 본다
})
