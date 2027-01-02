import { BODY, batterLegs, bodyOf, runOf } from '../../src/sim/body'
import { AVG_MAN, groundPlay, outChance, setupTime, ALIGN_XY, type Man } from '../../src/sim/physics/field'
import { RUN, runTime, stealSafe } from '../../src/sim/physics/running'

const body = (heightCm: number, weightKg: number, id = 'x') => bodyOf({ id, heightCm, weightKg })

test('평균 키·몸무게면 닿는 거리와 달리기의 차이는 팔·다리 길이 개인차만큼이다', () => {
  const b = body(BODY.height, BODY.weight)
  expect(b.lag).toBe(0)
  expect(Math.abs(b.stride)).toBeLessThan(0.02)
  expect(Math.abs(b.pace)).toBeLessThan(0.004)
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
test('긴 다리는 1루까지는 늦고 2루부터는 빠르다', () => {
  const long = runOf({ id: 'x', heightCm: 200, weightKg: 88 }), time = (n: number, b: { lag: number; pace: number }) => runTime(50, n, RUN.accel + b.lag, b.pace)
  const none = { lag: 0, pace: 0 }
  expect(time(1, long)).toBeGreaterThan(time(1, none))
  expect(time(2, long)).toBeLessThan(time(2, none))
})
test('무거운 주자는 베이스를 돌 때만 더 늦는다', () => {
  const heavy = runOf({ id: 'x', heightCm: 185, weightKg: 110 })
  expect(runTime(50, 1, 0, 0, heavy.turn)).toBe(runTime(50, 1, 0))
  expect(runTime(50, 3, 0, 0, heavy.turn) - runTime(50, 3, 0)).toBeCloseTo(2 * heavy.turn)
})
test('달려온 반대쪽으로 던지거나 몸을 던져 잡으면 송구가 늦어지고, 수비가 좋으면 덜 늦는다', () => {
  const start: [number, number] = [0, 0], at: [number, number] = [20, 0]
  expect(setupTime(AVG_MAN, start, at, [40, 0])).toBe(0)
  expect(setupTime(AVG_MAN, start, at, [0, 0])).toBeGreaterThan(0)
  expect(setupTime(AVG_MAN, start, at, [40, 0], 1)).toBeGreaterThan(0)
  expect(setupTime({ ...AVG_MAN, fielding: 70 }, start, at, [0, 0])).toBeLessThan(setupTime({ ...AVG_MAN, fielding: 30 }, start, at, [0, 0]))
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
  // 다리 길이까지 든 실제 체형으로도 키 큰 야수가 더 닿는다
  const ss = (h: number) => groundPlay({ ...AVG_MAN, ...body(h, BODY.weight) }, ALIGN_XY.SS, ground, 50).out
  expect(ss(200)).toBeGreaterThan(ss(170))
  expect(stealSafe(0, 50, AVG_MAN, 50, { lag: 0.06 })).toBeLessThan(stealSafe(0, 50, AVG_MAN, 50))
})
