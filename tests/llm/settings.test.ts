import { DEFAULT_SETTINGS, loadSettings, LLM_KEY, sanitizeSettings, saveSettings } from '../../src/llm/settings'
import type { KeyValueStore } from '../../src/save'

const mem = (): KeyValueStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) } }

test('sanitizeSettings: 알 수 없는 담당·잘못된 URL·범위 밖 간격은 기본값', () => {
  const s = sanitizeSettings({ assign: { manager: 'bogus', coach: 'rules' }, ollamaUrl: 'javascript:alert(1)', geminiMinIntervalMs: -5, ollamaModel: '' })
  expect(s.assign.manager).toBe(DEFAULT_SETTINGS.assign.manager)
  expect(s.assign.coach).toBe('rules')
  expect(s.ollamaUrl).toBe(DEFAULT_SETTINGS.ollamaUrl)
  expect(s.geminiMinIntervalMs).toBe(DEFAULT_SETTINGS.geminiMinIntervalMs)
  expect(s.ollamaModel).toBe(DEFAULT_SETTINGS.ollamaModel)
  expect(sanitizeSettings({ ollamaUrl: '' }).ollamaUrl).toBe(DEFAULT_SETTINGS.ollamaUrl)
})
test('sanitizeSettings: 종료된 옛 기본 모델은 새 기본값으로 바꾼다', () => {
  expect(sanitizeSettings({ geminiModel: 'gemini-2.5-flash' }).geminiModel).toBe(DEFAULT_SETTINGS.geminiModel)
  expect(sanitizeSettings({ geminiModel: 'gemini-3.8-flash' }).geminiModel).toBe('gemini-3.8-flash')
})
test('sanitizeSettings: 에이전트 담당 기본은 local', () => {
  expect(sanitizeSettings(null).assign.agent).toBe('local')
})
test('loadSettings: 없거나 깨진 JSON이면 기본값', () => {
  const st = mem()
  expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
  st.setItem(LLM_KEY, '{깨짐')
  expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
})
test('saveSettings → loadSettings 왕복', () => {
  const st = mem(), s = { ...DEFAULT_SETTINGS, geminiKey: 'k', enabled: false }
  saveSettings(st, s)
  expect(loadSettings(st)).toEqual(s)
})
