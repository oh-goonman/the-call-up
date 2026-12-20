import { describe, expect, it } from 'vitest'
import { TEAM_COLOR } from '../../src/ui/emblem'
import { NO_TEAM_COLOR, teamColor } from '../../src/ui/shell'
import type { World } from '../../src/career/world'

const world = (me: Partial<World['me']>) => ({ me: { teamId: 'SD', ...me } }) as World

describe('화면 강조색', () => {
  it('소속 구단 색을 쓰고, 소속이 없으면 남색을 쓴다', () => {
    expect(teamColor(world({}))).toBe(TEAM_COLOR.SD)
    expect(teamColor(world({ freeAgent: true }))).toBe(NO_TEAM_COLOR)
    expect(teamColor(world({ retired: true }))).toBe(NO_TEAM_COLOR)
    expect(teamColor(null)).toBe(NO_TEAM_COLOR)
  })
})
