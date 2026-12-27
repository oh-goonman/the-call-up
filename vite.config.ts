import { defineConfig } from 'vitest/config'

/** 시즌을 통째로 돌거나 경기를 수천 번 돌리는 시험: 평소(npm test)에는 빼고, 큰 변경을 푸시하기 전에 npm run test:slow로 돌린다 */
const SLOW = [
  'tests/career/world-golden.test.ts', 'tests/career/long-run.test.ts', 'tests/career/draft-season.test.ts', 'tests/career/fa-season.test.ts',
  'tests/career/my-fa.test.ts', 'tests/career/clauses-season.test.ts', 'tests/career/week-repeat.test.ts', 'tests/career/trade-package-guard.test.ts',
  'tests/career/archive-season.test.ts', 'tests/career/career.test.ts', 'tests/career/late-entry.test.ts', 'tests/career/gm-season.test.ts',
  'tests/career/talks-season.test.ts', 'tests/career/agenda.test.ts', 'tests/career/roster-season.test.ts', 'tests/career/roster-flow.test.ts',
  'tests/career/day-notices.test.ts', 'tests/career/day.test.ts', 'tests/career/allstar-day.test.ts', 'tests/save.test.ts',
  'tests/sim/style5-balance.test.ts', 'tests/sim/ratings.test.ts',
  // 한 파일에 1~2분(병렬 실행에서 시간 초과가 나기 쉽다)
  'tests/career/npc-integration.test.ts', 'tests/career/single-position.test.ts', 'tests/career/requests.test.ts', 'tests/sim/bullpen-streak.test.ts',
  'tests/career/form.test.ts', 'tests/career/choices.test.ts',
]
/** 하나에 15분이 넘는 밸런스 시험: 같은 측정을 실험실(npm run lab -- styles·armslot)이 훨씬 빨리 한다 */
const BALANCE = ['tests/sim/style-new-balance.test.ts', 'tests/sim/arm-slot.test.ts']

export default defineConfig({
  test: {
    globals: true,
    testTimeout: 120_000, // 월드 생성·시즌 시뮬레이션 테스트가 많아 병렬 부하에서 5초를 넘길 수 있다
    projects: [
      { extends: true, test: { name: 'fast', include: ['tests/**/*.test.ts'], exclude: [...SLOW, ...BALANCE] } },
      { extends: true, test: { name: 'slow', include: SLOW } },
      { extends: true, test: { name: 'balance', include: BALANCE } },
    ],
  },
})
