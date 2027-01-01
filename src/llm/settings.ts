import type { KeyValueStore } from '../save'
import type { Provider, TaskKind } from './route'
import { isObj } from '../util'
import { readUnits, US_UNITS, type Units } from '../units'

export type LlmSettings = {
  enabled: boolean
  assign: Record<TaskKind, Provider | 'rules'>
  geminiKey: string; geminiModel: string; geminiMinIntervalMs: number
  ollamaUrl: string; ollamaModel: string
  units: Units   // 화면 단위(항목마다 따로)
  admin: boolean // 관리자 모드 탭을 보인다
}
export const LLM_KEY = 'baseball-career-llm'
export const TASKS: TaskKind[] = ['manager', 'front', 'medical', 'media']
export const DEFAULT_SETTINGS: LlmSettings = {
  enabled: true,
  assign: { manager: 'gemini', front: 'gemini', medical: 'local', media: 'local' },
  geminiKey: '', geminiModel: 'gemini-3.5-flash-lite', geminiMinIntervalMs: 4000,
  ollamaUrl: 'http://localhost:11434', ollamaModel: 'qwen3.5:9b',
  units: US_UNITS,
  admin: false,
}

const str = (x: unknown, d: string) => (typeof x === 'string' && x.trim() ? x.trim() : d)
const httpUrl = (x: unknown, d: string) => { const s = str(x, d); return /^https?:\/\/\S+$/i.test(s) ? s : d }

/** 저장된 값이나 입력이 이상하면 항목별로 기본값으로 바꾼다. */
export function sanitizeSettings(raw: unknown): LlmSettings {
  const r = isObj(raw) ? raw : {}
  const a = isObj(r.assign) ? r.assign : {}
  const assign = { ...DEFAULT_SETTINGS.assign }
  for (const t of TASKS) if (a[t] === 'gemini' || a[t] === 'local' || a[t] === 'rules') assign[t] = a[t]
  const iv = r.geminiMinIntervalMs
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_SETTINGS.enabled,
    assign,
    geminiKey: typeof r.geminiKey === 'string' ? r.geminiKey.trim() : '',
    // 옛 기본값은 새 사용자에게 막혀 404가 난다
    geminiModel: str(r.geminiModel === 'gemini-2.5-flash' ? '' : r.geminiModel, DEFAULT_SETTINGS.geminiModel),
    geminiMinIntervalMs: typeof iv === 'number' && Number.isFinite(iv) && iv >= 0 && iv <= 60_000 ? iv : DEFAULT_SETTINGS.geminiMinIntervalMs,
    ollamaUrl: httpUrl(r.ollamaUrl, DEFAULT_SETTINGS.ollamaUrl),
    ollamaModel: str(r.ollamaModel, DEFAULT_SETTINGS.ollamaModel),
    units: readUnits(r.units),
    admin: r.admin === true,
  }
}

export function loadSettings(store: KeyValueStore): LlmSettings {
  const text = store.getItem(LLM_KEY)
  if (text === null) return sanitizeSettings(null)
  try { return sanitizeSettings(JSON.parse(text)) } catch { return sanitizeSettings(null) }
}

export function saveSettings(store: KeyValueStore, s: LlmSettings): void {
  store.setItem(LLM_KEY, JSON.stringify(s))
}
