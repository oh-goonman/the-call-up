import { npcOf, type NpcRole } from '../npc/state'
import { clubLog } from './form'
import { levelPerfBonus } from './perf'
import { RATING_KO } from './decisions'
import { weakestRatings } from './training'
import type { World } from './world'

type Speaker = 'manager' | 'coach' | 'front'

/** 신뢰도 구간별 첫 문장(낮은 쪽부터: 30 미만, 45 미만, 60 미만, 75 미만, 그 이상) */
const TRUST: Record<Speaker, string[]> = {
  manager: ['솔직히 지금은 믿고 맡기기 어렵습니다.', '아직 확신이 서지 않는 선수입니다.', '특별히 좋지도 나쁘지도 않게 보고 있습니다.', '믿음이 가는 선수입니다.', '제 팀의 중심이라고 생각합니다.'],
  coach: ['제 말이 잘 전해지지 않는 것 같아 답답합니다.', '훈련을 대하는 태도를 더 지켜봐야겠습니다.', '무난하게 따라오고 있습니다.', '배우려는 자세가 좋습니다.', '가르치는 보람이 있는 선수입니다.'],
  front: ['구단의 장기 계획에서는 뒤로 밀려 있습니다.', '평가를 보류하고 있습니다.', '지금 정도의 기대를 유지합니다.', '구단이 눈여겨보는 선수입니다.', '우리가 꼭 붙잡아야 할 자원입니다.'],
}
const band = (trust: number): number => [30, 45, 60, 75].filter(x => trust >= x).length

/** 감독: 최근 10경기에서 얼마나 썼는가 */
function usage(world: World): string {
  const log = clubLog(world).slice(-10)
  if (!log.length) return '아직 판단할 만큼 경기를 지켜보지 못했습니다.'
  const share = (ok: (e: (typeof log)[number]) => boolean) => log.filter(ok).length / log.length
  if (world.players[world.me.playerId].position === 'P') {
    if (log.some(e => e.role === 'SP')) return '선발 자리를 맡기고 있습니다.'
    return share(e => e.played) >= 0.3 ? '불펜에서 자주 부르고 있습니다.' : '등판 기회를 많이 주지 못하고 있습니다.'
  }
  const starts = share(e => e.started)
  return starts >= 0.8 ? '라인업을 짤 때 가장 먼저 이름을 적습니다.' : starts >= 0.4 ? '상황을 보며 번갈아 쓰고 있습니다.' : '지금은 벤치에서 기회를 기다려야 합니다.'
}

/** 코치: 몸 상태가 먼저, 괜찮으면 가장 약한 능력치 */
function training(world: World): string {
  const id = world.me.playerId, st = world.status[id]
  if (st.injury) return '지금은 회복이 먼저입니다.'
  if (st.fatigue >= 70) return '몸이 많이 지쳐 보입니다. 쉬어 가야 합니다.'
  return `다음 과제는 ${RATING_KO[weakestRatings(world.players[id])[0]]}입니다.`
}

/** 프런트: 올 시즌 성적(−4~4, 표본이 작으면 0) */
function outlook(world: World): string {
  if (world.me.freeAgent) return '계약이 끝난 선수라 지금은 드릴 말씀이 없습니다.'
  const score = levelPerfBonus(world, world.me.playerId)
  if (score >= 2) return world.me.level === 'MLB' ? '성적은 몸값 이상을 해 주고 있습니다.' : '성적만 보면 위 레벨에서도 통할 수 있다고 봅니다.'
  if (score <= -2) return '지금 성적이 이어지면 자리를 장담하기 어렵습니다.'
  return '성적은 지금 레벨에서 더 지켜보려 합니다.'
}

const DETAIL: Record<Speaker, (world: World) => string> = { manager: usage, coach: training, front: outlook }

/** 감독·코치·프런트가 지금 내 선수를 보는 생각. 다른 역할은 null */
export function opinionOf(world: World, role: NpcRole): string | null {
  if (role !== 'manager' && role !== 'coach' && role !== 'front') return null
  return `${TRUST[role][band(npcOf(world, role).trust)]} ${DETAIL[role](world)}`
}
