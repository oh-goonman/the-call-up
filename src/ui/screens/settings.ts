import { currentSlot, freeSlot, saveWorld, exportGame } from '../../save'
import type { Ctx } from '../app'
import { h } from '../dom'
import { savePicker } from './start'
import { openArchive } from '../archive-dialog'
import { dropdown } from '../dropdown'
import { TASKS } from '../../llm/settings'
import type { Provider, TaskKind } from '../../llm/route'
import { settingsErrors } from '../format'
import type { LlmSettings } from '../../llm/settings'
import { keysOf } from '../../util'
import { tabbed } from '../shell'
import { progressDone, progressStart } from '../progress'
import { KRW_PER_USD, type Units } from '../../units'

const TASK_KO: Record<TaskKind, string> = { manager: '감독', front: '프런트', medical: '메디컬', media: '미디어·팬' }
const WHO_KO: Record<Provider | 'rules', string> = { gemini: 'Gemini', local: '로컬 모델', rules: '규칙' }

let draft: LlmSettings | null = null
function llmPanel(ctx: Ctx): HTMLElement {
  const d = (draft ??= structuredClone(ctx.settings)) // 입력 중인 값. 저장 버튼을 눌러야 반영되고, 다시 그려도 지워지지 않는다
  const status = h('p', { className: 'note' })
  const text = (label: string, get: () => string, set: (v: string) => void, type = 'text') =>
    h('label', { className: 'field' }, h('span', {}, label), h('input', { type, value: get(), autocomplete: 'off', oninput: (e: Event) => set((e.target as HTMLInputElement).value) }))
  let checking = false
  const ping = (p: Provider) => async () => {
    if (checking) return
    checking = true
    status.textContent = p === 'local' ? '로컬 모델의 추론 응답을 확인 중… 첫 로딩과 추론으로 최대 3분 걸릴 수 있습니다.' : '확인 중…'
    try { status.textContent = (await ctx.router.ping(p)) ?? `${WHO_KO[p]}: 연결됐습니다` }
    finally { checking = false }
  }
  let saving = false
  const save = async () => { // 저장은 순식간이라 문구 대신 인게임 진행 표시(원이 체크로 바뀜)로 알린다
    const e = settingsErrors(d)
    if (e.length) return ctx.say(e.join(' '))
    if (saving) return
    saving = true
    progressStart()
    try { ctx.setSettings({ ...d, units: ctx.settings.units, admin: ctx.settings.admin }); draft = null; await new Promise(r => setTimeout(r, 350)); progressDone(true) }
    catch (err) { progressDone(false); ctx.say(err instanceof Error ? err.message : '저장하지 못했습니다') }
    finally { saving = false }
  }
  return h('section', {}, h('h3', {}, 'LLM'),
    h('label', {}, h('input', { type: 'checkbox', checked: d.enabled, onchange: (e: Event) => { d.enabled = (e.target as HTMLInputElement).checked } }), ' LLM 사용(끄면 모든 결정이 규칙으로 처리됩니다)'),
    h('table', { className: 'assign' }, h('tbody', {}, ...TASKS.map(t => h('tr', {}, h('td', {}, `${TASK_KO[t]} 담당`),
      h('td', {}, dropdown(`${TASK_KO[t]} 담당`, keysOf(WHO_KO).map(k => ({ value: k, label: WHO_KO[k] })), d.assign[t], v => { d.assign[t] = v as Provider | 'rules' })))))),
    text('Gemini API 키', () => d.geminiKey, v => { d.geminiKey = v }, 'password'),
    text('Gemini 모델', () => d.geminiModel, v => { d.geminiModel = v }),
    text('Gemini 호출 간격(ms)', () => String(d.geminiMinIntervalMs), v => { d.geminiMinIntervalMs = v.trim() === '' ? Number.NaN : Number(v) }),
    text('Ollama 주소', () => d.ollamaUrl, v => { d.ollamaUrl = v }),
    text('Ollama 모델', () => d.ollamaModel, v => { d.ollamaModel = v }),
    h('div', { className: 'row' },
      h('button', { className: 'secondary', onclick: save }, 'LLM 설정 저장'),
      h('button', { onclick: ping('local') }, '로컬 연결 확인(저장한 설정)'), h('button', { onclick: ping('gemini') }, 'Gemini 연결 확인(저장한 설정)')),
    status,
    h('p', { className: 'note' }, '무료 플랜에서는 보낸 내용이 Google 제품 개선에 쓰일 수 있습니다(보내는 내용은 게임 상태뿐입니다).'),
    h('p', { className: 'note' }, 'Gemini 키는 이 브라우저에만 저장되며 저장 파일·내보내기에는 들어가지 않습니다. 이 페이지를 공개 배포하면 키가 노출됩니다.'),
    h('p', { className: 'note' }, 'Ollama를 쓰려면 환경 변수 OLLAMA_ORIGINS에 이 페이지 주소를 설정해야 합니다.'))
}

/** 단위 설정의 줄: 항목, 이름, 고를 값 */
const UNIT_ROWS: [keyof Units, string, [string, string][]][] = [
  ['distance', '거리', [['ft', '피트 (ft)'], ['m', '미터 (m)']]],
  ['speed', '속도', [['mph', 'mph'], ['kmh', 'km/h']]],
  ['money', '금액', [['usd', '달러'], ['krw', '원']]],
  ['temp', '기온', [['f', '화씨 (°F)'], ['c', '섭씨 (°C)']]],
]

export function renderSettings(ctx: Ctx): HTMLElement {
  const w = ctx.world // 시작 화면에서 열면 null
  const pick = savePicker(ctx, () => (w ? currentSlot : freeSlot)(ctx.store)) // 게임 중이면 지금 칸을 덮어쓴다
  return tabbed('settings', null,
    h('h3', {}, '저장'),
    h('div', { className: 'row' },
      w && h('button', { disabled: ctx.ui.busy, onclick: async () => { try { await saveWorld(ctx.store,
        w); ctx.say('저장했습니다') } catch (e) { ctx.say(e instanceof Error ? e.message : '저장하지 못했습니다') } } }, '지금 저장'),
      w && h('button', { id: 'export', disabled: ctx.ui.busy, onclick: async () => {
        let text: string
        try { text = await exportGame(ctx.store, w) } catch { return ctx.say('기록 보관소를 읽지 못해 내보내지 못했습니다.') }
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
        const a = h('a', { href: url, download: `baseball-career-${w.players[w.me.playerId].name}-${w.year}.json` })
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000) // 바로 해제하면 일부 브라우저에서 다운로드가 취소된다
      } }, '파일로 내보내기'),
      h('button', { disabled: ctx.ui.busy, onclick: () => pick.click() }, '파일 불러오기'), pick,
      w && h('button', { disabled: ctx.ui.busy, onclick: () => openArchive(w, ctx.store) }, '기록 보관소 열기')),
    h('h3', {}, '단위'),
    ...UNIT_ROWS.map(([key, label, options]) => h('div', { className: 'field' }, h('span', {}, label), dropdown(label, options.map(([value, text]) => ({ value, label: text })), ctx.settings.units[key],
      v => { ctx.setSettings({ ...ctx.settings, units: { ...ctx.settings.units, [key]: v } }); ctx.refresh() }))),
    h('p', { className: 'note' }, `원은 1달러 = ${KRW_PER_USD.toLocaleString('ko-KR')}원으로 바꿔 보여 줍니다. 계약 협상에서 입력하는 금액은 달러(만 달러) 그대로입니다.`),
    h('h3', {}, '기타'),
    h('div', { className: 'row' },
      w && h('button', { disabled: ctx.ui.busy, onclick: () => { w.me.tour = true; ctx.ui.tour = 0; ctx.refresh() } }, '화면 안내 다시 보기'),
      h('button', { disabled: ctx.ui.busy, onclick: () => ctx.go('start') }, '처음 화면으로')),
    h('label', {}, h('input', { type: 'checkbox', checked: ctx.settings.admin, onchange: (e: Event) => { ctx.setSettings({ ...ctx.settings, admin: (e.target as HTMLInputElement).checked }); ctx.refresh() } }),
      ' 관리자 모드(상황을 바로 만들어 확인하는 탭을 보입니다)'),
    llmPanel(ctx))
}
