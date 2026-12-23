import { gmMargins } from '../../src/career/gm-ai'
import { ruleDecisions } from '../../src/career/decisions'
import { FRONT_MOVE, type MoveParams } from '../../src/career/front-move'
import { styleWeights } from '../../src/career/staff'
import { overall } from '../../src/career/overall'
import { LEVEL_MEAN } from '../../src/career/generate'
import { GM_DFA_MARGIN, GM_SWAP_MARGIN } from '../../src/career/rules'
import type { FrontStyle } from '../../src/career/staff'
import { newWorld } from './fixtures'

const STYLES = Object.keys(FRONT_MOVE) as FrontStyle[]
const mean = (k: keyof MoveParams) => { const w = styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0); return STYLES.reduce((s, st) => s + FRONT_MOVE[st][k] * w[st], 0) / total }

test('성향별 기준값은 구단 분포로 가중 평균하면 기준(곱은 1, 더하기는 0)과 같다', () => {
  for (const k of ['swap', 'dfa', 'games', 'mlb', 'idle'] as const) expect(mean(k), k).toBeCloseTo(1, 6)
  for (const k of ['promote', 'patience'] as const) expect(mean(k), k).toBeCloseTo(0, 6)
})

test('윈나우형은 빨리 올리고 전통형은 느리며, 리빌딩형은 부진해도 오래 기다린다', () => {
  expect(FRONT_MOVE.winNow.swap).toBeLessThan(FRONT_MOVE.traditional.swap)
  expect(FRONT_MOVE.winNow.games).toBeLessThan(FRONT_MOVE.traditional.games)
  expect(FRONT_MOVE.rebuild.dfa).toBeGreaterThan(FRONT_MOVE.winNow.dfa)
  expect(FRONT_MOVE.rebuild.patience).toBeGreaterThan(FRONT_MOVE.winNow.patience)
  expect(FRONT_MOVE.smallMarket.protect).toBe(1)
})

test('AI 구단의 콜업·DFA 마진은 프런트 성향 배수를 따른다', () => {
  const w = newWorld(1), team = 'LAD'
  w.fronts = { [team]: { style: 'winNow', since: w.year } }
  expect(gmMargins(w, team)).toEqual({ swap: GM_SWAP_MARGIN * FRONT_MOVE.winNow.swap, dfa: GM_DFA_MARGIN * FRONT_MOVE.winNow.dfa, protect: 0 })
  w.fronts[team] = { style: 'traditional', since: w.year }
  expect(gmMargins(w, team).swap).toBeGreaterThan(GM_SWAP_MARGIN)
})

test('내 선수의 승격·강등 판단: 기준 경계에서 프런트 성향이 결과를 바꾼다', async () => {
  const w = newWorld(1), p = w.players[w.me.playerId], base = overall(p)
  const ctx = (level: 'AA' | 'AAA', score: number, move?: { promote: number; patience: number }) =>
    ({ player: p, level, perfBonus: score - base, age: 28, canTrade: false, move })
  // 승격 문턱(다음 레벨 평균 - 2)보다 0.5 모자란 점수: 기본은 유지, 문턱을 1 낮추면 승격
  const upScore = LEVEL_MEAN.MLB - 2.5
  expect((await ruleDecisions.front(ctx('AAA', upScore))).move).toBe('hold')
  expect((await ruleDecisions.front(ctx('AAA', upScore, { promote: 1, patience: 0 }))).move).toBe('promote')
  // 강등 기준(현 레벨 평균 - 인내 8)보다 0.5 모자란 점수: 기본은 강등, 인내가 1 늘면 유지
  const downScore = LEVEL_MEAN.AA - 8.5
  expect((await ruleDecisions.front(ctx('AA', downScore))).move).toBe('demote')
  expect((await ruleDecisions.front(ctx('AA', downScore, { promote: 0, patience: 1 }))).move).toBe('hold')
})
