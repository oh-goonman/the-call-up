import { coachFlavor } from './coach-voice'
import { npcOf, type NpcRole } from '../npc/state'
import { absDay, benchStreak, clubLog } from './form'
import { evalBonus } from './perf'
import { RATING_KO } from './decisions'
import { POSITION_KO, TALK } from './rules'
import { optionsLeft } from './roster'
import { formTalk, techTalk } from './talks'
import { weakestRatings } from './training'
import { myRatings, type World } from './world'

type Speaker = 'manager' | 'coach' | 'medical' | 'front' | 'analyst'

const GROWN = 5, LOPSIDED = 20, WEAPON = 70, POPULAR = 70
const FORM: Record<string, string> = {
  'form.shortHot': '감이 아주 뜨겁습니다. 계속 믿고 내보낼 생각입니다.',
  'form.shortCold': '요즘 흔들리고 있으니 타이밍부터 함께 점검합시다.',
  'form.longHot': '이 정도면 제 몫 이상을 해 주고 있습니다.',
  'form.longCold': '부진이 오래가고 있습니다. 방법을 바꿔 봐야 합니다.',
}
const TECH: Record<string, string> = {
  contact: '삼진을 줄여야 합니다.', power: '장타가 나와 줘야 합니다.',
  control: '볼넷부터 줄여야 합니다.', command: '실투를 줄이고 노린 곳에 던져야 합니다.', movement: '홈런을 덜 맞아야 합니다.',
}

/** 신뢰도 구간별 첫 문장(낮은 쪽부터: 30 미만, 45 미만, 60 미만, 75 미만, 그 이상) */
const TRUST: Record<Speaker, string[]> = {
  manager: ['솔직히 지금은 믿고 맡기기 어렵습니다.', '아직 확신이 서지 않는 선수입니다.', '특별히 좋지도 나쁘지도 않게 보고 있습니다.', '믿음이 가는 선수입니다.', '제 팀의 중심이라고 생각합니다.'],
  coach: ['제 말이 잘 전해지지 않는 것 같아 답답합니다.', '훈련을 대하는 태도를 더 지켜봐야겠습니다.', '무난하게 따라오고 있습니다.', '배우려는 자세가 좋습니다.', '가르치는 보람이 있는 선수입니다.'],
  medical: ['저희 권고를 잘 듣지 않으시는 것 같아 걱정입니다.', '몸 관리 습관은 더 지켜봐야겠습니다.', '정해진 관리는 무난히 따라 주고 있습니다.', '몸 상태를 솔직히 알려 줘서 관리하기 좋습니다.', '믿고 맡길 만큼 자기 몸을 잘 챙기는 선수입니다.'],
  analyst: ['제 자료를 별로 안 보시는 것 같아 아쉽습니다.', '필요하실 때 말씀해 주세요. 자료는 준비돼 있습니다.', '자료를 꾸준히 보고 계십니다.', '자료를 잘 활용해 주셔서 분석하는 보람이 있습니다.', '제일 먼저 찾아와 주시는 선수입니다.'],
  front: ['구단의 장기 계획에서는 뒤로 밀려 있습니다.', '평가를 보류하고 있습니다.', '지금 정도의 기대를 유지합니다.', '구단이 눈여겨보는 선수입니다.', '우리가 꼭 붙잡아야 할 자원입니다.'],
}
/** 기자: 신뢰도 구간별 취재 태도 + 인기도 구간별 독자 반응(낮은 쪽부터) */
const MEDIA_TRUST = ['취재에 응해 주지 않으셔서 기사 쓸 거리가 마땅치 않습니다.', '아직은 조심스럽게 거리를 두고 취재하고 있습니다.', '필요한 만큼은 이야기를 나눌 수 있는 사이입니다.', '솔직하게 말씀해 주셔서 기사 쓰기가 편합니다.', '믿고 이야기해 주셔서 좋은 기사가 나옵니다.']
const MEDIA_POP = ['아직 독자들에게는 낯선 이름입니다.', '조금씩 이름이 알려지고 있습니다.', '팬들의 관심이 꾸준합니다.', '이름만 올려도 기사가 많이 읽힙니다.']
const mediaLine = (world: World): string => `${MEDIA_TRUST[band(npcOf(world, 'media').trust)]} ${MEDIA_POP[[30, 50, 70].filter(x => world.me.popularity >= x).length]}`

const band = (trust: number): number => [30, 45, 60, 75].filter(x => trust >= x).length

/** 감독: 결장, 벤치, 타격·투구 흐름, 고칠 점, 연습 포지션, 기용 빈도 순 */
function usage(world: World): string {
  const id = world.me.playerId, st = world.status[id]
  if (st.injury) return '회복할 때까지 기다리겠습니다.'
  if (st.il) return '부상자 명단에서 돌아올 준비를 해 주세요.'
  if (world.phase === 'offseason') return '개막까지 몸을 잘 만들어 오세요. 자리는 그때 다시 보겠습니다.' // 연도가 넘어가기 전이라 로그는 지난 시즌 것
  const log = clubLog(world).slice(-10)
  if (!log.length) return '아직 판단할 만큼 경기를 지켜보지 못했습니다.'
  const isP = world.players[id].position === 'P'
  const bench = isP ? 0 : benchStreak(world)
  if (bench >= TALK.benched.streak) return `${bench}경기째 벤치에 두게 됐습니다. 준비는 해 두세요.`
  // 면담과 같은 기준을 써서 말이 어긋나지 않게 한다
  const form = formTalk(world)
  if (form) return FORM[form.topic]
  const tech = techTalk(world)
  if (tech) return TECH[String(tech.ctx!.rating)]
  const pos = st.practice[0]
  if (pos) return `${POSITION_KO[pos]} 연습은 계속 지켜보고 있습니다.`
  const share = (ok: (e: (typeof log)[number]) => boolean) => log.filter(ok).length / log.length
  if (isP) {
    if (log.some(e => e.role === 'SP')) return '선발 자리를 맡기고 있습니다.'
    return share(e => e.played) >= 0.3 ? '불펜에서 자주 부르고 있습니다.' : '등판 기회를 많이 주지 못하고 있습니다.'
  }
  const starts = share(e => e.started)
  return starts >= 0.8 ? '라인업을 짤 때 가장 먼저 이름을 적습니다.' : starts >= 0.4 ? '상황을 보며 번갈아 쓰고 있습니다.' : '지금은 벤치에서 기회를 기다려야 합니다.'
}

/** 코치: 몸 상태, 적응, 훈련 효과, 성장, 약점·강점, 나이 순 */
function training(world: World): string {
  const id = world.me.playerId, st = world.status[id], p = world.players[id]
  if (st.injury) return '지금은 회복이 먼저입니다.'
  if (st.fatigue >= 70) return '몸이 많이 지쳐 보입니다. 쉬어 가야 합니다.'
  if (st.adaptDays > 0) return `바뀐 방식에 적응하는 중입니다. ${st.adaptDays}일은 더 지켜봅시다.`
  if (world.me.boosts?.some(b => b.until >= absDay(world))) return '지난 훈련의 효과가 아직 남아 있습니다. 이 흐름을 살립시다.'
  const order = weakestRatings(p), weak = order[0], strong = order.at(-1)!, now = myRatings(world)
  // 지난 시즌 기록에 남은 능력치, 첫 해에는 입단 때와 견준다
  const last = world.me.seasons.filter(s => s.year < world.year && s.ratings).at(-1)?.ratings
  const before = last ?? world.me.startRatings
  const [grown, gain] = order.map(k => [k, (now[k] ?? 0) - (before?.[k] ?? now[k] ?? 0)] as const).sort((a, b) => b[1] - a[1])[0]
  if (gain >= GROWN) return `${last ? '지난 시즌' : '입단 때'}보다 ${RATING_KO[grown]} 수치가 ${Math.round(gain)} 올랐습니다. 다음 과제도 같이 풀어 봅시다.`
  if (now[strong]! - now[weak]! >= LOPSIDED) return `가장 시급한 과제는 ${RATING_KO[weak]} 쪽입니다. 다른 능력에 비해 많이 처집니다.`
  if (now[strong]! >= WEAPON) return `${RATING_KO[strong]} 쪽은 확실한 무기입니다. 다음 과제는 ${RATING_KO[weak]}입니다.`
  if (p.age <= 21) return `아직 어립니다. 기본기를 다질 때이고, 다음 과제는 ${RATING_KO[weak]}입니다.`
  if (p.age >= 33) return `나이를 생각해 몸에 맞게 갑시다. 다음 과제는 ${RATING_KO[weak]}입니다.`
  return `다음 과제는 ${RATING_KO[weak]}입니다.`
}

/** 프런트: FA, 이적 요청, 협상, 계약, 옵션, 올 시즌 성적(−4~4, 표본이 작으면 0), 인기 순. 한마디에는 근거 기록을 붙이지 않는다 */
function outlook(world: World): string {
  const { me } = world, st = world.status[me.playerId]
  if (me.freeAgent) return '계약이 끝난 선수라 지금은 드릴 말씀이 없습니다.'
  if (me.tradeRequest && me.tradeRequest.until >= absDay(world)) return '이적 요청은 알고 있습니다. 조건이 맞는 곳을 살펴보겠습니다.'
  if (me.talks.some(t => t.state === 'open' || t.state === 'final')) return '지금 협상 중이니 말을 아끼겠습니다.'
  if (st.contract && !st.contract.minor && st.contract.yearsLeft === 1) return '계약 마지막 해입니다. 올해를 지켜보고 판단하겠습니다.'
  if (world.forty[me.teamId].includes(me.playerId) && optionsLeft(st) <= 1) return '옵션이 얼마 남지 않아 곧 자리를 정해야 합니다.'
  const score = evalBonus(world)
  if (score >= 2) return me.level === 'MLB' ? '성적은 몸값 이상을 해 주고 있습니다.' : '성적만 보면 위 레벨에서도 통할 수 있다고 봅니다.'
  if (score >= 1) return '올 시즌 성적은 기대 이상입니다.'
  if (score <= -2) return '지금 성적이 이어지면 자리를 장담하기 어렵습니다.'
  if (score <= -1) return '성적이 기대에는 조금 못 미칩니다.'
  if (me.popularity >= POPULAR) return '팬들의 관심이 큰 선수라 구단도 신경 쓰고 있습니다.'
  return '성적은 지금 레벨에서 더 지켜보려 합니다.'
}

/** 메디컬: 부상(명단), 올라간 부상 위험, 피로, 나이 순 */
function body(world: World): string {
  const st = world.status[world.me.playerId], injury = st.injury
  if (injury) {
    const care = world.me.health?.injury, left = `${injury.name}: 약 ${injury.daysLeft}일 더 필요합니다.`
    if (care?.rushed) return `${left} 복귀를 앞당기기로 했으니 조심해야 합니다.`
    if (care && care.total >= TALK.medical.longDays && injury.daysLeft <= care.total / 2) return `${left} 재활은 절반을 넘겼습니다.`
    if (injury.spec.severity === 'major') return `${left} 큰 부상이니 서두르지 맙시다.`
    return injury.spec.severity === 'minor' ? `${left} 가벼운 부상입니다.` : left
  }
  if (st.il) return '부상자 명단 기간만 채우면 됩니다.'
  if (world.me.health?.risk?.some(r => r.mult > 1 && r.until >= absDay(world))) return '당분간은 평소보다 다칠 위험이 높습니다.'
  if (st.fatigue >= TALK.medical.fatigue.from) return '피로가 위험한 수준입니다. 쉬어야 합니다.'
  if (st.fatigue >= 60) return '피로가 쌓이고 있으니 무리하지 마세요.'
  if (st.fatigue >= 30) return '피로는 적당한 수준입니다.'
  return world.players[world.me.playerId].age >= 35 ? '몸에는 이상 없지만, 나이를 생각해 회복에 더 신경 써야 합니다.' : '지금 몸에는 이상 없습니다.'
}

/** 분석팀: 지금까지 쌓은 자료의 양 */
function scoutLine(world: World): string {
  const n = world.me.scout?.rows.length ?? 0
  return n < 30 ? '아직 자료가 많이 쌓이지 않았습니다. 경기를 더 지켜봐야 합니다.' : `최근 ${n}타석의 자료가 쌓여 있습니다. 분석 탭에서 볼 수 있습니다.`
}
const DETAIL: Record<Speaker, (world: World) => string> = { manager: usage, coach: training, medical: body, front: outlook, analyst: scoutLine }

/** 감독·코치·메디컬·프런트·기자가 지금 내 선수를 보는 생각 */
export function opinionOf(world: World, role: Exclude<NpcRole, 'agent'>): string {
  if (role === 'media') return mediaLine(world)
  return [TRUST[role][band(npcOf(world, role).trust)], DETAIL[role](world), role === 'coach' ? coachFlavor(world) : ''].filter(Boolean).join(' ')
}
