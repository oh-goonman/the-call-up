import { afterEach, expect, test } from 'vitest'
import { sanitizeSettings } from '../src/llm/settings'
import { dist, localize, localizeMoney, money, setUnits, speed, temp } from '../src/units'

afterEach(() => setUnits('us'))

test('미국식: 피트·mph·달러 그대로', () => {
  expect(dist(400)).toBe('400 ft'); expect(speed(95.04)).toBe('95.0 mph'); expect(money(780)).toBe('78만 달러')
  expect(localizeMoney('연봉 2500만 달러')).toBe('연봉 2500만 달러')
  expect(temp(22)).toBe('72°F'); expect(localize('그날 13℃, 구간 11~20°C')).toBe('그날 55°F, 구간 52~68°F')
})

test('미터식: 미터·km/h·원(1달러 1,400원)', () => {
  setUnits('metric')
  expect(dist(400)).toBe('122 m'); expect(dist(8, 1)).toBe('2.4 m')
  expect(speed(95)).toBe('152.9 km/h'); expect(speed(100, 0)).toBe('161 km/h')
  expect(money(780)).toBe('10.9억 원')         // 78만 달러
  expect(money(25)).toBe('3,500만 원')         // 2.5만 달러
  expect(localizeMoney('연봉 2,500만 달러, 총 1.2억 달러')).toBe('연봉 350억 원, 총 1680억 원')
  expect(temp(22)).toBe('22°C'); expect(localize('그날 13℃')).toBe('그날 13℃')
})

test('설정의 단위는 미국식이 기본이고 저장값이 이상하면 미국식', () => {
  expect(sanitizeSettings(null).units).toBe('us')
  expect(sanitizeSettings({ units: 'metric' }).units).toBe('metric')
  expect(sanitizeSettings({ units: 'km' }).units).toBe('us')
})
