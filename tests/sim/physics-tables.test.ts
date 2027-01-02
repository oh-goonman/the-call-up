import { expect, it } from 'vitest'
import { computeGroundK } from '../../src/sim/physics/running'
import { GROUND_K_TABLE } from '../../src/sim/physics/tables'

/** 물리 상수를 바꾸면 이 표도 다시 만들어야 한다: GEN_TABLES=1 로 이 시험을 돌리면 tables.ts를 새로 쓴다 */
it('미리 계산한 정규화 표가 지금 모델의 계산과 같다', async () => {
  const ground = computeGroundK()
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
  if (env.GEN_TABLES) {
    const fsName = 'node:fs', { writeFileSync } = await import(/* @vite-ignore */ fsName) as { writeFileSync: (p: string, s: string) => void }
    const r = (x: number) => Math.round(x * 1e6) / 1e6
    const body = `/** 물리 엔진의 칸 정규화 표(자동 생성: tests/sim/physics-tables.test.ts, GEN_TABLES=1). 직접 고치지 않는다 */\n`
      + `export const GROUND_K_TABLE: { dp: number; adv3: number; adv2: number } = ${JSON.stringify({ dp: r(ground.dp), adv3: r(ground.adv3), adv2: r(ground.adv2) })}\n`
    writeFileSync('src/sim/physics/tables.ts', body)
    return
  }
  expect(GROUND_K_TABLE.dp).toBeCloseTo(ground.dp, 5); expect(GROUND_K_TABLE.adv3).toBeCloseTo(ground.adv3, 5); expect(GROUND_K_TABLE.adv2).toBeCloseTo(ground.adv2, 5)
})
