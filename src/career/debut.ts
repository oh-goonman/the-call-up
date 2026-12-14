import { TEAMS, teamDisplayName } from '../data/teams'
import { NAMES } from '../data/names'
import { npcOf } from '../npc/state'
import { createRng, hashSeed, pick, randInt } from '../sim/rng'
import { queueChat, type Chat } from './chat'
import { RATING_KO } from './decisions'
import { ADJACENT_SKILL, LEVEL_MEAN } from './generate'
import { buildSideFrom, rotationOf } from './lineup'
import { overall } from './overall'
import { BACKUP_GAP, POSITION_KO } from './rules'
import { weakestRatings } from './training'
import { clubKey, type World } from './world'

export type Stance = 'regular' | 'platoon' | 'backup'

const YOUNG = 23
const STANCE_LINE: Record<'hit' | 'pitch', Record<Stance, string>> = {
  hit: { regular: '주전으로 시작합니다. 믿고 내보낼 테니 자리를 지켜 주세요.', platoon: '당분간은 번갈아 내보내겠습니다. 기회는 분명히 갑니다.', backup: '처음에는 벤치와 대타로 시작합니다. 준비해 두고 있으세요.' },
  pitch: { regular: '선발 로테이션에 넣겠습니다. 한 자리를 맡아 주세요.', platoon: '불펜에서 시작하면서 선발을 준비합시다.', backup: '우선 불펜에서 던지겠습니다. 짧은 이닝부터 확실히 막아 주세요.' },
}

/** 팀 사정과 잠재력. 방침은 실제 라인업이 짜이는 방식과 맞춘다 */
function situation(world: World): { stance: Stance; facts: string } {
  const { me } = world, p = world.players[me.playerId], ids = world.clubs[clubKey(me.teamId, me.level)]
  const mine = Math.round(overall(p))
  const potential = mine >= LEVEL_MEAN[me.level] + 2 ? '당장 쓸 선수' : p.age <= YOUNG ? '키울 선수' : '시간이 필요한 선수'
  if (p.position === 'P') {
    const rotation = rotationOf(world, ids), inIt = rotation.some(x => x.id === p.id)
    const stance: Stance = inIt ? 'regular' : p.age <= YOUNG ? 'platoon' : 'backup'
    const others = rotation.filter(x => x.id !== p.id).map(x => x.name).join(', ')
    return { stance, facts: `선발 로테이션 동료: ${others}\n내 체력 ${p.pitch!.stamina}, 감독의 평가: ${potential}` }
  }
  const rival = ids.map(id => world.players[id]).filter(x => x.id !== p.id && x.position === p.position).sort((a, b) => overall(b) - overall(a))[0]
  const behind = rival ? Math.round(overall(rival)) - mine : -99
  const inLineup = buildSideFrom(world, ids, me.teamId, world.dayIndex).lineup.some(s => s.player.id === p.id)
  const stance: Stance = behind >= 1 && behind <= BACKUP_GAP ? 'platoon' : inLineup ? 'regular' : 'backup'
  const versus = rival ? `${POSITION_KO[p.position]} 경쟁자 ${rival.name}(종합 ${Math.round(overall(rival))}), 나(종합 ${mine})` : `${POSITION_KO[p.position]} 자리에는 경쟁자가 없습니다`
  return { stance, facts: `${versus}\n감독의 평가: ${potential}` }
}

/** 구단이 어떻게 왔는지에 맞춘 감독의 첫마디. 내 소식의 문구로 가른다 */
function greeting(world: World): string {
  const recent = world.news.slice(-30).map(n => n.text)
  if (recent.some(t => t.includes('로 트레이드됐습니다'))) return '먼 길 오느라 수고했습니다.'
  if (recent.some(t => t.includes('계약했습니다') && t.includes(teamDisplayName(world.me.teamId, 'MLB')))) return '우리를 선택해 줘서 고맙습니다.'
  return '여기서 다시 시작합시다.'
}

/** 감독 면담: 기용 방침과 육성 계획. hello를 주면 그 말로 시작한다 */
export function queueMeeting(world: World, hello = greeting(world)): Chat[] {
  const p = world.players[world.me.playerId], isP = p.position === 'P'
  const { stance, facts } = situation(world)
  const role = queueChat(world, 'meet.role', `감독 면담: 기용 방침\n${facts}`, { stance })
  role.line = `${hello} ${STANCE_LINE[isP ? 'pitch' : 'hit'][stance]}`
  const order = weakestRatings(p), weak = order[0], strong = order.at(-1)!
  const primary = p.position === 'DH' || p.position === 'P' ? '1B' : p.position
  const pos = Object.entries(ADJACENT_SKILL[primary]).sort((a, b) => b[1] - a[1])[0][0]
  const plan = queueChat(world, 'meet.plan', `감독 면담: 육성 계획\n강점은 ${RATING_KO[strong]}, 약점은 ${RATING_KO[weak]}\n역할을 넓힌다면: ${isP ? '체력(선발 준비)' : `${POSITION_KO[pos as keyof typeof POSITION_KO]} 연습`}`, { weak, strong, pos, pitcher: isP ? 1 : 0 })
  plan.line = `${RATING_KO[strong]} 쪽은 좋게 봤습니다. 처음 두 달은 어디에 힘을 쓸까요?`
  return [role, plan]
}

/** 구단 수뇌부의 한마디: 영입 배경과 당부 */
function welcome(world: World): string {
  const { me } = world, p = world.players[me.playerId], rng = createRng(hashSeed(world.seed, 'staff', me.teamId))
  const name = () => `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`
  const team = teamDisplayName(me.teamId, 'MLB'), strong = RATING_KO[weakestRatings(p).at(-1)!]
  const bonus = `${Math.round(me.entry.bonusK / 10)}만 달러`
  const why = me.entry.kind === 'draft' ? `${me.entry.round}라운드 전체 ${me.entry.pick}순위, 오래 지켜본 끝에 뽑았습니다.`
    : me.entry.kind === 'intl' ? `계약금 ${bonus}를 걸 만한 선수라고 판단했습니다. 먼 길 와 줘서 고맙습니다.`
    : '지금 우리에게 필요한 선수라고 보고 기회를 드리기로 했습니다.'
  return [
    `단장 ${npcOf(world, 'front').name}: "${team}에 온 걸 환영합니다. ${why} 잘 부탁합니다."`,
    `스카우트 책임자 ${name()}: "${strong} 쪽을 보고 강하게 추천했습니다. 앞으로 잘 부탁해요."`,
    `육성 총괄 ${name()}: "급하게 올리지 않겠습니다. 여기서부터 같이 차근차근 갑시다."`,
    `감독 ${npcOf(world, 'manager').name}: "자세한 얘기는 면담에서 합시다. 잘 부탁해요."`,
  ].join('\n')
}

/** 착용식과 기자회견. 등번호는 영구 결번 42를 빼고 셋을 고른다 */
function queueCeremony(world: World): Chat[] {
  const rng = createRng(hashSeed(world.seed, 'number')), picks = new Set<number>()
  while (picks.size < 3) { const n = randInt(rng, 1, 99); if (n !== 42) picks.add(n) }
  const [n0, n1, n2] = [...picks]
  const ask = (topic: 'debut.number' | 'debut.hello' | 'debut.strength' | 'debut.goal', facts: string, line: string, ctx: Chat['ctx'] = {}) => {
    const chat = queueChat(world, topic, facts, ctx)
    chat.line = line
    return chat
  }
  return [
    ask('debut.number', `유니폼·모자 착용식: ${TEAMS.find(t => t.id === world.me.teamId) ? teamDisplayName(world.me.teamId, 'MLB') : ''}의 등번호를 고릅니다`, '유니폼과 모자를 준비했습니다. 번호를 골라 주세요.', { n0, n1, n2 }),
    ask('debut.hello', '입단 기자회견 (1/3)', '프로에 첫발을 내디뎠습니다. 소감이 어떻습니까?'),
    ask('debut.strength', '입단 기자회견 (2/3)', '본인의 가장 큰 강점은 뭐라고 생각합니까?'),
    ask('debut.goal', '입단 기자회견 (3/3)', '올해 목표를 말씀해 주시겠습니까?'),
  ]
}

export type Welcome = { notice?: string; chats: Chat[] }

/**
 * 아침 일정 앞에 끼울 것. 새 게임의 첫날은 입단식과 면담, 구단이 바뀐 뒤 첫 아침은 면담. 없으면 null.
 * 바뀐 것이 없으면 월드를 건드리지 않는다(화면을 열기만 해도 결과가 달라지면 안 된다).
 */
export function welcomeOf(world: World): Welcome | null {
  const { me } = world
  if (me.debut) {
    delete me.debut; me.metTeam = me.teamId
    const notice = welcome(world)
    return { notice, chats: [...queueCeremony(world), ...queueMeeting(world, '반갑습니다.')] }
  }
  if (me.metTeam === undefined || me.metTeam === me.teamId) return null
  me.metTeam = me.teamId
  return { chats: queueMeeting(world) }
}
