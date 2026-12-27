import { defineConfig } from 'vitest/config'

/** 시즌을 통째로 돌거나 경기를 수천 번 돌리는 시험: 평소(npm test)에는 빼고, 큰 변경을 푸시하기 전에 npm run test:slow로 돌린다 */
const SLOW = [
  'tests/career/world-golden.test.ts',
  'tests/career/long-run.test.ts',
  'tests/career/draft-season.test.ts',
  'tests/career/fa-season.test.ts',
  'tests/career/clauses-season.test.ts',
  'tests/career/trade-package-guard.test.ts',
  'tests/career/archive-season.test.ts',
  'tests/career/career.test.ts',
  'tests/career/late-entry.test.ts',
  'tests/career/gm-season.test.ts',
  'tests/career/talks-season.test.ts',
  'tests/career/agenda.test.ts',
  'tests/career/roster-season.test.ts',
  'tests/career/roster-flow.test.ts',
  'tests/career/day.test.ts',
  'tests/save.test.ts',
  'tests/career/npc-integration.test.ts',
]

export default defineConfig({
  test: {
    globals: true,
    testTimeout: 120_000, // 월드 생성·시즌 시뮬레이션 테스트가 많아 병렬 부하에서 5초를 넘길 수 있다
    projects: [
      { extends: true, test: { name: 'fast', include: ['tests/**/*.test.ts'], exclude: [...SLOW] } },
      { extends: true, test: { name: 'slow', include: SLOW } },
    ],
  },
})
