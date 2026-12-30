import { batRole, type SlotCause } from './batting-order'
import { batMove } from './bat-role'
import { check } from './checks'
import { orderRole } from './job'
import { managerOf } from './staff'
import type { World } from './world'

/** 보직과 다른 타순에 선 날의 설명. held·slot은 타순 칸(0~8). 보직이 없거나 같은 보직 안이면 undefined */
export function slotReason(world: World, teamId: string, held: number, slot: number, { code, who }: SlotCause): string | undefined {
  if (held < 0 || batRole(held) === batRole(slot)) return undefined
  const { down } = batMove(batRole(held), batRole(slot), managerOf(world, teamId).style.order)
  const name = who ? world.players[who].name : ''
  const [mark, text]: ['✓' | '✕' | '·', string] = code === 'own' ? ['✕', '타격감이 떨어져 오늘만 타순을 내림']
    : code === 'cover' ? [down ? '·' : '✓', `부진한 ${name} 선수와 자리를 바꿈`]
    : code === 'return' ? ['·', '부상에서 돌아온 직후라 뒤쪽 타순에서 시작']
    : code === 'skid' ? ['·', '연패 중이라 감독이 상위 타선을 다시 짬']
    : code === 'vacant' ? [down ? '·' : '✓', `${name} 선수가 빠진 자리를 채움`]
    : code === 'request' ? [down ? '·' : '✓', '요청한 타순을 반영']
    : ['·', '오늘 나오는 선수에 맞춰 타순을 조정']
  // 뒤에 AI 감독·상대 선발 조정이 같은 보직 안에서 순서를 바꿀 수 있어 타순 번호는 적지 않는다
  return `보직은 ${orderRole(held + 1)}이지만 오늘은 다른 타순입니다.\n${check(mark, text)}`
}
