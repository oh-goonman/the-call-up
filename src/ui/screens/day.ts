import { windText } from '../../sim/weather'
import { localize, temp } from '../../units'
import { popularityFace, trustFace } from '../trust-face'
import { NATIONALITY_KO } from '../../data/teams'
import { recallLine } from '../format'
import { teamDisplayName, TEAMS, type Nationality } from '../../data/teams'
import { aflTeamId, AFL_TEAMS } from '../../career/afl'
import { eventGame, inEvent, invitePending } from '../../career/event-day'
import { rosterTable } from '../tournament'
import { BATTER_STYLES, PITCHER_STYLES } from '../../sim/styles'
import { MENTAL_STYLES } from '../../career/style'
import { canNextDay, canPlay, chatOf, currentItem, isDone, liveText, offTraining, type Agenda, type AgendaItem } from '../../career/agenda'
import { chatLine, TOPICS, type Chat } from '../../career/chat'
import { changeStyle, dayBrief, requestRetire, type FastMode } from '../../career/career'
import { faOffers, isFreeAgent, mustDecide } from '../../career/my-contract'
import { requestPosition, requestRole } from '../../career/positions'
import { chooseFocus, focusReport, weaknesses } from '../../career/weakness'
import { campDays } from '../../career/spring'
import { coachProposal, styleOpinion } from '../../career/style-advice'
import { OFFSEASON, POSITION_KO } from '../../career/rules'
import { boostedKinds, mainFamily, trainedRatings, validateAction } from '../../career/training'
import type { PitchFamily } from '../../sim/repertoire'
import type { DayReport, MyGameReport } from '../../career/day'
import type { MyAction, NewsGroup, World } from '../../career/world'
import { npcOf, ROLE_KO } from '../../npc/state'
import type { FieldPosition } from '../../sim/types'
import type { Ctx } from '../app'
import { ask } from '../ask'
import { h, kvRow, table } from '../dom'
import { act, choiceBody, talkBody } from '../talk-panel'
import { dropdown } from '../dropdown'
import { aflEmblem, emblem, nationEmblem } from '../emblem'
import { ACTION_KO, AXIS5_KO, AXIS_KO, choiceView, contractItems, dayRows, dayAction, dayHeader, fieldingOptions, pitchFamilyOptions, formatBatLine, formatDate, formatNpcRows, formatPitchLine,
  intlHeader, ratingLabel, nationalTeam, needsOpenDay, routineKinds, serviceLabel, contractLine, dayNotices, roleChips } from '../format'
import { shownRole } from '../../career/role'
import { shownJob } from '../../career/job'
import { checkedBody } from '../checks'
import { chipRow } from '../chips'
import { asksFor } from '../../career/requests'
import { openAsk } from '../ask-dialog'
import { openDialog } from '../modal'
import { formLevel } from '../format'
import { pressLevel } from '../../career/pressure'
import { seasonLine } from '../records'
import { currentMonth, postRows, scheduleMonths, scheduleRows } from '../schedule'
import { keysOf } from '../../util'
import { MAX_NUMBER, numberOwners, RETIRED_NUMBERS } from '../../career/numbers'
import { FIELD_POSITIONS as FIELD } from '../../career/generate'

const KINDS = keysOf(ACTION_KO)
const TRAIN: MyAction['kind'][] = ['batting', 'fielding', 'conditioning', 'pitching', 'allround', 'rest']
let fastOpen = false // '넘기기'를 펼쳤는지(화면을 다시 그려도 유지한다)
const FAST: [FastMode, string][] = [['nextGame', '다음 경기까지'], ['week', '1주'], ['nextEvent', '다음 이벤트까지'], ['seasonEnd', '시즌 끝까지']]

/** 점수 뒤에 붙는 설명: 비로 멈췄는지, 정규 이닝과 다른지 */
function gameNote(g: MyGameReport): string {
  const scheduled = g.scheduled ?? 9
  if (g.halted) return ` (${g.innings}회 ${g.halted === 'called' ? '강우 콜드' : '비로 일시정지'})`
  if (g.innings > scheduled) return ` (${g.innings}회)`
  return scheduled < 9 ? ` (${scheduled}이닝 경기)` : ''
}

/** n: 그날 몇 번째 경기인지(더블헤더) */
function lastResult(r: DayReport | null | undefined, date: string | undefined, n: number, mine: string[]): HTMLElement | null {
  const g = n ? r?.myGame2 : r?.myGame
  if (!r || !g) return null
  const name = (id: string) => (g.allStar ? (id === 'AL' ? '아메리칸리그' : '내셔널리그') : id.startsWith('intl-') ? NATIONALITY_KO[id.slice(5) as Nationality] : id.startsWith('afl-') ? AFL_TEAMS[+id.slice(4)] : teamDisplayName(id, g.level))
  date ??= formatDate(r.dayIndex)
  if (g.postponed) return h('p', { className: 'event' }, `${date}: 우천으로 경기가 연기됐습니다.`)
  const home = g.allStar ? g.allStar === 'home' : mine.includes(g.home), diff = (g.homeRuns - g.awayRuns) * (home ? 1 : -1)
  // 일시정지 경기나 그 뒤 팀을 옮긴 경우에는 승패를 적지 않는다
  const outcome = g.halted === 'suspended' || !(g.allStar || home || mine.includes(g.away)) ? null : h('b', { className: diff > 0 ? 'win' : 'loss' }, diff > 0 ? '승' : diff < 0 ? '패' : '무')
  const line = g.bat ? formatBatLine(g.bat) : g.pitch ? formatPitchLine(g.pitch) : '출전하지 않았습니다'
  const side = (id: string, runs: number) => h('p', { className: 'side' }, h('span', {}, name(id)), h('strong', {}, String(runs)))
  return h('div', { className: 'event result' },
    h('p', { className: 'note' }, outcome, `${date}${gameNote(g)}${g.venue ? ` · ${g.venue}` : ''}`),
    side(g.away, g.awayRuns), side(g.home, g.homeRuns),
    h('p', {}, line),
    g.staffs ? pitcherLines(g.staffs, [name(g.away), name(g.home)]) : null)
}

/** 양 팀 투수 기록(접어 둔다). 던진 순서이고 내 선수는 굵게 */
function pitcherLines(staffs: NonNullable<NonNullable<DayReport['myGame']>['staffs']>, names: string[]): HTMLElement {
  return h('details', {}, h('summary', {}, '투수 기록'),
    ...(['away', 'home'] as const).flatMap((k, i) => [h('p', { className: 'note' }, `${names[i]} · ${staffs[k].length}명`),
      ...staffs[k].map(({ name, line: l, mine }) => {
        const mark = l.w ? '승' : l.l ? '패' : l.sv ? '세' : l.hld ? '홀' : ''
        return h('p', {}, mine ? h('b', {}, name) : name, `${mark ? ` (${mark})` : ''} ${formatPitchLine(l)} · ${l.pitches}구`)
      })]))
}


/** 비시즌 '이번 주' 항목에서 할 수 있는 일 */
function weekControls(ctx: Ctx): HTMLElement {
  const w = ctx.world!, train = offTraining(w)
  return h('div', {},
    h('div', { className: 'row' }, '이번 주 훈련: ', ...TRAIN.map(k => h('button', { className: [train.kind === k ? 'on' : '',
      boostedKinds(w).includes(k) ? 'boost' : ''].join(' ').trim(), disabled: ctx.ui.busy || validateAction(w, dayAction(k)) !== null, 'data-action': k, 'aria-pressed': String(train.kind === k),
      onclick: () => { w.me.offTraining = dayAction(k); ctx.refresh() } }, ACTION_KO[k]))),
    h('button', { className: 'danger', onclick: async () => { if (await ask('미국에서의 야구를 마칠까요? 되돌릴 수 없습니다.', '마치기')) act(ctx, () => { requestRetire(w); return '' }) } }, '미국 생활 마치기'))
}

/** 비시즌 면담에서 요청하는 것. 누르지 않으면 지금 그대로고, 이미 쓴 칸은 '완료'로 잠근다 */
function meetingControls(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.players[w.me.playerId]
  const isP = me.position === 'P'
  const axes = { ...AXIS_KO, s5: AXIS5_KO[isP ? 'pitch' : 'bat'] }
  type Axis = keyof typeof axes
  const table = { ...(isP ? PITCHER_STYLES : BATTER_STYLES), s4: MENTAL_STYLES } as unknown as Record<Axis, Record<string, { nameKo: string; descKo: string }>>
  // 옛 저장에서 고른 적 없는 4축과 투수 5축은 빈 값: '선택하세요'로 보인다(야수 5축의 빈 값은 밸런스형)
  const cur = { ...(isP ? me.pitchStyles! : me.batStyles), s4: w.me.careerStyle && w.me.careerStyle in MENTAL_STYLES ? w.me.careerStyle : '',
    s5: isP ? me.pitchStyles!.s5 ?? '' : me.batStyles.s5 ?? 'balanced' } as Record<Axis, string>
  let axis: Axis = 's1', value = cur.s1, kind: 'keep' | 'change' | 'expand' = 'keep', pos: FieldPosition = 'C'
  let role: 'starter' | 'reliever' = w.me.goal === 'reliever' ? 'reliever' : 'starter'
  const current = role
  const sel = (name: string, opts: [string, string][], v: string, on: (x: string) => void) =>
    dropdown(name, opts.map(([value, label]) => ({ value, label })), v, on)
  const button = (label: string, done: boolean, onclick: () => void) => h('button', { disabled: ctx.ui.busy || done, onclick }, done ? '완료' : label) as HTMLButtonElement
  // 고른 값에 대한 코치의 한마디. 멘탈은 말하지 않는다
  const opinion = h('p', { className: 'note' })
  const change = h('button', { onclick: () => act(ctx, () => { const r = changeStyle(w, axis,
    value); return r.ok ? axis === 's4' ? '멘탈을 바꿨습니다.' : '스타일을 바꿨습니다. 다음 시즌 초반 30일은 적응 기간입니다.' : r.reason ?? '바꿀 수 없습니다' }) }) as HTMLButtonElement
  const say = () => {
    opinion.textContent = axis === 's4' ? '' : `코치: ${styleOpinion(w, axis, value).line}`
    const done = !!w.me.styleChanged[axis]
    change.disabled = ctx.ui.busy || done; change.textContent = done ? '완료' : '바꾸기'
  }
  // 축을 바꾸면 값 목록만 갈아 끼운다
  const valueList = (): HTMLElement => dropdown('바꿀 스타일', Object.entries(table[axis]).filter(([k, v]) => !(v as { legacy?: true }).legacy || k === cur[axis]).map(([k,
    v]) => ({ value: k, label: v.nameKo, desc: v.descKo })), value = cur[axis], v => { value = v; say() })
  let valueSel = valueList()
  const axisSel = dropdown('바꿀 축', Object.keys(axes).map(k => ({ value: k, label: axes[k as Axis] })), axis, v => {
    axis = v as Axis
    const next = valueList(); valueSel.replaceWith(next); valueSel = next; say()
  })
  say()
  const roleButton = button('요청', !!w.me.roleAsked, () => act(ctx, () => { const r = requestRole(w, role); return r.ok ? '요청이 받아들여졌습니다.' : r.reason ?? '요청할 수 없습니다' }))
  const posButton = button('요청', !!w.me.posAsked, () => act(ctx, () => { if (kind === 'keep') return ''; const r = requestPosition(w, w.me.playerId, kind,
    pos); return r.ok ? '요청이 받아들여졌습니다.' : r.reason ?? '요청할 수 없습니다' }))
  roleButton.disabled ||= role === current
  posButton.disabled = true
  // 코치가 권할 만한 것이 있으면 먼저 말한다
  const proposal = w.me.styleChanged.s1 ? null : coachProposal(w)
  const named = proposal && (table.s1[proposal] as { nameKo: string }).nameKo
  return h('div', {},
    isP ? h('div', { className: 'row' }, '보직: ',
      sel('요청 보직', [['starter', '선발 투수'], ['reliever', '불펜 투수']], role, v => { role = v as typeof role; roleButton.disabled = ctx.ui.busy || !!w.me.roleAsked || role === current }),
      roleButton) : h('div', { className: 'row' }, '포지션: ',
      sel('포지션 요청 종류', [['keep', '유지'], ['expand', '확대(연습)'], ['change', '변경']], kind, v => { kind = v as typeof kind; posButton.disabled = ctx.ui.busy || !!w.me.posAsked || kind === 'keep' }),
      sel('요청 포지션', FIELD.map(p => [p, POSITION_KO[p]]), pos, v => { pos = v as FieldPosition }),
      posButton),
    named ? h('p', { className: 'note' }, `코치: ${AXIS_KO.s1}을(를) ${named}(으)로 바꿔 보는 것을 권합니다.`) : null,
    h('div', { className: 'row styles' }, '플레이스타일: ', axisSel, valueSel, change),
    opinion,
    focusControls(ctx))
}

/** 분석팀이 짚은 지난 시즌의 약점 가운데 하나를 겨울 과제로 고른다. 한 번 고르면 바꿀 수 없다 */
function focusControls(ctx: Ctx): HTMLElement {
  const w = ctx.world!, found = weaknesses(w), report = focusReport(w)
  const chosen = w.me.focus?.year === w.year ? w.me.focus : null
  const note = (text: string) => h('p', { className: 'note' }, text)
  return h('div', {},
    report ? note(`분석팀: ${report}`) : null,
    !found ? note('분석팀: 지난 시즌 기록이 적어 약점을 분석하지 못했습니다.')
      : !found.length ? note('분석팀: 지난 시즌 지표에서 리그 평균보다 나쁜 것은 없었습니다.')
      : h('div', {},
        note(found[0].minor ? '분석팀: 뚜렷한 약점은 없습니다. 굳이 고른다면 이 부분입니다.' : '분석팀이 본 지난 시즌의 약점입니다. 하나를 겨울 과제로 삼을 수 있습니다.'),
        ...found.map(x => h('div', { className: 'row' },
          h('button', { disabled: ctx.ui.busy || !!chosen, onclick: () => act(ctx, () => chooseFocus(w, x.key) ? '겨울 과제를 정했습니다.' : '과제를 정할 수 없습니다') }, chosen?.key === x.key ? '완료' : '과제로'),
          ` ${x.title} · ${x.detail}`))))
}

/** 지금 항목(또는 다시 읽는 끝난 항목)의 말하는 사람·내용·버튼 */
/** 등번호 1~99. 주인이 있거나 영구 결번이면 고를 수 없다 */
let pickedNumber: number | undefined
function numberPicker(ctx: Ctx): HTMLElement {
  const w = ctx.world!, owners = numberOwners(w), mine = w.status[w.me.playerId].number
  const cell = (n: number) => {
    const who = RETIRED_NUMBERS.includes(n) ? '영구 결번' : n !== mine ? owners.get(n)?.name : undefined
    return h('button', { type: 'button', className: n === (pickedNumber ?? mine) ? 'on' : '', 'aria-disabled': String(!!who), 'data-tip': who ?? (n === mine ? '지금 배정된 번호' : null), // disabled 버튼은 Firefox에서 말풍선이 안 떠서 aria-disabled로 막는다
      onclick: () => { if (who || ctx.ui.busy) return; pickedNumber = n; ctx.refresh() } }, String(n))
  }
  return h('div', {}, h('p', {}, pickedNumber === undefined || pickedNumber === mine ? `지금 배정된 번호: ${mine}번` : `선택한 번호: ${pickedNumber}번`),
    h('div', { className: 'numgrid' }, ...Array.from({ length: MAX_NUMBER }, (_, i) => cell(i + 1))))
}

function itemPanel(ctx: Ctx, a: Agenda, item: AgendaItem): HTMLElement {
  const w = ctx.world!, busy = ctx.ui.busy
  const current = item === currentItem(w)
  const button = (label: string, onclick: () => void, className?: string, disabled = false) => h('button', { className, disabled: busy || disabled, onclick }, label)
  const answer = (label: string, v: Parameters<Ctx['resolve']>[1], className?: string) => button(label, () => ctx.resolve(item.id, v), className)
  // 계약 선택은 계약 목록과 같은 설명을 쓴다
  const choice = current && item.kind === 'choice' ? choiceView(w) : null
  // 끝난 항목은 답할 때 남겨 둔 대화로 그때 화면을 다시 보여 준다
  const past = current ? undefined : item.answered
  const chat = current ? chatOf(w, item) : past?.chat
  const buttons = (): (HTMLElement | null)[] => {
    switch (item.kind) {
      case 'training': case 'game': case 'week': return []
      case 'announce': if (item.ref === 'invite') return [button('참가', () => ctx.intl(true), 'secondary'), button('거절', () => ctx.intl(false))]
        return [answer('확인', 'ok', 'secondary')]
      case 'chat': return TOPICS[chat!.topic].options(w, chat!).map(o => h('button', { className: 'opt', 'data-opt': o.id, disabled: busy, onclick: () => ctx.resolve(item.id, o.id) }, o.label))
      case 'position': case 'pitchOffer': case 'consent': case 'trade': return [answer('수락', 'yes', 'secondary'), answer('거절', 'no')]
      case 'choice': return [answer(choice!.yes, 'yes', 'secondary'), answer('거절', 'no'), answer('나중에', 'later')]
      // 시즌 중 FA의 기한 마지막 날에는 넘길 수 없다
      case 'talk': return [mustDecide(w) ? null : answer('나중에', 'later')]
      case 'offmeet': return [answer('면담 마치기', 'ok', 'secondary')]
      case 'earlycamp': return [answer('참가하기', 'join', 'secondary'), answer('개인 훈련하기', 'skip')]
      case 'number': return [button('이 번호로 정하기', () => { const n = pickedNumber; pickedNumber = undefined; void ctx.resolve(item.id, `pick:${n}`) }, 'secondary', pickedNumber === undefined),
        button('배정된 번호 그대로', () => { pickedNumber = undefined; void ctx.resolve(item.id, 'ok') })]
      default: return [answer('확인', 'ok', 'secondary')]
    }
  }
  // 협상 항목은 살아 있는 동안 협상 패널을 그대로 보여 준다
  const talk = item.kind === 'talk' ? w.me.talks.find(t => t.teamId === item.ref!.split(':')[1] && (t.state === 'open' || t.state === 'final')) : undefined
  if (talk) return h('section', { className: 'offer' }, ...talkBody(ctx, talk), current ? h('div', { className: 'row' }, ...buttons()) : null)
  return h('section', { className: 'offer' },
    h('h4', {}, item.from ? `${npcOf(w, item.from).name} ${ROLE_KO[item.from]}` : item.title),
    choice ? h('p', {}, h('strong', {}, choice.title)) : null,
    chat?.ctx.me ? versus(chat) : h('div', { className: 'agenda-text' }, ...checkedBody(localize(choice ? choice.text : liveText(w, item)))),
    // 그날 경기 결과와 내 성적은 경기 일정에서만 보여 준다
    item.kind === 'game' ? lastResult(a.report, a.intl === undefined ? undefined : intlHeader(w, a.intl)?.split(' · ')[0], a.items.filter(i => i.kind === 'game').indexOf(item),
      [w.me.teamId, `intl-${w.players[w.me.playerId].nationality}`, ...(w.afl ? [aflTeamId(w.afl.mine)] : [])]) : null,
    chat ? h('p', {}, `“${chatLine(chat)}”`) : null,
    chat?.topic === 'meet.team' ? chipRow(roleChips(chat.ctx)) : null,
    chat?.ctx.checks ? h('div', {}, ...checkedBody(localize(String(chat.ctx.checks)))) : null,
    past ? answeredView(item.kind, past) : null,
    item.roster ? rosterTable(item.roster) : null,
    item.groups ? awardGroups(item.groups) : null,
    item.kind === 'training' && !current && a.action ? h('p', { className: 'note' }, `선택: ${ACTION_KO[a.action.kind]}`) : null,
    current && item.kind === 'training' ? trainingPicker(ctx, a) : null,
    current && item.kind === 'week' ? weekControls(ctx) : null,
    current && item.kind === 'offmeet' ? meetingControls(ctx) : null,
    current && item.kind === 'number' ? numberPicker(ctx) : null,
    ownButtons(current, item.id, ctx.ui.unseen) ? h('div', { className: item.kind === 'chat' ? 'row list' : 'row' }, ...buttons()) : null)
}

const PICKED_KO: Partial<Record<AgendaItem['kind'], Record<string, string>>> = {
  position: { yes: '수락', no: '거절' }, pitchOffer: { yes: '수락', no: '거절' }, consent: { yes: '수락', no: '거절' }, trade: { yes: '수락', no: '거절' },
  choice: { yes: '수락', no: '거절', later: '나중에' }, earlycamp: { join: '참가하기', skip: '개인 훈련하기' },
}

/** 끝난 항목에서 고른 답. 대화는 선택지를 모두 두고 고른 것에 표시한다 */
function answeredView(kind: AgendaItem['kind'], { picked, options }: NonNullable<AgendaItem['answered']>): HTMLElement | null {
  if (options) return h('div', { className: 'row list' }, ...options.map(o => h('button', { className: o.id === picked ? 'opt picked' : 'opt', disabled: true }, o.id === picked ? `✓ ${o.label}` : o.label)))
  const label = kind === 'number' && picked.startsWith('pick:') ? `${picked.slice(5)}번` : PICKED_KO[kind]?.[picked]
  return label ? h('p', { className: 'note' }, `선택: ${label}`) : null
}

/** 항목 자신의 답 버튼을 보일지. 방금 끝난 경기·캠프 결과를 보여 주는 중이면 아래의 '확인' 하나만 둔다(항목이 아직 안 끝난 상태여도 버튼이 겹치지 않게) */
export const ownButtons = (current: boolean, itemId: string, unseenId: string | undefined): boolean => current && itemId !== unseenId


/** 시상식: 내 리그(첫 칸)는 펼치고 나머지는 접는다 */
function awardGroups([first, ...rest]: NewsGroup[]): HTMLElement {
  const list = (g: NewsGroup) => [h('h5', {}, g.head), h('ul', {}, ...g.lines.map(t => h('li', {}, t)))]
  return h('div', {}, ...list(first), ...rest.map(g => h('details', {}, h('summary', {}, `${g.head} 보기`), ...list(g))))
}

/** 입단·재면담: 경쟁자와 나를 좌우 상자로. 마지막 줄은 내 강점·약점 */
function versus({ ctx, facts }: Chat): HTMLElement {
  const box = (title: string, lines: string) => h('div', {}, h('h5', {}, title), ...lines.split('\n').map(line => h('p', {}, line)))
  return h('div', {},
    h('div', { className: 'versus' }, box(String(ctx.head), String(ctx.rivals) || '경쟁자가 없습니다'), box('나', String(ctx.me))),
    ctx.change ? h('p', {}, String(ctx.change)) : null,
    h('p', {}, facts.split('\n').at(-1)!))
}

/** 주변 사람 표의 이름을 누르면 그 사람의 말과 요청 버튼이 창으로 뜬다 */
function openPerson(ctx: Ctx, n: ReturnType<typeof formatNpcRows>[number]): void {
  const box: HTMLDialogElement = openDialog('news person', `${n.role} ${n.name}`,
    h('h3', {}, `${n.role} ${n.name}`), n.trust === null ? null : h('p', { className: 'note' }, '신뢰도 ', trustFace(n.trust, { label: true })), h('p', {}, `“${n.opinion}”`),
    asksFor(ctx.world!, n.key).length ? h('button', { type: 'button', disabled: ctx.ui.busy, onclick: () => { box.close(); openAsk(ctx, n.key) } }, '요청') : null)
}

/** 최근에 치른 경기 셋. 이번 달과 지난 달의 일정과 올해 포스트시즌에서 고른다 */
function recentGames(w: World): HTMLElement {
  const month = currentMonth(w), months = scheduleMonths(w)
  const season = months.filter(m => m <= month).slice(-2).flatMap(m => scheduleRows(w, m)).filter(r => r.past && (r.result || r.record))
    .map(r => ({ day: r.day, date: r.date, opponents: r.opponents, result: r.result, record: r.record || r.appearance }))
  const post = postRows(w).map(r => ({ day: r.day, date: formatDate(r.day), opponents: [r.opponent], result: r.result, record: r.record || r.appearance }))
  // 마이너 포스트시즌 뒤에 정규시즌을 더 뛸 수 있어 날짜순으로 섞는다
  const rows = [...season, ...post].sort((a, b) => a.day - b.day).slice(-3).reverse()
  if (!rows.length) return h('p', { className: 'note' }, '치른 경기가 없습니다.')
  return table(['날짜', '상대', '결과', '내 기록'], rows.map(r => [r.date, r.opponents.map(o => teamDisplayName(o.teamId, o.level)).filter((t, i, a) => a.indexOf(t) === i).join(', ') || '-', r.result || '-', r.record]))
}

function trainingPicker(ctx: Ctx, a: Agenda): HTMLElement {
  const w = ctx.world!, busy = ctx.ui.busy
  const act = (k: MyAction['kind']): MyAction => dayAction(k, ctx.ui.fieldingPos, ctx.ui.pitchFamily)
  const usable = (k: MyAction['kind']) => validateAction(w, act(k)) === null
  const routine = a.items.some(i => i.kind === 'game') ? w.me.routine.gameDay : w.me.routine.offDay
  const picked = (ctx.ui.selected ?? routine).kind
  const chosen = act(usable(picked) ? picked : 'rest')
  const boosted = boostedKinds(w)
  const isP = w.players[w.me.playerId].position === 'P'
  const what = (k: MyAction['kind']) => k === 'rest' ? '피로 회복' : k === 'allround' ? '전부 조금씩' : trainedRatings(isP, k).map(ratingLabel).join(' · ')
  return h('div', {},
    h('div', { className: 'trains' }, ...KINDS.map(k => h('button', { className: chosen.kind === k ? 'on' : '',
      disabled: !usable(k) || busy, 'data-action': k, 'aria-pressed': String(chosen.kind === k),
      onclick: () => { ctx.ui.selected = act(k); ctx.refresh() } }, h('b', {}, ACTION_KO[k]), h('span', {}, what(k)), h('em', {}, boosted.includes(k) && usable(k) ? '효과 상승' : '')))),
    chosen.kind === 'fielding' ? h('div', { className: 'field' }, h('span', {}, '훈련 포지션'),
      dropdown('훈련 포지션', fieldingOptions(w.players[w.me.playerId], w.status[w.me.playerId].practice).map(([value, label]) => ({ value, label })),
        ctx.ui.fieldingPos ?? w.players[w.me.playerId].position,
        v => { ctx.ui.fieldingPos = v as FieldPosition; ctx.ui.selected = act('fielding'); ctx.refresh() }, busy)) : null,
    chosen.kind === 'pitching' ? h('div', { className: 'field' }, h('span', {}, '훈련 구종 계열'),
      dropdown('훈련 구종 계열', pitchFamilyOptions(w.players[w.me.playerId]).map(([value, label]) => ({ value, label })),
        ctx.ui.pitchFamily ?? mainFamily(w.players[w.me.playerId]),
        v => { ctx.ui.pitchFamily = v as PitchFamily; ctx.ui.selected = act('pitching'); ctx.refresh() }, busy)) : null,
    h('button', { id: 'decide', className: 'primary', disabled: busy, onclick: () => ctx.chooseTraining(chosen) }, '결정'))
}

const retryOpen = (ctx: Ctx): HTMLElement => h('button', { id: 'open-day', className: 'primary', disabled: ctx.ui.busy, onclick: () => ctx.openDay() }, '다시 시도')

/** 일정 목록의 계약 줄. locked면 알림·경기 결과를 먼저 확인해야 한다. */
function contractRow(ctx: Ctx, i: { key: string; tag: string; label: string }, locked: boolean): HTMLElement {
  return h('li', {}, h('button', { disabled: locked, 'aria-current': !locked && ctx.ui.contract === i.key ? 'true' : undefined,
    onclick: () => { ctx.ui.contract = i.key; ctx.refresh() } }, h('span', {}, i.tag), i.label))
}

/** 계약 줄에서 고른 항목의 내용 상자. 끝나서 목록에서 사라졌으면 null */
function contractPanel(ctx: Ctx): HTMLElement | null {
  const w = ctx.world!, key = ctx.ui.contract
  if (!key || !contractItems(w).some(i => i.key === key)) return null
  return h('section', { className: 'offer' }, ...(key === 'choice' ? choiceBody(ctx) : talkBody(ctx, w.me.talks.find(t => `talk:${t.teamId}` === key)!)))
}

type DayParts = { list: HTMLElement | null; panel: HTMLElement; actions: HTMLElement[] }

function agendaView(ctx: Ctx, a: Agenda, mustSign: boolean, notices: HTMLElement[]): DayParts {
  const w = ctx.world!, busy = ctx.ui.busy
  // 알림이 있으면 일정 맨 앞에 두고, 확인해야 다음으로 간다
  // 방금 끝난 경기가 있으면 결과부터 보여 준다
  const unseen = a.items.find(i => i.id === ctx.ui.unseen)
  const told = !unseen && notices.length > 0
  const current = unseen ?? (told ? null : currentItem(w))
  const shown = unseen ?? a.items.find(i => i.id === ctx.ui.viewing && isDone(w, i)) ?? current
  // 내용 상자는 늘 같은 자리에 두고, 확인할 알림이 있으면 그것부터 보여 준다
  const picked = told || unseen ? null : contractPanel(ctx)
  const doneText = a.week !== undefined ? '이번 주 일정을 모두 마쳤습니다.' : a.items.length ? '오늘 일정을 모두 마쳤습니다.' : '오늘은 일정이 없습니다.'
  const panel = picked ?? (told ? h('section', { className: 'offer' }, h('h4', {}, '알림'), ...notices,
        h('div', { className: 'row' }, h('button', { id: 'seen', className: 'secondary', disabled: busy, onclick: () => { ctx.ui.lastEvents = []; ctx.ui.stopNote = ''; ctx.refresh() } }, '확인')))
        : shown ? itemPanel(ctx, a, shown) : h('section', { className: 'offer' }, h('p', { className: 'note' }, doneText)))
  // 결과·알림 확인은 내용 아래에, 날을 넘기는 버튼은 상단 줄 오른쪽에 둔다
  const actions: HTMLElement[] = []
  if (unseen) panel.append(h('button', { id: 'seen-result', className: 'primary', disabled: busy, onclick: () => {
    ctx.ui.unseen = undefined // 더블헤더 2차전은 따로 치르고 그 결과를 따로 보여 준다
    // 결과를 보여 준 항목이 아직 안 끝난 상태(다른 알림이 같이 있는 캠프 결과)면 이 버튼이 그 항목의 확인도 대신한다
    if (!isDone(w, unseen)) void ctx.resolve(unseen.id, 'ok')
    else ctx.refresh()
  } }, '확인'))
  else {
    // 자동으로 이어 붙이다 실패했을 때
    if (ctx.ui.message && a.stage === 'morning' && !a.planned && !current) panel.append(retryOpen(ctx))
    if (!told && canPlay(w)) {
      const camp = a.week !== undefined ? campDays(w) - (w.me.campDay ?? 0) : 0 // 남은 캠프 경기
      if (camp > 1) actions.push(h('button', { id: 'play-week', disabled: busy || mustSign, onclick: () => ctx.play(true) }, '이번 주 한 번에'))
      else if (a.week !== undefined && a.items.length === 1 && a.week < OFFSEASON.camp - 1) actions.push(h('button', { id: 'skip-weeks', disabled: busy, onclick: () => ctx.skipWeeks() }, '다음 일정까지'))
      actions.push(h('button', { id: 'play', className: 'primary', disabled: busy || mustSign, onclick: () => ctx.play() },
        camp > 0 ? '경기 진행' : a.week !== undefined ? '1주 진행' : a.stage === 'between' ? '2차전 진행' : a.items.some(i => i.kind === 'game') ? '경기 진행' : '다음 날'))
    }
    if (!told && canNextDay(w)) actions.push(h('button', { id: 'next-day', className: 'primary', disabled: busy, onclick: () => ctx.nextDay() }, a.week !== undefined ? '다음' : '다음 날'))
  }
  // 버튼 자리는 늘 둔다: 아직 넘길 수 없으면 흐리게 보인다
  if (!actions.length) actions.push(h('button', { className: 'primary', disabled: true }, a.items.some(i => i.kind === 'game') ? '경기 진행' : '다음 날'))
  const list = h('ul', { className: 'agenda' },
    told ? h('li', {}, h('button', { 'aria-current': 'step' }, h('span', {}, '지금'), '알림')) : null,
    ...dayRows(w, a.items).map(r => {
      if (!('item' in r)) return contractRow(ctx, r, told || !!unseen)
      const i = r.item, done = isDone(w, i), now = i === current
      return h('li', {}, h('button', { disabled: told || (unseen ? !now : !done && !now), 'aria-current': now && !picked ? 'step' : undefined,
        onclick: () => { ctx.ui.viewing = done ? i.id : undefined; ctx.ui.contract = undefined; ctx.refresh() } },
        h('span', {}, now ? '지금' : done ? '완료' : '대기'), r.label))
    }))
  return { list, panel, actions }
}

export function renderDay(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const me = w.players[w.me.playerId]
  const b = dayBrief(w)
  const offseason = w.phase === 'offseason'
  // 시즌 마지막 저녁 일정은 비시즌까지 남는다. 끝내고 '다음 날'로 지워야 첫 주 일정이 열린다
  const evening = w.agenda?.stage === 'evening' ? w.agenda : null
  // 대표팀 대회와 AFL은 비시즌 안에서 하루 일정을 그대로 쓴다
  const playing = inEvent(w)
  const agenda = w.agenda
  // FA 제안이 있으면 서명해야 진행된다. 제안이 없으면 다음 날에 새 제안이 오거나 은퇴하므로 막지 않는다
  const mustSign = mustDecide(w)
  // 시즌 중 FA 제안이 남아 있으면 빠르게 넘기기는 멈춘다
  const pendingFa = !offseason && isFreeAgent(w) && faOffers(w).length > 0
  const unfinished = (!!evening && currentItem(w) !== null) || w.agenda?.stage === 'between' // 더블헤더 2차전 전에는 넘기지 않는다
  // 실패하면 메시지가 남아 다시 열지 않는다(아래 '다시 시도')
  if (needsOpenDay(w) && !ctx.ui.busy && !ctx.ui.message) queueMicrotask(() => ctx.openDay())
  const routine = (slot: 'gameDay' | 'offDay', label: string) => h('div', { className: 'field' }, h('span', {}, label),
    dropdown(label, routineKinds(w, slot).map(k => ({ value: k, label: ACTION_KO[k] })), w.me.routine[slot].kind, v => { w.me.routine[slot] = dayAction(v as MyAction['kind']); ctx.refresh() }))
  const il = w.status[me.id].il
  // 상대 이름은 구단 이름으로 시작한다(마이너는 '… 산하 AA')
  const opponent = TEAMS.find(t => b.game?.opponent.startsWith(t.nameKo))
  const nation = nationalTeam(w)
  // 칸은 항상 둔다. 저녁에는 날짜가 넘어가 b.game이 다음 날 경기라서 그날 결과의 상대를 쓴다
  const todayGame = (): (Node | string)[] => {
    if (offseason && !playing) return ['경기가 없습니다']
    if (!evening && playing) {
      const g = eventGame(w)
      return g ? [...(w.afl ? [aflEmblem(AFL_TEAMS.indexOf(g.opponent))] : []), `${g.opponent} (${g.home ? '홈' : '원정'})`] : ['경기가 없습니다']
    }
    if (!evening) {
      const g = b.game
      if (!g) return [agenda?.items.some(i => i.kind === 'game') ? '올스타전' : '경기가 없습니다']
      const sky = g.weather ? `, ${g.weather.indoor ? '실내' : `${temp(g.weather.tempC)}${g.weather.rain ? ' 비' : ''} · ${windText(g.weather)}`}` : ''
      return [...(b.rehab ? ['재활 경기: '] : []), ...(opponent ? [emblem(opponent.id)] : []), `${g.opponent} (${g.home ? '홈' : '원정'})${sky}`]
    }
    const g = evening.report?.myGame
    if (g?.allStar) return ['올스타전']
    if (g?.home.startsWith('afl-') && w.afl) {
      const home = g.home === aflTeamId(w.afl.mine)
      const other = +(home ? g.away : g.home).slice(4)
      return [aflEmblem(other), `${AFL_TEAMS[other]} (${home ? '홈' : '원정'})`]
    }
    if (!g) return [evening.report ? '경기가 없습니다' : '-'] // 빠르게 넘기다 멈춘 저녁에는 그날 기록이 없다
    const home = g.home === b.teamId || (!!nation && g.home === `intl-${me.nationality}`), id = home ? g.away : g.home
    const intl = id.startsWith('intl-') ? NATIONALITY_KO[id.slice(5) as Nationality] : null
    return [...(g.rehab ? ['재활 경기: '] : []), ...(intl ? [] : [emblem(id)]), `${intl ?? teamDisplayName(id, g.level)} (${home ? '홈' : '원정'})${g.postponed ? ', 우천 연기' : ''}`]
  }
  // 상단 줄과 몸 상태·계약 표
  const row = kvRow
  const rows = (...r: HTMLElement[]) => h('table', { className: 'kv' }, h('tbody', {}, ...r))
  const form = formLevel(w), press = pressLevel(w.status[me.id].press)
  const status = [
    rows(row('피로', `${Math.round(b.fatigue)}/100`), row('누적 피로', `${Math.round(b.wear)}/100`), row('자신감', h('span', { className: `form-chip ${form.tone}` }, form.label)), row('부담감', h('span', { className: `form-chip ${press.tone}` }, press.label)),
      row('부상', b.injury ? `${b.injury} (${w.status[me.id].injury!.daysLeft}일 남음)` : '없음')),
  ]
  const contract = [
    h('h3', {}, '계약'),
    h('p', {}, serviceLabel(w.status[me.id]), ' · ', isFreeAgent(w) ? 'FA' : contractLine(w, me.id), il ? ` · 부상자 명단(${Math.max(1, w.dayIndex - il.sinceDay)}일째)` : '',
      recallLine(w, me.id) ? ` · ${recallLine(w, me.id)}` : ''),
  ]
  const notices = [
    ctx.ui.stopNote ? h('p', { className: 'note' }, ctx.ui.stopNote) : null,
    ...dayNotices(ctx.ui.lastEvents).map(e => h('div', { className: `event ${e.kind}` }, ...checkedBody(localize(e.text)))),
  ].flatMap(x => x ?? [])
  // FA의 답변 기한 안내. 상자가 밀리지 않게 아래에 둔다
  const reminder = isFreeAgent(w) ? h('p', { className: 'note' }, `${mustSign ? 'FA 상태입니다. 오늘 제안에 답해야 합니다.' : pendingFa ? 'FA 상태입니다. 답변 기한이 남아 있습니다.' : 'FA 상태입니다.'} 일정 목록에서 결정하세요.`) : null

  // 일정이 없는 때에도 계약은 고를 수 있다
  const idle = (): DayParts => {
    // 일정을 여는 중에는 계약 줄이 잠깐 비쳤다 바뀌지 않게 비워 둔다
    const list = needsOpenDay(w) && !ctx.ui.message ? [] : contractItems(w).map(i => contractRow(ctx, i, false))
    return { list: list.length ? h('ul', { className: 'agenda' }, ...list) : null, actions: [],
      panel: (list.length ? contractPanel(ctx) : null) ?? h('section', { className: 'offer' }, ...notices, list.length ? h('p', { className: 'note' }, '일정 목록에서 항목을 고르세요.') : null) }
  }
  const { list, panel, actions } = agenda ? agendaView(ctx, agenda, mustSign, notices) : idle()

  const skip = offseason ? null : h('details', { className: 'skip', open: fastOpen, ontoggle: (e: Event) => { fastOpen = (e.currentTarget as HTMLDetailsElement).open } },
    h('summary', {}, '넘기기 ▾'),
    h('div', { className: 'menu' },
      h('h3', {}, '빠르게 넘기기'),
      h('div', { className: 'row' }, ...FAST.map(([m, t]) => h('button', { disabled: ctx.ui.busy || pendingFa || unfinished, onclick: () => { fastOpen = false; void ctx.fast(m) } }, t))),
      h('h3', {}, '루틴 (빠르게 넘길 때 쓰는 행동, 그날 피로가 70에 닿을 것 같으면 휴식)'), routine('gameDay', '경기가 있는 날'), routine('offDay', '쉬는 날')))
  const finish = playing ? h('button', { id: 'finish-intl', disabled: ctx.ui.busy || unfinished, onclick: () => ctx.finishIntl() }, w.afl ? 'AFL 끝까지' : '대회 끝까지') : null

  // 지금 뛰는 팀의 로고: 대회 중에는 국기, AFL 중에는 AFL 팀
  const myTeam = playing ? (w.afl ? aflEmblem(w.afl.mine) : nationEmblem(me.nationality)) : isFreeAgent(w) || w.me.retired ? null : emblem(w.me.teamId)

  return h('main', { className: 'day' },
    h('header', { className: 'bar' }, h('b', {}, dayHeader(w)), h('span', {}, ...todayGame()), h('div', { className: 'actions' }, skip, finish, ...actions)),
    h('div', { className: 'line' }, ...seasonLine(w).map(([label, value]) => h('div', {}, h('small', {}, label), h('b', {}, String(value))))),
    h('div', { className: 'dcols' },
      h('div', {}, myTeam ? h('div', { className: 'myteam' }, myTeam) : null, h('h3', {}, '오늘'), list, h('h3', {}, '몸 상태'), ...status),
      h('div', {}, panel,
        !agenda && !invitePending(w) && ctx.ui.message ? retryOpen(ctx) : null,
        reminder,
        playing ? null : h('h3', {}, '최근 경기'), playing ? null : recentGames(w)),
      h('div', {}, h('h3', {}, '주변 사람'), table(['이름', '신뢰·인기'], [...formatNpcRows(w).map(n => [
        h('button', { type: 'button', className: 'link', onclick: () => openPerson(ctx, n) }, `${n.role} ${n.name}`), n.trust === null ? '-' : trustFace(n.trust)]),
        ['팬', popularityFace(w.me.popularity)]]),
        ...contract, chipRow(roleChips({ ...shownRole(w), job: shownJob(w) }, true)))))
}
