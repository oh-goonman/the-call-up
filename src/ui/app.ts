import type { FieldPosition } from '../sim/types'
import { setUnits } from '../units'
import { chatOf, chooseTraining, fastAgenda, LINEUP_TALKS, nextDay, openDay, refreshLineup, resolveItem, runDay, skipWeeks, finishQuietDay, advanceEmptyDay } from '../career/agenda'
import { type FastMode } from '../career/career'
import type { CareerEvent } from '../career/events'
import { createNpcDecisions } from '../npc/decisions'
import { finishIntl } from '../career/intl/day'
import { inEvent, joinEvent } from '../career/event-day'
import { createRouter, type Router } from '../llm/route'
import { loadSettings, sanitizeSettings, saveSettings, type LlmSettings } from '../llm/settings'
import type { MyAction, World } from '../career/world'
import { ADMIN_SLOTS, clearArchives, currentSlot, inAdmin, loadWorld, saveWorld, type KeyValueStore } from '../save'
import { h } from './dom'
import type { PitchFamily } from '../sim/repertoire'
import { fastNotices, markRead, STOP_KO, unread } from './format'
import { progressDone, progressStart } from './progress'
import { renderAgent } from './screens/agent'
import { renderCreate } from './screens/create'
import { renderDay } from './screens/day'
import { renderEnd } from './screens/end'
import { renderOnboard } from './screens/onboard'
import { noteFresh, renderInbox } from './screens/inbox'
import { renderLeague } from './screens/league'
import { renderSchedule } from './screens/schedule'
import { renderMarket } from './screens/market'
import { renderRoster } from './screens/roster'
import { renderRecords } from './screens/records'
import { renderAnalysis } from './screens/analysis'
import { renderSettings } from './screens/settings'
import { renderAdmin } from './screens/admin'
import { dropUndo, prepareUndo, restoreUndo } from './admin-undo'
import { ADMIN_EVENTS, runAdmin, runEdit, skipToOffseason } from '../career/admin'
import { applyEdit, createPreset, type Edit } from '../career/admin-player'
import { renderStart, startNav } from './screens/start'
import { sideNav, teamAccent, teamColor, topBar } from './shell'
import { hideTip, installTips } from './tooltip'
import { TOUR, tourBox } from './tour'

export type Screen = 'start' | 'create' | 'day' | 'schedule' | 'records' | 'league' | 'roster' | 'market' | 'agent' | 'analysis' | 'inbox' | 'onboard' | 'settings' | 'admin'
type UiState = { screen: Screen; message: string; busy: boolean; lastEvents: CareerEvent[]; stopNote: string; selected: MyAction | null; viewing?: string; unseen?: string; marketTab?: 'fa' | 'payroll'; inboxTab?: 'market' | 'office' | 'club'; tour?: number; rosterTab?: 'mine' | 'forty'; rosterSort?: { col: number; dir: 1 | -1 }; contract?: string; clubView?: boolean; fieldingPos?: FieldPosition; pitchFamily?: PitchFamily; adminForce?: boolean; adminPicked?: Record<string, string>; adminLog?: string[]; adminDraft?: Edit }
export type Ctx = {
  world: World | null; store: KeyValueStore; ui: UiState
  go(screen: Screen): void; refresh(): void; say(message: string): void; setWorld(w: World | null): void
  /** 하루 진행 같은 비동기 동작: 중복 클릭을 막고, 끝나면 자동 저장하고 다시 그린다. */
  run(fn: () => Promise<void>): Promise<void>
  settings: LlmSettings; setSettings(s: LlmSettings): void; router: Router
  /** 요청을 마친 뒤 저장하고 다시 그린다. relineup이면 오늘 라인업도 다시 짠다 */
  afterRequest(relineup: boolean): Promise<void>
  openDay(): Promise<void>; chooseTraining(action: MyAction): Promise<void>; resolve(id: string, answer: string): Promise<void>
  play(wholeWeek?: boolean): Promise<void>; nextDay(): Promise<void>; skipWeeks(): Promise<void>; fast(mode: FastMode): Promise<void>
  intl(join: boolean): Promise<void>; finishIntl(): Promise<void>
  /** 관리자 모드: 상황을 만들고, 만들기 전으로 되돌린다 */
  admin(id: string, option: string): Promise<void>; adminUndo(): Promise<void>
  adminEdit(edit: Edit): Promise<void>; adminSkip(): Promise<void>; adminReset(): Promise<void>
}

const TABS: [Screen, string][] = [['day', '하루'], ['schedule', '일정'], ['records', '기록'], ['league', '순위'], ['roster', '선수단'], ['market', '이적시장'], ['agent', '에이전트'], ['analysis', '분석'],
  ['inbox', '소식함'], ['settings', '설정']]

export function mountApp(root: HTMLElement, store: KeyValueStore): void {
  installTips()
  const ui: UiState = { screen: 'start', message: '', busy: false, lastEvents: [], stopNote: '', selected: null }
  let world: World | null = null
  let settings = loadSettings(store)
  const router = createRouter(() => settings)
  const decide = (fast = false) => createNpcDecisions(world!, router, { fast })

  // 다시 그려도 하루 화면의 내용 상자는 보던 곳에 둔다. 제목이 바뀌면 다른 내용이라 위에서 시작한다
  const contentBox = () => root.querySelector<HTMLElement>('.dcols section.offer')
  const render = () => {
    hideTip() // 가리키던 요소가 사라진다
    const old = contentBox(), kept = old && { top: old.scrollTop, head: old.querySelector('h3, h4')?.textContent }
    root.replaceChildren()
    const ctx = ctxOf()
    // 화면 안내 중에는 안내하는 탭을 띄우고 화면 조작을 막는다
    const touring = !!world?.me.tour && !['start', 'onboard', 'create'].includes(ui.screen), step = ui.tour ?? 0
    if (touring) ui.screen = TOUR[step].screen
    setUnits(settings.units) // 화면 단위(그리기 전에)
    globalThis.document?.documentElement.style.setProperty('--team', teamColor(['start', 'onboard', 'create'].includes(ui.screen) ? null : world))
    globalThis.document?.documentElement.style.setProperty('--accent', teamAccent(['start', 'onboard', 'create'].includes(ui.screen) ? null : world))
    if (world?.me.retired && !['start', 'onboard', 'create', 'settings', 'admin'].includes(ui.screen)) root.append(renderEnd(ctx)) // 끝난 저장은 메뉴 없이 마무리 화면만
    else if (ui.screen === 'start') root.append(...renderStart(ctx))
    else if (ui.screen === 'onboard') root.append(...renderOnboard(ctx))
    else if (ui.screen === 'create') root.append(...renderCreate(ctx))
    else if (world || ui.screen === 'settings') { // 설정은 월드 없이도 연다
      if (world) {
        const unreadBefore = ui.screen === 'inbox' ? world.news.filter(n => !n.read) : []
        if (!touring && markRead(world, ui.screen, ui.inboxTab ?? 'market')) { noteFresh(unreadBefore.filter(n => n.read)); void autosave() } // 안내로 지나간 탭은 읽은 것으로 치지 않는다
        const count: Partial<Record<Screen, number>> = unread(world)
        root.append(sideNav(world, (inAdmin(store) ? [...TABS, ['admin', '관리자'] as [Screen, string]] : TABS).map(([s, label]) => h('button', { className: s === ui.screen ? 'tab on' : 'tab', disabled: ui.busy || touring, onclick: () => go(s) }, label,
          count[s] ? h('span', { className: 'badge', 'aria-label': `새 알림 ${count[s]}건` }, count[s]! > 99 ? '99+' : String(count[s])) : null))), ...(ui.screen === 'day' ? [] : [topBar(world, () => go('day'), ui.busy || touring)])) // 하루 화면의 상단 줄은 버튼이 있어 그 화면이 그린다
      } else root.append(startNav(ctx, true)) // 처음 화면에서 연 설정은 처음 화면의 메뉴를 그대로 둔다
      const body = { day: renderDay, schedule: renderSchedule, records: renderRecords, league: renderLeague, roster: renderRoster, market: renderMarket, agent: renderAgent, analysis: renderAnalysis,
        inbox: renderInbox, settings: renderSettings, admin: renderAdmin }[ui.screen]
      const main = body(ctx)
      // 안내 중에는 누를 것만 잠근다. main을 통째로 inert로 두면 목록이 휠로 스크롤되지 않는다
      if (touring) for (const el of main.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a, [tabindex]')) el.inert = true
      root.append(main)
      if (touring) root.append(tourBox(step, n => { ui.tour = n; render() }, () => {
        delete world!.me.tour; ui.tour = undefined; ui.screen = 'day'; render(); void autosave()
      }))
    }
    if (ui.message) root.append(h('p', { className: 'msg', role: 'status' }, ui.message))
    const box = contentBox()
    if (box && kept && box.querySelector('h3, h4')?.textContent === kept.head) box.scrollTop = kept.top
  }
  // 처음 화면으로 돌아가면 하던 게임은 메모리에서 내린다(저장은 이미 되어 있다). 그대로 두면 처음 화면에서 연 설정이 게임 메뉴를 같이 띄워 이어하기 없이 들어갈 수 있다
  const go = (screen: Screen) => { if (ui.busy) return; ui.screen = screen; ui.message = ''; if (screen === 'start') { world = null; take() } render() }
  // 압축이 비동기라 저장이 겹치면 옛 상태가 뒤에 써질 수 있어 한 줄로 세운다
  let saving = Promise.resolve()
  const autosave = () => (saving = saving.then(async () => {
    if (!world) return
    try { await saveWorld(store, world) } catch (e) { ui.message = e instanceof Error ? e.message : '저장하지 못했습니다' }
  }))
  // 동작이 중간에 실패하면 반쯤 바뀐 상태를 버린다. 그대로 두면 다음 저장에 굳는다
  const restore = async () => {
    await saving
    const r = await loadWorld(store)
    if (r?.ok) { world = r.world; take() }
  }
  const run = async (fn: () => Promise<void>) => {
    if (ui.busy) return
    ui.busy = true; ui.message = ''; render(); progressStart()
    // 시뮬레이션은 화면을 붙잡으므로 표시를 먼저 그리게 한 번 쉰다
    await new Promise(r => setTimeout(r, 30))
    try { await fn(); await autosave(); progressDone(true) } catch (e) { await restore(); ui.message = e instanceof Error ? e.message : String(e); progressDone(false) }
    ui.busy = false; render()
  }
  const take = (events: CareerEvent[] = [], note = '') => {
    ui.lastEvents = events; ui.stopNote = note; ui.selected = null; ui.viewing = undefined; ui.unseen = undefined; ui.contract = undefined; ui.clubView = false; ui.adminDraft = undefined
  }
  const open = async () => { await openDay(world!, decide()) }
  /** 관리자 모드의 변경: 되돌릴 거리를 남기고 결과를 적는다. 실패하면 run이 저장에서 다시 읽는다 */
  const change = (label: string, title: string, fn: () => Promise<{ done: string[]; problems: string[] }>) => {
    const log = (text: string) => { ui.adminLog = [`${title} — ${text}`, ...(ui.adminLog ?? [])].slice(0, 20) }
    return run(async () => {
      const keepUndo = await prepareUndo(store, world!, label)
      try {
        const r = await fn()
        await keepUndo()
        take()
        log([...r.done, ...r.problems.map(p => `명단 이상: ${p}`)].join(' / '))
      } catch (e) {
        console.error(e)
        log(`오류: ${e instanceof Error ? e.message : String(e)}`)
        throw e
      }
    })
  }
  const endQuiet = async () => { const events = await finishQuietDay(world!, decide()); if (events) take(events) }
  const ctxOf = (): Ctx => ({
    world, store, ui, settings, router, setSettings: s => { settings = sanitizeSettings(s); saveSettings(store, settings) }, go, refresh: render, say: m => { ui.message = m; render() },
    setWorld: w => { world = w; if (w && !w.me.role && !w.me.debut) w.me.review = true; take(); ui.fieldingPos = undefined; ui.pitchFamily = undefined; void autosave() }, // 새로 만들거나 불러온 게임은 바로 저장한다
    run,
    // 화면이 자동으로 부른다. 직전 진행의 요약·이벤트는 남긴다
    afterRequest: relineup => run(async () => { if (relineup) await refreshLineup(world!, decide()) }),
    openDay: () => run(open),
    chooseTraining: action => run(async () => { await chooseTraining(world!, action); ui.selected = null; ui.viewing = undefined; ui.contract = undefined; await endQuiet() }),
    resolve: (id, answer) => run(async () => {
      const item = world!.agenda?.items.find(i => i.id === id), trade = item?.kind === 'trade'
      const topic = item && chatOf(world!, item)?.topic // 오늘 라인업을 바꾸는 면담의 답이면 아래에서 라인업을 다시 짠다
      resolveItem(world!, id, answer); ui.viewing = undefined; ui.contract = undefined
      if (topic && LINEUP_TALKS.includes(topic) && world!.agenda?.stage === 'morning') await refreshLineup(world!, decide())
      if (trade) ui.message = world!.news.at(-1)!.text
      // 이적·통보·계약 선택에 답한 아침은 openDay를 다시 불러야 나머지 일정이 붙는다. 실패해도 대답은 남게 먼저 저장한다
      if (world!.agenda?.stage === 'morning') { await autosave(); await open(); await endQuiet() }
    }),
    play: wholeWeek => run(async () => {
      const a = world!.agenda!
      const empty = !a.items.length && a.week === undefined
      const camps = a.items.filter(i => i.kind === 'camp').length
      take(empty ? await advanceEmptyDay(world!, decide()) : await runDay(world!, decide(), wholeWeek))
      // 방금 치른 경기는 결과를 확인해야 다음 일정으로 넘어간다
      // 더블헤더는 1차전을 치르고 멈추므로(between) 저녁에 2차전 결과가 있으면 그것이 방금 치른 경기다
      const done = world!.agenda, games = done?.items.filter(i => i.kind === 'game') ?? []
      if (done?.report?.myGame) ui.unseen = (done.stage === 'evening' && done.report.myGame2 ? games.at(-1) : games[0])?.id
      // 캠프 주도 같다: 방금 치른 캠프 경기 결과를 확인하면 시즌처럼 '일정을 모두 마쳤습니다' 화면이 된다
      const campItems = world!.agenda?.items.filter(i => i.kind === 'camp') ?? []
      if (campItems.length > camps) ui.unseen = campItems.at(-1)!.id
      if (empty && !world!.agenda && (world!.phase !== 'offseason' || inEvent(world!)) && !world!.me.retired) { await autosave(); await open() }
    }),
    skipWeeks: () => run(async () => { take(await skipWeeks(world!, decide())) }),
    nextDay: () => run(async () => {
      take(nextDay(world!))
      if ((world!.phase !== 'offseason' || inEvent(world!)) && !world!.me.retired) { await autosave(); await openDay(world!, decide()) }
    }),
    fast: mode => run(async () => {
      const before = new Set(world!.news)
      const r = await fastAgenda(world!, mode, decide(true))
      take(fastNotices(world!, before, r.events, r.told), `${r.days}일 진행 · ${STOP_KO[r.stoppedFor]}`)
    }),
    intl: join => run(async () => {
      take(joinEvent(world!, join))
      delete world!.agenda // 발표 항목만 있던 일정
      if (inEvent(world!)) { await autosave(); await openDay(world!, decide()) }
    }),
    finishIntl: () => run(async () => { take(await finishIntl(world!, decide(true))) }),
    admin: (id, option) => {
      const force = !!ui.adminForce, label = ADMIN_EVENTS.find(e => e.id === id)!.label
      return change(label, force ? `${label} (조건 무시)` : label, () => runAdmin(world!, decide(), id, option, force))
    },
    adminEdit: async edit => {
      // 틀린 값은 실행 전에 알린다. 실행 중에 실패하면 저장을 다시 읽으며 고치던 값도 사라진다
      try { applyEdit(structuredClone(world!), edit) } catch (e) { ui.message = e instanceof Error ? e.message : String(e); return render() }
      await change('선수 조절', '선수 조절', () => runEdit(world!, decide(), edit))
    },
    adminSkip: () => change('비시즌으로 건너뛰기', '비시즌으로 건너뛰기', async () => {
      await skipToOffseason(world!, () => new Promise(r => setTimeout(r)))
      return { done: ['비시즌 첫 주에 닿았습니다'], problems: [] }
    }),
    adminReset: () => run(async () => {
      await saving
      const slot = currentSlot(store), kind = slot === ADMIN_SLOTS.pitcher ? 'pitcher' : 'hitter'
      await clearArchives(store, slot); await dropUndo(store, slot)
      world = createPreset(kind)
      take()
      ui.adminLog = ['처음 상태로 되돌렸습니다']
    }),
    adminUndo: () => run(async () => {
      await saving
      world = await restoreUndo(store, world!)
      take()
      ui.adminLog = ['되돌렸습니다', ...(ui.adminLog ?? [])].slice(0, 20)
    }),
  })
  render()
}
