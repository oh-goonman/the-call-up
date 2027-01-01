import { BODY, batterLegs, bodyOf } from '../../src/sim/body'
import { AVG_MAN, groundPlay, outChance, ALIGN_XY, type Man } from '../../src/sim/physics/field'
import { stealSafe } from '../../src/sim/physics/running'

const body = (heightCm: number, weightKg: number, id = 'x') => bodyOf({ id, heightCm, weightKg })

test('평균 키·몸무게면 가속은 0이고, 닿는 거리의 차이는 팔 길이 개인차만큼이다', () => {
  const b = body(BODY.height, BODY.weight)
  expect(b.lag).toBe(0)
  expect(Math.abs(b.reach)).toBeLessThan(0.09)
})
test('키가 크면 더 닿고 무거우면 출발이 늦으며, 끝에서는 상한에 걸린다', () => {
  expect(body(200, 88).reach).toBeGreaterThan(body(170, 88).reach)
  expect(body(200, 88).up).toBeGreaterThan(body(170, 88).up)
  expect(body(185, 110).lag).toBeGreaterThan(body(185, 70).lag)
  // 팔 길이가 id마다 달라 여러 id로 본다
  const over = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap(id => [body(220, 170, id), body(150, 45, id)])
  for (const b of over) {
    expect(Math.abs(b.reach)).toBeLessThanOrEqual(BODY.reachMax)
    expect(Math.abs(b.up)).toBeLessThanOrEqual(BODY.upMax)
    expect(Math.abs(b.scoop)).toBeLessThanOrEqual(BODY.scoopMax)
  }
  expect([body(220, 170).lag, body(150, 45).lag]).toEqual([BODY.lagMax, BODY.lagMin])
})
test('팔 길이는 id로 정해져 같은 선수는 늘 같고 선수마다 다르다', () => {
  expect(body(185, 88, 'a')).toEqual(body(185, 88, 'a'))
  expect(new Set(['a', 'b', 'c', 'd', 'e'].map(id => body(185, 88, id).reach)).size).toBeGreaterThan(1)
})
test('왼쪽 타석은 1루에 더 빨리 닿고, 양타는 투수 반대편에 선다', () => {
  const p = { id: 'x', heightCm: 185, weightKg: 88 }
  expect(batterLegs({ ...p, bats: 'L' }, { throws: 'R' }).side).toBe(BODY.left)
  expect(batterLegs({ ...p, bats: 'S' }, { throws: 'R' }).side).toBe(BODY.left)
  expect(batterLegs({ ...p, bats: 'S' }, { throws: 'L' }).side).toBe(BODY.right)
})
test('물리 판정에 반영된다: 땅볼 범위, 머리 위 라인드라이브, 타자의 1루, 도루', () => {
  const tall: Man = { ...AVG_MAN, reach: 0.5, up: 0.8 }, ground = { ev: 95, la: -8, sa: 36 }
  expect(groundPlay(tall, ALIGN_XY.SS, ground, 50).out).toBeGreaterThan(groundPlay(AVG_MAN, ALIGN_XY.SS, ground, 50).out)
  expect(groundPlay(AVG_MAN, ALIGN_XY.SS, ground, 50, { lag: 0, side: BODY.left }).out).toBeLessThan(groundPlay(AVG_MAN, ALIGN_XY.SS, ground, 50).out)
  // 125피트에서 내야수 머리를 조금 넘는 타구는 큰 유격수만 잡는다
  const liner = Array.from({ length: 200 }, (_, i) => ({ ev: 100, la: 8 + i * 0.05, sa: 28 }))
    .find(b => outChance(b, 'SS', { SS: tall }, 50, 400)! > outChance(b, 'SS', {}, 50, 400)! + 0.3)
  expect(liner).toBeDefined()
  expect(stealSafe(0, 50, AVG_MAN, 50, 0.06)).toBeLessThan(stealSafe(0, 50, AVG_MAN, 50))
})
