import type { FieldPosition } from '../sim/types'
import { advanceWeek, fastForward, stepDay, type FastMode } from '../career/career'
import type { CareerEvent } from '../career/events'
import { createNpcDecisions } from '../npc/decisions'
import { createRouter, type Router } from '../llm/route'
import { loadSettings, sanitizeSettings, saveSettings, type LlmSettings } from '../llm/settings'
import type { DayReport } from '../career/day'
import type { MyAction, World } from '../career/world'
import { saveWorld, type KeyValueStore } from '../save'
import { h } from './dom'
import { STOP_KO } from './format'
import { renderContract } from './screens/contract'
import { renderCreate } from './screens/create'
import { renderDay } from './screens/day'
import { renderInbox } from './screens/inbox'
import { renderLeague } from './screens/league'
import { renderRecords } from './screens/records'
import { renderSettings } from './screens/settings'
import { renderStart } from './screens/start'

export type Screen = 'start' | 'create' | 'day' | 'records' | 'league' | 'contract' | 'inbox' | 'settings'
export type UiState = { screen: Screen; message: string; busy: boolean; lastReport: DayReport | null; lastEvents: CareerEvent[]; stopNote: string; selected: MyAction | null; fieldingPos?: FieldPosition }
export type Ctx = {
  world: World | null; store: KeyValueStore; ui: UiState
  go(screen: Screen): void; refresh(): void; say(message: string): void; setWorld(w: World | null): void
  /** 하루 진행 같은 비동기 동작: 중복 클릭을 막고, 끝나면 자동 저장하고 다시 그린다. */
  run(fn: () => Promise<void>): Promise<void>
  settings: LlmSettings; setSettings(s: LlmSettings): void; router: Router
  step(action: MyAction): Promise<void>; fast(mode: FastMode): Promise<void>; week(): Promise<void>
}

const TABS: [Screen, string][] = [['day', '하루'], ['records', '기록'], ['league', '팀·리그'], ['contract', '계약'], ['inbox', '소식함'], ['settings', '설정']]

export function mountApp(root: HTMLElement, store: KeyValueStore): void {
  const ui: UiState = { screen: 'start', message: '', busy: false, lastReport: null, lastEvents: [], stopNote: '', selected: null }
  let world: World | null = null
  let settings = loadSettings(store)
  const router = createRouter(() => settings)
  const decide = (fast = false) => createNpcDecisions(world!, router, { fast })

  const render = () => {
    root.replaceChildren()
    const ctx = ctxOf()
    if (ui.screen === 'start') root.append(renderStart(ctx))
    else if (ui.screen === 'create') root.append(renderCreate(ctx))
    else if (world || ui.screen === 'settings') { // 설정은 월드 없이도 연다
      if (world) root.append(h('nav', {}, ...TABS.map(([s, label]) => h('button', { className: s === ui.screen ? 'tab on' : 'tab', disabled: ui.busy, onclick: () => go(s) }, label))))
      const body = { day: renderDay, records: renderRecords, league: renderLeague, contract: renderContract, inbox: renderInbox, settings: renderSettings }[ui.screen]
      root.append(body(ctx))
    }
    if (ui.busy) root.append(h('p', { className: 'note' }, '진행 중…'))
    if (ui.message) root.append(h('p', { className: 'msg', role: 'status' }, ui.message))
  }
  const go = (screen: Screen) => { if (ui.busy) return; ui.screen = screen; ui.message = ''; render() }
  const autosave = async () => {
    if (!world) return
    try { await saveWorld(store, world) } catch (e) { ui.message = e instanceof Error ? e.message : '저장하지 못했습니다' }
  }
  const run = async (fn: () => Promise<void>) => {
    if (ui.busy) return
    ui.busy = true; ui.message = ''; render()
    try { await fn(); await autosave() } catch (e) { ui.message = e instanceof Error ? e.message : String(e) }
    ui.busy = false; render()
  }
  const take = (events: CareerEvent[], report: DayReport | null, note = '') => {
    ui.lastReport = report; ui.lastEvents = events; ui.stopNote = note; ui.selected = null
  }
  const ctxOf = (): Ctx => ({
    world, store, ui, settings, router, setSettings: s => { settings = sanitizeSettings(s); saveSettings(store, settings) }, go, refresh: render, say: m => { ui.message = m; render() },
    setWorld: w => { world = w; ui.lastReport = null; ui.lastEvents = []; ui.stopNote = ''; ui.selected = null; ui.fieldingPos = undefined },
    run,
    step: action => run(async () => { const r = await stepDay(world!, action, decide()); take(r.events, r.report) }),
    fast: mode => run(async () => {
      const before = world!.dayIndex
      const events: CareerEvent[] = []
      const r = await fastForward(world!, mode, decide(true))
      events.push(...world!.news.slice(-Math.min(world!.news.length, 5)).map(n => ({ kind: 'news' as const, text: n.text })))
      take(events, null, `${world!.dayIndex - before}일 진행 · ${STOP_KO[r.stoppedFor]}`)
    }),
    week: () => run(async () => { take(await advanceWeek(world!, decide()), null) }),
  })
  render()
}
