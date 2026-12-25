import { expect, it } from 'vitest'
import { computeFieldK } from '../../src/sim/physics/field'
import { computeExtraK, computeGroundK } from '../../src/sim/physics/running'
import { EXTRA_K_TABLE, FIELD_K_TABLE, GROUND_K_TABLE } from '../../src/sim/physics/tables'

/** 물리 상수를 바꾸면 이 표도 다시 만들어야 한다: GEN_TABLES=1 로 이 시험을 돌리면 tables.ts를 새로 쓴다 */
it('미리 계산한 정규화 표가 지금 모델의 계산과 같다', async () => {
  const field = computeFieldK(), extra = computeExtraK(), ground = computeGroundK()
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
  if (env.GEN_TABLES) {
    const fsName = 'node:fs', { writeFileSync } = await import(/* @vite-ignore */ fsName) as { writeFileSync: (p: string, s: string) => void }
    const r = (x: number) => Math.round(x * 1e6) / 1e6
    const body = `/** 물리 엔진의 칸 정규화 표(자동 생성: tests/sim/physics-tables.test.ts, GEN_TABLES=1). 직접 고치지 않는다 */\n`
      + `export const FIELD_K_TABLE: Record<string, number> = ${JSON.stringify(Object.fromEntries(Object.entries(field).map(([k, v]) => [k, r(v)])))}\n`
      + `export const EXTRA_K_TABLE: Record<string, { kx: number; kt: number }> = ${JSON.stringify(Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { kx: r(v.kx), kt: r(v.kt) }])))}\n`
      + `export const GROUND_K_TABLE: { dp: number; adv3: number; adv2: number } = ${JSON.stringify({ dp: r(ground.dp), adv3: r(ground.adv3), adv2: r(ground.adv2) })}\n`
    writeFileSync('src/sim/physics/tables.ts', body)
    return
  }
  for (const [k, v] of Object.entries(field)) expect(FIELD_K_TABLE[k], k).toBeCloseTo(v, 5)
  for (const [k, v] of Object.entries(extra)) { expect(EXTRA_K_TABLE[k].kx, k).toBeCloseTo(v.kx, 5); expect(EXTRA_K_TABLE[k].kt, k).toBeCloseTo(v.kt, 5) }
  expect(GROUND_K_TABLE.dp).toBeCloseTo(ground.dp, 5); expect(GROUND_K_TABLE.adv3).toBeCloseTo(ground.adv3, 5); expect(GROUND_K_TABLE.adv2).toBeCloseTo(ground.adv2, 5)
})
