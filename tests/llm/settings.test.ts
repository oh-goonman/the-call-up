import { DEFAULT_SETTINGS, loadSettings, LLM_KEY, sanitizeSettings, saveSettings } from '../../src/llm/settings'
import { dist, money, setUnits, speed, temp } from '../../src/units'
import type { KeyValueStore } from '../../src/save'

const mem = (): KeyValueStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) } }

test('sanitizeSettings: 알 수 없는 담당·잘못된 URL·범위 밖 간격은 기본값', () => {
  const s = sanitizeSettings({ assign: { manager: 'bogus', front: 'rules' }, ollamaUrl: 'javascript:alert(1)', geminiMinIntervalMs: -5, ollamaModel: '' })
  expect(s.assign.manager).toBe(DEFAULT_SETTINGS.assign.manager)
  expect(s.assign.front).toBe('rules')
  expect(s.ollamaUrl).toBe(DEFAULT_SETTINGS.ollamaUrl)
  expect(s.geminiMinIntervalMs).toBe(DEFAULT_SETTINGS.geminiMinIntervalMs)
  expect(s.ollamaModel).toBe(DEFAULT_SETTINGS.ollamaModel)
  expect(sanitizeSettings({ ollamaUrl: '' }).ollamaUrl).toBe(DEFAULT_SETTINGS.ollamaUrl)
})
test('sanitizeSettings: 종료된 옛 기본 모델은 새 기본값으로 바꾼다', () => {
  expect(sanitizeSettings({ geminiModel: 'gemini-2.5-flash' }).geminiModel).toBe(DEFAULT_SETTINGS.geminiModel)
  expect(sanitizeSettings({ geminiModel: 'gemini-3.8-flash' }).geminiModel).toBe('gemini-3.8-flash')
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
test('단위는 항목마다 따로 고르고, 한꺼번에 고르던 옛 값은 네 항목에 옮긴다', () => {
  expect(sanitizeSettings({ units: 'metric' }).units).toEqual({ distance: 'm', speed: 'kmh', money: 'krw', temp: 'c' })
  expect(sanitizeSettings({ units: 'us' }).units).toEqual(DEFAULT_SETTINGS.units)
  expect(sanitizeSettings({ units: { temp: 'c', speed: 'knot' } }).units).toEqual({ ...DEFAULT_SETTINGS.units, temp: 'c' })
  setUnits(sanitizeSettings({ units: { temp: 'c', money: 'krw' } }).units)
  expect([temp(20), dist(400), speed(95), money(780)]).toEqual(['20°C', '400 ft', '95.0 mph', '10.9억 원'])
  setUnits(DEFAULT_SETTINGS.units)
})
