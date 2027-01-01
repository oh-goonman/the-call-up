/** 선수의 한 해 가운데 성적 밖의 것: 소속, 연봉, 수상, 부상. 시즌이 끝나면 지난 시즌 원본(Archive.notes)에 함께 남는다 */
import { AWARD_KO } from './awards'
import type { World } from './world'

export type YearNote = { team?: string; salaryK?: number; awards?: string[]; hurt?: number } // hurt: 다쳐서 빠진 일수

const note = (world: World, id: string): YearNote => (world.yearNotes ??= {})[id] ??= {}

export function addHurt(world: World, id: string, days: number): void {
  const n = note(world, id)
  n.hurt = (n.hurt ?? 0) + days
}

/** 개막 때 40인의 그해 연봉(시즌이 끝날 때는 이미 다음 계약으로 바뀌어 있다) */
export function noteSalaries(world: World): void {
  for (const ids of Object.values(world.forty)) for (const id of ids) {
    const c = world.status[id]?.contract
    if (c && !c.minor) note(world, id).salaryK = c.salaryK
  }
}

/** 시즌을 닫을 때: 개막 소속과 올해의 수상을 더해 돌려주고 올해 것은 비운다 */
export function closeNotes(world: World): Record<string, YearNote> {
  for (const [id, team] of Object.entries(world.openingTeam ?? {})) note(world, id).team ??= team
  const give = (id: string | undefined, name: string) => { if (id) (note(world, id).awards ??= []).push(name) }
  for (const r of world.lastAwards ?? []) {
    if (r.year !== world.year) continue
    give(r.mvp, AWARD_KO.mvp); give(r.cyYoung, AWARD_KO.cyYoung); give(r.roy, AWARD_KO.roy); give(r.reliever, AWARD_KO.reliever); give(r.comeback, AWARD_KO.comeback)
    for (const id of Object.values(r.goldGlove)) give(id, AWARD_KO.goldGlove)
    for (const id of Object.values(r.silverSlugger)) give(id, AWARD_KO.silverSlugger)
  }
  for (const id of Object.values(world.allStars ?? {}).flat()) give(id, ALL_STAR)
  const out = world.yearNotes ?? {}
  delete world.yearNotes
  return out
}

export const ALL_STAR = '올스타'
