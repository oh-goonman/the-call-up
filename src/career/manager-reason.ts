import { rate3 } from '../util'
import { frontReason, type Fact, type FrontMove } from './front-reason'
import { hitWindow } from './form'
import { recentFacts } from './perf'
import type { GameEntry, World } from './world'

/**
 * 감독의 기용 변경(선발 제외, 타순·보직 변경) 통보의 근거 문단. 프런트 통보와 같은 방식: 결정과 확인되는 사실만 입력이고
 * 규칙과 LLM의 일치 여부는 입력이 아니다. 원인 접속어와 조건 약속은 쓰지 않는다.
 * 방향: 'down'은 선발에서 빠지거나 타순이 뒤로 가거나 불펜으로 가는 것, 'up'은 그 반대.
 */
type UsageMove = 'down' | 'up'

/** 오늘 기용 변경을 설명할 사실들 */
function usageFacts(world: World, entry: GameEntry): Fact[] {
  const id = world.me.playerId, p = world.players[id], st = world.status[id], out: Fact[] = []
  if (p.position === 'P') {
    const r = recentFacts(world)
    if (r) out.push({ key: 'form', text: r.text, side: r.tone > 0 ? 'up' : r.tone < 0 ? 'down' : 'both' })
  } else {
    const w = hitWindow(world, 10)
    if (w.ab >= 20) {
      const avg = w.h / w.ab
      out.push({ key: 'form', text: `최근 ${w.n}경기 타율 ${rate3(avg)}(${w.ab}타수 ${w.h}안타)입니다.`, side: avg < 0.22 ? 'down' : avg >= 0.28 ? 'up' : 'both' })
    }
    if (entry.vs) out.push({ key: 'vs', text: `상대 선발 ${entry.vs === 'L' ? '좌완' : '우완'}`, side: p.bats === 'S' ? 'both' : p.bats === entry.vs ? 'down' : 'up' })
  }
  const fat = Math.round(st.fatigue)
  if (fat >= 55) out.push({ key: 'fatigue', text: `피로 ${fat}`, side: 'down' })
  else if (fat <= 25) out.push({ key: 'fatigue', text: `피로 ${fat}`, side: 'up' })
  return out
}

/** 기용 변경의 근거 문단. 사실이 없으면 빈 문자열. backed면 결정 방향의 사실이 없을 때도 빈 문자열(반대 방향 사실만 붙지 않게) */
export function usageReason(world: World, entry: GameEntry, dir: UsageMove, backed = false): string {
  const move: FrontMove = dir === 'down' ? 'demote' : 'promote'
  return frontReason(usageFacts(world, entry), move, undefined, backed)
}
