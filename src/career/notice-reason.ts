import { frontReason, type Fact, type Side } from './front-reason'
import { lineSummary, recentFacts, seasonFacts } from './perf'
import { OFFSEASON } from './rules'
import { campOf, majorRival } from './spring'
import { clubKey, type World } from './world'

/**
 * 올스타 선정, 시즌 평가, 캠프 명단 통보의 근거 문단. 프런트·감독 통보와 같은 방식(front-reason.ts):
 * 결정과 확인되는 사실만 입력이고 원인 접속어·조건 약속·내부 점수는 쓰지 않는다.
 */
const toneSide = (t: number): Side => (t > 0 ? 'up' : t < 0 ? 'down' : 'both')

/** 올스타 선정 통보의 근거: 올 시즌 기록, 출전 기준, 팬 인기 */
export function allStarReason(world: World): string {
  const me = world.me, isP = world.players[me.playerId].position === 'P'
  const facts: Fact[] = []
  const season = seasonFacts(world)
  if (season) facts.push({ key: 'season', text: season.text, side: 'up' })
  facts.push({ key: 'games', text: isP ? '투수는 8선발이나 20경기를 넘겨야 뽑힙니다.' : '타자는 150타석을 넘겨야 뽑힙니다.', side: 'both' })
  facts.push({ key: 'policy', text: '팬 인기도 선정에 반영됩니다.', side: 'both' })
  return frontReason(facts, 'promote')
}

/** 시즌 평가의 근거(중간은 최근 기록도): 평가 결과가 기대 이상이면 좋은 쪽 사실을, 이하이면 나쁜 쪽 사실을 먼저 말한다 */
export function reviewReason(world: World, when: 'mid' | 'end', score: number): string {
  const facts: Fact[] = []
  const recent = when === 'mid' ? recentFacts(world) : null, season = seasonFacts(world)
  if (recent) facts.push({ key: 'recent', text: recent.text, side: toneSide(recent.tone) })
  if (season) facts.push({ key: 'season', text: season.text, side: toneSide(season.tone) })
  const { w, l } = world.standings[clubKey(world.me.teamId, 'MLB')]
  if (w + l >= 30) facts.push({ key: 'team', text: `팀은 ${w}승 ${l}패입니다.`, side: 'both' })
  return frontReason(facts, score <= -1 ? 'demote' : 'promote')
}

/** 캠프 명단 통보의 근거: 어느 캠프로 가는지(결정)와 40인 여부, 지난 시즌 기록, 같은 자리 메이저 선수 */
export function campReason(world: World): string {
  const camp = campOf(world)
  if (!camp) return ''
  const me = world.me, isP = world.players[me.playerId].position === 'P'
  const facts: Fact[] = []
  const inForty = world.forty[me.teamId].includes(me.playerId)
  facts.push({ key: 'option', text: inForty ? '40인 명단에 들어 있습니다.' : '40인 명단에는 들지 않았습니다.', side: inForty ? 'up' : 'down' })
  const rows = world.recentYears?.find(a => a.year === world.year - 1)?.lines[me.playerId]
  const last = lineSummary(rows?.find(r => r.level === me.level)?.stat ?? rows?.at(-1)?.stat ?? world.lastStats?.[me.playerId], isP)
  if (last) facts.push({ key: 'season', text: `지난 시즌 ${last.text}입니다.`, side: toneSide(last.tone) })
  const rival = isP ? null : majorRival(world)
  if (rival) facts.push({ key: 'spot', text: `같은 자리의 메이저 선수는 ${rival.name}입니다.`, side: 'stay' })
  if (!inForty) facts.push({ key: 'games', text: `메이저 캠프 초청선수는 ${OFFSEASON.invitees}명입니다.`, side: 'both' })
  return frontReason(facts, camp === 'MLB' ? 'promote' : 'demote')
}
