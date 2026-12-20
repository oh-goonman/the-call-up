import { describe, expect, it } from 'vitest'
import { TEAM_ACCENT, TEAM_COLOR } from '../../src/ui/emblem'
import { NO_TEAM_COLOR, teamAccent, teamColor } from '../../src/ui/shell'
import type { World } from '../../src/career/world'
import { shownNumber } from '../../src/career/numbers'

const world = (me: Partial<World['me']>) => ({ me: { teamId: 'SD', ...me } }) as World

describe('내 등번호 표시', () => {
  const w = (me: Partial<World['me']>) => ({ me: { playerId: 'a', ...me }, status: { a: { number: 87 }, b: { number: 5 } } }) as unknown as World
  it('착용식 전이나 번호를 고르기 전에는 비운다', () => {
    expect(shownNumber(w({ debut: true }), 'a')).toBeUndefined()
    expect(shownNumber(w({ numberAsk: 'moved' }), 'a')).toBeUndefined()
    expect(shownNumber(w({ numberAsk: 'moved' }), 'b')).toBe(5)
    expect(shownNumber(w({}), 'a')).toBe(87)
  })
})

describe('화면 강조색', () => {
  it('모든 구단의 메인 색은 흰 글자가 읽히고 포인트 색이 있다', () => {
    const light = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
    expect(Object.entries(TEAM_COLOR).filter(([, c]) => 1.05 / (light(c) + 0.05) < 4.5)).toEqual([])
    expect(Object.keys(TEAM_ACCENT).sort()).toEqual(Object.keys(TEAM_COLOR).sort())
    expect(teamAccent(world({}))).toBe(TEAM_ACCENT.SD)
    expect(teamAccent(world({ freeAgent: true }))).toBe('#fff')
  })

  it('소속 구단 색을 쓰고, 소속이 없으면 남색을 쓴다', () => {
    expect(teamColor(world({}))).toBe(TEAM_COLOR.SD)
    expect(teamColor(world({ freeAgent: true }))).toBe(NO_TEAM_COLOR)
    expect(teamColor(world({ retired: true }))).toBe(NO_TEAM_COLOR)
    expect(teamColor(null)).toBe(NO_TEAM_COLOR)
  })
})
