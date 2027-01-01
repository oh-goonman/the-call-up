import { frontReason, type Fact, type Side } from './front-reason'
import { factors, frontView, lineSummary, recentFacts, seasonFacts } from './perf'
import { OFFSEASON } from './rules'
import { campOf, majorRival } from './spring'
import { clubKey, type World } from './world'

/**
 * 올스타 선정, 시즌 평가, 캠프 명단 통보의 근거 문단. 프런트·감독 통보와 같은 방식(front-reason.ts):
 * 결정과 확인되는 사실만 입력이고 원인 접속어·조건 약속·내부 점수는 쓰지 않는다.
 */
const toneSide = (t: number): Side => (t > 0 ? 'up' : t < 0 ? 'down' : 'both')

/** 평가에서 크게 작용한 경력 항목(perf.ts factors). 뚜렷할 때만 말한다 */
export function careerFacts(world: World, lens = frontView(world, world.me.playerId)): Fact[] {
  const id = world.me.playerId, x = factors(world, id, undefined, lens), out: Fact[] = []
  const say = (key: string, v: number, least: number, good: string, bad: string) => { if (Math.abs(v) >= least) out.push({ key, text: v > 0 ? good : bad, side: v > 0 ? 'up' : 'down' }) }
  say('trend', x.trend, 0.25, '성적이 오르는 흐름', '성적이 내려가는 흐름')
  say('injury', x.injury, 0.33, '', '최근 부상으로 빠진 기간이 김')
  say('awards', x.awards, 0.5, '최근 수상 이력', '')
  say('age', x.age, 0.6, '앞날이 긴 나이', '적지 않은 나이')
  say('contract', x.contract, 0.5, '남은 계약 규모가 큼', '')
  return out
}

/** 올스타 선정 통보의 근거: 올 시즌 기록 */
export function allStarReason(world: World): string {
  const facts: Fact[] = []
  const season = seasonFacts(world)
  if (season) facts.push({ key: 'season', text: season.text, side: 'up' })
  return frontReason(facts, 'promote')
}

/** 시즌 평가의 근거(중간은 최근 기록도): 평가 결과가 기대 이상이면 좋은 쪽 사실을, 이하이면 나쁜 쪽 사실을 먼저 말한다 */
export function reviewReason(world: World, when: 'mid' | 'end', score: number): string {
  const facts: Fact[] = []
  const recent = when === 'mid' ? recentFacts(world) : null, season = seasonFacts(world, frontView(world, world.me.playerId))
  if (recent) facts.push({ key: 'recent', text: recent.text, side: toneSide(recent.tone) })
  if (season) facts.push({ key: 'season', text: season.text, side: toneSide(season.tone) })
  const { w, l } = world.standings[clubKey(world.me.teamId, 'MLB')]
  if (w + l >= 30) facts.push({ key: 'team', text: `팀 성적 ${w}승 ${l}패`, side: 'both', mark: '·' })
  facts.push(...careerFacts(world))
  return frontReason(facts, score <= -1 ? 'demote' : 'promote')
}

/** 캠프 명단 통보의 근거: 어느 캠프로 가는지(결정)와 40인 여부, 지난 시즌 기록, 같은 자리 메이저 선수 */
export function campReason(world: World): string {
  const camp = campOf(world)
  if (!camp) return ''
  const me = world.me, isP = world.players[me.playerId].position === 'P'
  const facts: Fact[] = []
  const inForty = world.forty[me.teamId].includes(me.playerId)
  facts.push({ key: 'option', text: inForty ? '40인 명단 포함' : '40인 명단 제외', side: inForty ? 'up' : 'down' })
  const year = world.recentYears?.find(a => a.year === world.year - 1), rows = year?.lines[me.playerId]
  const row = rows?.find(r => r.level === me.level) ?? rows?.at(-1)
  const last = lineSummary(row?.stat ?? world.lastStats?.[me.playerId], isP, frontView(world, me.playerId), row && year?.lg[row.level])
  if (last) facts.push({ key: 'season', text: `지난 시즌 ${last.text}`, side: toneSide(last.tone) })
  const rival = isP ? null : majorRival(world)
  if (rival) facts.push({ key: 'spot', text: `같은 자리의 메이저 선수 ${rival.name}`, side: 'stay' })
  if (!inForty) facts.push({ key: 'games', text: `메이저 캠프 초청선수 ${OFFSEASON.invitees}명`, side: 'both' })
  return frontReason(facts, camp === 'MLB' ? 'promote' : 'demote')
}
