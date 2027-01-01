/* 관리자 모드: 버그를 보려고 원하는 상황을 바로 만든다. 상태를 직접 꾸미기보다 게임이 쓰는 실행 경로를 부른다.
 * 판정(확률·점검일)은 건너뛰지만 시즌·비시즌 같은 때는 속이지 않는다. */
import { teamDisplayName } from '../data/teams'
import { createRng, hashSeed } from '../sim/rng'
import { ruleDecisions, type Decisions } from './decisions'
import type { CareerEvent } from './events'
import { noteInto, type Note } from './news'
import type { World } from './world'
import { chatOf, isDone, openDay, syncAgenda } from './agenda'
import { announceAllStars } from './awards'
import { allStarReason } from './notice-reason'
import { withChecks } from './checks'
import { createAfl, createWinter, selectAfl } from './afl'
import { bodyCheck, frontNote, stepDay } from './career'
import { applyEdit, type Edit } from './admin-player'
import { queueChat, type TopicId } from './chat'
import { askMinorOptout, declareFree, expireMine } from './choices'
import { offerQo, settleMine } from './contracts'
import { hurt } from './day'
import { queueMeeting, type Reason } from './debut'
import { inEvent, invitePending } from './event-day'
import { absDay } from './form'
import { campCauses } from './injury-cause'
import { createTournament, intlSideIds, myNation } from './intl/tournament'
import { clubRefusal, TOURNAMENT_KO, type Tournament } from './intl/roster'
import { marketValue, salaryOf } from './market'
import { isFreeAgent, offerExtension, requestExtension } from './my-contract'
import { openTalk } from './negotiation'
import { dfaMe, executeFront } from './offseason'
import { ARB_MIN_SERVICE, FA_SERVICE_YEARS, MIN_SALARY_K, OFFSEASON, SERVICE_DAYS_PER_YEAR } from './rules'
import { recallWait, rosterProblems, serviceYears } from './roster'
import { diagnose } from './slump'
import { rollInjury } from './status'
import { canTradeMe } from './trade'
import { winterInvite } from './winter'

export type AdminGroup = '로스터' | '몸 상태' | '대화' | '계약' | '대회'
type Run = { world: World; decisions: Decisions; note: Note; events: CareerEvent[]; option: string; force: boolean }
export type AdminEvent = {
  id: string; group: AdminGroup; label: string
  options?: [id: string, label: string][]
  /** 조건을 무시해도 할 수 없는 이유 */
  blocked?: (world: World, option: string) => string | false
  /** '조건 무시'로 채워 주는 조건 */
  unmet?: (world: World) => string | false
  run: (r: Run) => void | Promise<void>
}

const me = (w: World) => w.me.playerId
const mine = (w: World) => w.players[me(w)]
const st = (w: World) => w.status[me(w)]
const LINE = '구단이 결정한 일입니다.'
const front = (r: Run) => frontNote(r.world, LINE, r.note, r.events)
const asService = (w: World, years: number) => { st(w).mlbDays = Math.max(st(w).mlbDays, years * SERVICE_DAYS_PER_YEAR) }
const onIl = (w: World) => !!st(w).il && '부상자 명단에 있습니다'
const onWaivers = (w: World) => w.waivers.some(x => x.id === me(w)) && '웨이버 대기 중입니다'
const freeAgent = (w: World) => isFreeAgent(w) && '소속 팀이 없습니다'
const offseasonOnly = (w: World) => w.phase !== 'offseason' && '비시즌에만 할 수 있습니다'
const seasonOnly = (w: World) => w.phase !== 'season' && '정규시즌에만 할 수 있습니다'

/** 일정에 답할 항목이 남은 대화만 막는다. 일정에서 빠진 대화는 답할 길이 없어 새 대화로 갈음한다 */
const pendingChat = (w: World, match: (topic: string) => boolean) =>
  !!w.agenda?.items.some(i => { const c = !isDone(w, i) && chatOf(w, i); return c && match(c.topic) }) && '답하지 않은 같은 대화가 있습니다'
const dropChats = (w: World, match: (topic: string) => boolean) => { w.me.chats = w.me.chats?.filter(c => !match(c.topic)) }
const isMeeting = (t: string) => t.startsWith('debut.') || t === 'meet.team'

function talk(r: Run, topic: TopicId, facts: string, ctx: Record<string, string | number> = {}): void {
  dropChats(r.world, t => t === topic)
  const chat = queueChat(r.world, topic, facts, ctx)
  r.events.push({ kind: 'chat', text: facts, from: chat.role, chat: chat.id })
}

const MEETINGS: [Reason, string][] = [['season', '개막 직전'], ['promoted', '승격'], ['demoted', '강등'], ['moved', '이적'], ['waiver', '웨이버 이적'], ['injury', '부상 복귀'], ['slump', '부진'], ['manager', '새 감독']]

/** 옵션·옵트아웃: 계약을 만료 직전으로 바꾸고 게임의 정산을 부른다 */
function settle(w: World, contract: Partial<NonNullable<ReturnType<typeof st>['contract']>>): void {
  st(w).contract = { salaryK: salaryOf(w, me(w)), yearsLeft: 1, ...contract }
  settleMine(w, { renewed: [], arbitrated: [], nonTendered: [], freeAgents: [] }, me(w))
}

/** 옵션·옵트아웃·QO는 계약 정산 직후, FA 시장이 열리기 전의 주에만 생긴다 */
const afterSettle = (w: World) => (offseasonOnly(w) || w.offseasonWeek !== SETTLED_WEEK) && `비시즌 ${SETTLED_WEEK + 1}주차(계약 정산 직후)에만 할 수 있습니다`
const SETTLED_WEEK = 2

/** 대회·AFL은 비시즌의 캠프 전에만, 겹치지 않게 */
const noEvent = (w: World) => offseasonOnly(w) || (w.offseasonWeek >= OFFSEASON.camp - 1 && '스프링캠프가 시작된 뒤입니다')

export const ADMIN_EVENTS: AdminEvent[] = [
  { id: 'promote', group: '로스터', label: '승격',
    blocked: w => freeAgent(w) || seasonOnly(w) || onIl(w) || onWaivers(w) || (w.me.level === 'MLB' && '이미 메이저입니다'),
    unmet: w => recallWait(w, me(w)) > 0 && '마이너 체류 기간이 남아 있습니다',
    run(r) {
      if (r.force) delete st(r.world).optionAssignment
      executeFront(r.world, 'promote', LINE, front(r))
    } },
  { id: 'demote', group: '로스터', label: '강등', options: [['plain', '지금 계약대로'], ['consent', '동의 요청(서비스 5년으로)']],
    blocked: w => freeAgent(w) || seasonOnly(w) || onIl(w) || onWaivers(w) || (w.me.level === 'ROK' && '더 내려갈 곳이 없습니다'),
    run(r) {
      if (r.option === 'consent') asService(r.world, 5)
      executeFront(r.world, 'demote', LINE, front(r))
    } },
  { id: 'dfa', group: '로스터', label: '방출 대기(DFA)',
    blocked: w => freeAgent(w) || seasonOnly(w) || onIl(w) || onWaivers(w) || ((w.me.level !== 'MLB' || !w.forty[w.me.teamId].includes(me(w))) && '메이저에 있어야 합니다'),
    run: r => dfaMe(r.world, LINE, front(r)) },
  { id: 'trade', group: '로스터', label: '트레이드', options: [['plain', '지금 계약대로'], ['veto', '거부권을 붙여서']],
    blocked: w => freeAgent(w) || (!canTradeMe(w) && '트레이드 기간이 아니거나 옮길 수 없는 상태입니다'),
    run(r) {
      const s = st(r.world)
      if (r.option === 'veto') s.contract = { ...(s.contract ?? { salaryK: salaryOf(r.world, me(r.world)), yearsLeft: 1 }), noTrade: true }
      const from = r.world.me.teamId
      executeFront(r.world, 'trade', LINE, front(r))
      if (r.world.me.teamId === from && !r.world.me.pendingTrade) throw new Error('받겠다는 팀이 없습니다')
    } },

  { id: 'injury', group: '몸 상태', label: '부상', options: [['minor', '가벼움'], ['moderate', '중간'], ['major', '큼']],
    unmet: w => !!st(w).injury && '이미 다쳤습니다',
    blocked: w => freeAgent(w),
    async run(r) {
      const { world } = r, s = st(world)
      s.injury = null
      const rng = createRng(hashSeed(world.seed, 'admin', absDay(world), world.news.length))
      for (let i = 0; i < 2000; i++) {
        const spec = rollInjury(rng, { pitcher: mine(world).position === 'P', pitches: 0, fatigue: s.fatigue, risk: 1e9, moment: 'game', causes: campCauses(mine(world)) })
        if (spec?.severity !== r.option) continue
        hurt(world, me(world), spec, '관리자 모드')
        await bodyCheck(world, r.decisions, false, r.note, r.events)
        return
      }
      throw new Error('부상을 고르지 못했습니다')
    } },
  { id: 'recover', group: '몸 상태', label: '부상 복귀',
    blocked: w => !st(w).injury && '다친 곳이 없습니다',
    run(r) {
      st(r.world).injury!.daysLeft = 1
      r.note('news', st(r.world).il ? '남은 부상 기간을 하루로 줄였습니다. 부상자 명단은 최소 등록 기간이 지나야 해제됩니다' : '남은 부상 기간을 하루로 줄였습니다. 하루를 진행하면 낫습니다')
    } },
  { id: 'fatigue', group: '몸 상태', label: '피로', options: [['0', '0'], ['60', '60'], ['95', '95']],
    run(r) { st(r.world).fatigue = +r.option; r.note('news', `피로를 ${r.option}으로 바꿨습니다`) } },
  { id: 'pressure', group: '몸 상태', label: '부담감', options: [['0', '없음'], ['4', '높음']],
    run(r) {
      if (+r.option) st(r.world).press = +r.option
      else delete st(r.world).press
      r.note('news', `부담감을 ${r.option}으로 바꿨습니다`)
    } },
  { id: 'confidence', group: '몸 상태', label: '자신감', options: [['-4', '바닥'], ['0', '보통'], ['4', '최고']],
    run(r) {
      if (+r.option) st(r.world).form = +r.option
      else delete st(r.world).form
      r.note('news', `자신감을 ${r.option}으로 바꿨습니다`)
    } },

  { id: 'meeting', group: '대화', label: '감독 면담', options: MEETINGS,
    blocked: w => freeAgent(w) || pendingChat(w, isMeeting),
    run(r) {
      dropChats(r.world, isMeeting)
      for (const c of queueMeeting(r.world, r.option as Reason)) r.events.push({ kind: 'chat', text: c.facts, from: c.role, chat: c.id })
    } },
  { id: 'interview', group: '대화', label: '기자 인터뷰', options: [['1', '호투·맹타'], ['0', '부진']],
    blocked: w => pendingChat(w, t => t === 'media.interview'),
    run: r => talk(r, 'media.interview', r.option === '1' ? '오늘 경기에서 크게 활약했습니다.' : '오늘 경기에서 크게 부진했습니다.', { good: +r.option }) },
  { id: 'controversy', group: '대화', label: '논란',
    blocked: w => pendingChat(w, t => t === 'media.controversy'),
    run: r => talk(r, 'media.controversy', '부진이 길어지고 있습니다.') },
  { id: 'slump', group: '대화', label: '부진 진단',
    blocked: w => freeAgent(w) || pendingChat(w, t => t.startsWith('slump.')),
    run(r) {
      dropChats(r.world, t => t.startsWith('slump.'))
      const d = diagnose(r.world)
      talk(r, `slump.${d.cause}` as TopicId, d.facts, d.ctx)
    } },

  { id: 'extension', group: '계약', label: '연장 제안',
    blocked: w => freeAgent(w) || (w.me.talks.length > 0 && '이미 진행 중인 협상이 있습니다')
      || (w.phase === 'offseason' && (w.offseasonWeek < SETTLED_WEEK || w.offseasonWeek >= OFFSEASON.camp) && `비시즌에는 ${SETTLED_WEEK + 1}주차부터 캠프 전까지만 할 수 있습니다`),
    unmet: w => (st(w).contract?.yearsLeft !== 1 || serviceYears(st(w)) < ARB_MIN_SERVICE) && `계약이 1년 남고 서비스 ${ARB_MIN_SERVICE}년이어야 합니다`,
    run(r) {
      const { world } = r, offseason = world.phase === 'offseason'
      if (r.force) {
        asService(world, ARB_MIN_SERVICE)
        st(world).contract = { ...st(world).contract, salaryK: salaryOf(world, me(world)), yearsLeft: 1 }
        if (!openTalk(world, 'extension', world.me.teamId, offseason ? OFFSEASON.camp : null)) throw new Error('구단이 제시할 수 없습니다')
      } else if (offseason) {
        if (!offerExtension(world)) throw new Error('구단이 연장을 제안할 조건이 아닙니다(시장 가치, 에이전트 방침)')
      } else {
        const res = requestExtension(world)
        if (!res.ok) throw new Error(res.reason)
      }
      r.note('news', '연장 계약 협상이 열렸습니다')
    } },
  { id: 'freeAgent', group: '계약', label: 'FA',
    blocked: w => freeAgent(w),
    unmet: w => serviceYears(st(w)) < FA_SERVICE_YEARS && `서비스 ${FA_SERVICE_YEARS}년이어야 합니다`,
    run(r) {
      if (r.force) asService(r.world, FA_SERVICE_YEARS)
      declareFree(r.world)
      r.note('news', '계약을 풀고 FA 시장에 나갔습니다')
    } },
  { id: 'option', group: '계약', label: '옵션', options: [['player', '선수 옵션'], ['mutual', '상호 옵션'], ['club', '구단 옵션']],
    blocked: w => freeAgent(w) || afterSettle(w),
    run(r) {
      const by = r.option as 'player' | 'mutual' | 'club'
      // 상호 옵션은 구단이 원해야(시장 가치 이상) 선택이 열린다
      const salaryK = by === 'player' ? salaryOf(r.world, me(r.world)) : Math.min(salaryOf(r.world, me(r.world)), Math.max(MIN_SALARY_K, marketValue(r.world, me(r.world))))
      settle(r.world, { option: { by, salaryK } })
      // 구단 옵션은 구단이 바로 행사하고, 나머지는 선수의 답을 기다린다
      if (by === 'club' ? st(r.world).contract?.salaryK !== salaryK || r.world.me.freeAgent : r.world.me.choice?.kind !== 'option') throw new Error('옵션이 열리지 않았습니다')
      r.note('news', '계약 옵션 상황을 만들었습니다')
    } },
  { id: 'optout', group: '계약', label: '옵트아웃', options: [['major', '메이저 계약'], ['minor', '마이너 계약']],
    blocked: (w, option) => freeAgent(w) || (option === 'major' ? afterSettle(w) : seasonOnly(w) || (w.me.level === 'MLB' && '마이너에 있어야 합니다')),
    run(r) {
      if (r.option === 'major') {
        settle(r.world, { yearsLeft: 3, optOutAt: 2 })
        if (r.world.me.choice?.kind !== 'optout') throw new Error('옵트아웃이 열리지 않았습니다')
        r.note('news', '옵트아웃 상황을 만들었습니다')
        return
      }
      st(r.world).contract = { salaryK: salaryOf(r.world, me(r.world)), yearsLeft: 1, minor: true }
      askMinorOptout(r.world, r.note)
    } },
  { id: 'qo', group: '계약', label: '퀄리파잉 오퍼',
    blocked: w => freeAgent(w) || afterSettle(w),
    unmet: w => serviceYears(st(w)) < FA_SERVICE_YEARS && `서비스 ${FA_SERVICE_YEARS}년이어야 합니다`,
    run(r) {
      const { world } = r
      if (r.force) asService(world, FA_SERVICE_YEARS)
      st(world).contract = { salaryK: salaryOf(world, me(world)), yearsLeft: 1 }
      expireMine(world)
      offerQo(world, world.me.teamId)
      r.note('news', `${teamDisplayName(world.me.teamId, 'MLB')}가 퀄리파잉 오퍼를 냈습니다`)
    } },

  { id: 'afl', group: '대회', label: 'AFL',
    blocked: w => freeAgent(w) || noEvent(w),
    unmet: w => !selectAfl(w)[w.me.teamId].includes(me(w)) && '뽑힐 조건(나이·레벨·서비스·부상)이 아닙니다',
    run(r) {
      const { world } = r, picks = selectAfl(world), list = picks[world.me.teamId]
      if (!list.includes(me(world))) {
        if (!r.force) throw new Error('AFL 명단에 뽑히지 않았습니다')
        list.push(me(world))
      }
      createAfl(world, picks)
      world.winterDone = world.year
      r.events.push({ kind: 'news', text: 'AFL 명단에 뽑혔습니다' })
    } },
  { id: 'winter', group: '대회', label: '윈터리그', options: [['dom', '도미니카'], ['ven', '베네수엘라']],
    blocked: w => freeAgent(w) || noEvent(w),
    unmet: w => {
      const i = winterInvite(w)
      return !i ? '초청받을 조건(메이저·AAA의 비주전)이 아닙니다' : i.blocked ?? false
    },
    run(r) {
      const invite = winterInvite(r.world)
      if (!r.force && (!invite || invite.blocked)) throw new Error('초청받을 수 없습니다')
      createWinter(r.world, r.option as 'dom' | 'ven')
      r.world.winterDone = r.world.year
      r.note('news', '윈터리그의 초청을 받았습니다')
    } },
  { id: 'intl', group: '대회', label: '국가대표', options: [['wbc', 'WBC'], ['premier12', '프리미어12']],
    blocked: w => noEvent(w),
    run(r) {
      const { world } = r, kind = r.option as Tournament, id = me(world)
      createTournament(world, kind)
      const ids = intlSideIds(world), picked = ids.includes(id), why = clubRefusal(world, kind)
      if (!r.force && (!picked || why)) throw new Error(why ? `구단이 차출을 거부합니다: ${why}` : '대표팀에 뽑히지 않았습니다')
      if (!picked) {
        // 같은 포지션(없으면 같은 종류)의 자리를 내준다
        const same = (x: string) => world.players[x].position === mine(world).position
        const kindOf = (x: string) => (world.players[x].position === 'P') === (mine(world).position === 'P')
        const at = ids.findIndex(same) >= 0 ? ids.findIndex(same) : ids.findIndex(kindOf)
        if (at < 0) throw new Error(`${myNation(world)} 대표팀에 자리가 없습니다`)
        ids[at] = id
      }
      r.events.push({ kind: 'news', text: `${TOURNAMENT_KO[kind]} 대표팀에 발탁됐습니다` })
    } },
  { id: 'allstar', group: '대회', label: '올스타 선정',
    blocked: w => freeAgent(w) || seasonOnly(w) || (w.me.level !== 'MLB' && '메이저에 있어야 합니다'),
    run(r) {
      announceAllStars(r.world, me(r.world))
      r.events.push({ kind: 'allstar', text: withChecks('올스타에 선정됐습니다.', allStarReason(r.world)) })
    } },
]

/** 지금은 어떤 이벤트도 만들 수 없는 때 */
export function adminClosed(world: World): string | null {
  if (world.me.retired) return '은퇴한 뒤입니다'
  if (world.midday) return '더블헤더를 마저 치른 뒤에 할 수 있습니다'
  if (invitePending(world) || inEvent(world)) return '대회를 마친 뒤에 할 수 있습니다'
  const a = world.agenda
  if (a && (a.stage === 'between' || (a.stage === 'morning' && a.trained))) return '오늘 일정을 마친 뒤(저녁)에 할 수 있습니다'
  return null
}

/** 못 하는 이유. force면 채워 줄 수 있는 조건은 빼고 본다 */
export function adminWhy(world: World, e: AdminEvent, force: boolean, option = e.options?.[0][0] ?? ''): string | null {
  // 답을 기다리는 결정을 덮어쓰지 않는다
  const waiting = (e.group === '로스터' || e.group === '계약' || e.group === '대회') && (world.me.choice || world.me.pendingTrade || world.me.pendingConsent)
  return adminClosed(world) || (waiting && '답을 기다리는 결정이 있습니다') || e.blocked?.(world, option) || (!force && e.unmet?.(world)) || null
}

/** 이벤트를 만든다. problems는 이 이벤트로 새로 생긴 명단 이상. 던지면 월드가 반쯤 바뀌었을 수 있어 부른 쪽이 되돌린다 */
export async function runAdmin(world: World, decisions: Decisions, id: string, option: string, force: boolean): Promise<{ done: string[]; problems: string[] }> {
  const e = ADMIN_EVENTS.find(x => x.id === id)!
  const why = adminWhy(world, e, force, option)
  if (why) throw new Error(why)
  return apply(world, decisions, async (note, events) => { await e.run({ world, decisions, note, events, option, force }) })
}

/** 상황을 만들고 일정에 반영한다 */
async function apply(world: World, decisions: Decisions, change: (note: Note, events: CareerEvent[]) => void | Promise<void>): Promise<{ done: string[]; problems: string[] }> {
  if (!world.agenda) await openDay(world, decisions) // 생긴 일을 올릴 일정
  const before = new Set(rosterProblems(world))
  const events: CareerEvent[] = []
  await change(noteInto(world, events), events)
  if (!events.length) throw new Error('아무 일도 일어나지 않았습니다')
  await syncAgenda(world, decisions, events)
  return { done: events.map(x => x.text), problems: rosterProblems(world).filter(p => !before.has(p)) }
}

/** 선수 값 바꾸기 */
export function runEdit(world: World, decisions: Decisions, edit: Edit): Promise<{ done: string[]; problems: string[] }> {
  const why = adminClosed(world)
  if (why) return Promise.reject(new Error(why))
  return apply(world, decisions, note => { applyEdit(world, edit); note('news', '선수 값을 바꿨습니다') })
}

/** 하루씩 쉬면서 비시즌 첫 주까지 간다. pause는 화면이 그릴 틈 */
export async function skipToOffseason(world: World, pause: () => Promise<void> = async () => {}): Promise<void> {
  if (world.phase === 'offseason') throw new Error('이미 비시즌입니다')
  delete world.agenda
  for (let day = 0; (world.phase as World['phase']) !== 'offseason' && !world.me.retired; day++) {
    if (day > 400) throw new Error('비시즌에 닿지 못했습니다')
    await stepDay(world, { kind: 'rest' }, ruleDecisions, { fast: true })
    if (day % 7 === 0) await pause()
  }
}
