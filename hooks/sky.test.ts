import { expect, test } from 'claude-code/testing'

import {
  SLOT, blendOf, conditionOf, isReading, liveCondition, moonAgeAt, moonAt, parseCommand, parseReading, phaseOf, slotOf, sunAt,
} from './sky'
import type { Reading } from './sky'

const reading = (over: Partial<Reading> = {}): Reading => ({
  at: 0, code: 0, cloud: 0, visibility: 20_000, dust: 0, place: 'x', ...over,
})

// Sunrise is the sun's upper edge at the horizon, bent by the air: -0.833 degrees.
const crossing = (from: number, to: number, lat: number, lon: number) => {
  const start = sunAt(from, lat, lon).height < -0.833
  for (let t = from; t < to; t += 10_000) {
    if (sunAt(t, lat, lon).height < -0.833 !== start) return t
  }
  return Number.NaN
}

test('sunrise and sunset match the published times for Berlin, 21 December 2026', async () => {
  const [rise, set] = [1797837290_000, 1797864852_000]
  const hour = 3_600_000
  expect(Math.abs(crossing(rise - 2 * hour, rise + 2 * hour, 52.5, 13.4) - rise) < 5 * 60_000).toBe(true)
  expect(Math.abs(crossing(set - 2 * hour, set + 2 * hour, 52.5, 13.4) - set) < 5 * 60_000).toBe(true)
})

test('the blend adds up and moves gently, slot by slot, all year', async () => {
  let widest = 0
  for (let day = 0; day < 365; day += 7) {
    let last = blendOf(sunAt(Date.UTC(2026, 0, 1 + day), 30, 31.2))
    for (let slot = 1; slot <= 96; slot++) {
      const blend = blendOf(sunAt(Date.UTC(2026, 0, 1 + day) + slot * SLOT, 30, 31.2))
      expect(Math.abs(blend.dawn + blend.day + blend.dusk + blend.night - 1) < 1e-9).toBe(true)
      for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
        widest = Math.max(widest, Math.abs(blend[phase] - last[phase]))
      }
      last = blend
    }
  }
  expect(widest < 0.5).toBe(true)
})

test('the main times of day fall where a person would say in winter', async () => {
  const at = (hour: number, minute = 0) => phaseOf(blendOf(sunAt(Date.UTC(2026, 11, 21, hour - 2, minute), 30, 31.2)))
  expect(at(2)).toBe('night')
  expect(at(6, 35)).toBe('dawn')
  expect(at(12)).toBe('day')
  expect(at(16, 40)).toBe('dusk')
  expect(at(21)).toBe('night')
})

test('the moon is new at solar eclipses and full at lunar ones', async () => {
  const hour = 1 / (29.53 * 24)
  const news = [Date.UTC(2017, 7, 21, 18, 30), Date.UTC(2024, 3, 8, 18, 21), Date.UTC(2026, 7, 12, 17, 37)]
  const fulls = [Date.UTC(2018, 6, 27, 20, 20), Date.UTC(2025, 2, 14, 6, 55), Date.UTC(2026, 2, 3, 11, 38)]
  for (const at of news) expect(Math.abs(((moonAgeAt(at) + 0.5) % 1) - 0.5) < 2 * hour).toBe(true)
  for (const at of fulls) expect(Math.abs(moonAgeAt(at) - 0.5) < 2 * hour).toBe(true)
})

test('the moon keeps one shape from dusk to dawn, and moves on by the next night', async () => {
  const at = (day: number, hour: number) => moonAt(Date.UTC(2026, 11, day, hour), 30, 31.2).age
  expect(at(22, 15)).toBe(at(23, 4))
  expect(at(23, 15) > at(22, 15)).toBe(true)
})

test('conditions come from the code first, then dust, then visibility', async () => {
  const cases: [Partial<Reading>, string][] = [
    [{ code: 0 }, 'clear'], [{ code: 1, cloud: 20 }, 'clear'], [{ code: 2, cloud: 40 }, 'partly'], [{ code: 2, cloud: 73 }, 'partly'], [{ code: 2, cloud: 85 }, 'cloud'], [{ code: 3 }, 'cloud'],
    [{ code: 45 }, 'fog'], [{ code: 48 }, 'fog'], [{ code: 1, visibility: 620 }, 'fog'],
    [{ code: 51 }, 'rain'], [{ code: 67 }, 'rain'], [{ code: 80 }, 'rain'], [{ code: 82 }, 'rain'],
    [{ code: 71 }, 'snow'], [{ code: 77 }, 'snow'], [{ code: 85 }, 'snow'], [{ code: 86 }, 'snow'],
    [{ code: 95 }, 'storm'], [{ code: 99 }, 'storm'],
    [{ code: 0, dust: 300 }, 'dust'], [{ code: 45, dust: 300 }, 'dust'], [{ code: 61, dust: 300 }, 'rain'],
  ]
  for (const [over, expected] of cases) expect(conditionOf(reading(over))).toBe(expected)
})

test('a broken or partial answer never throws', async () => {
  for (const bad of [undefined, '', '<html>', 'null', '[]', '{}', '{"current":null}', '{"current":{"weather_code":"3"}}']) {
    expect(parseReading(bad, undefined, 1, 'x')).toBe(undefined)
  }
  const only = parseReading('{"current":{"weather_code":61}}', '<html>', 1, 'x')
  expect(only).toEqual({ at: 1, place: 'x', code: 61, cloud: 0, visibility: 20_000, dust: 0 })
  for (const bad of [undefined, null, 4, {}, { at: 1 }]) expect(isReading(bad)).toBe(false)
  expect(isReading(only)).toBe(true)
})

test('a reading lasts three hours, then the sky is clear', async () => {
  const rain = reading({ code: 61 })
  expect(liveCondition(rain, 179 * 60_000)).toBe('rain')
  expect(liveCondition(rain, 181 * 60_000)).toBe('clear')
  expect(liveCondition(undefined, 0)).toBe('clear')
})

test('the /sky words', async () => {
  expect(parseCommand('  ')).toEqual({ kind: 'status' })
  expect(parseCommand('auto')).toEqual({ kind: 'auto' })
  expect(parseCommand('place New York')).toEqual({ kind: 'place', query: 'New York' })
  expect(parseCommand(' PLACE ')).toEqual({ kind: 'place', query: '' })
  expect(parseCommand('OFF')).toEqual({ kind: 'off' })
  expect(parseCommand('dusk rain')).toEqual({ kind: 'preview', phase: 'dusk', condition: 'rain' })
  expect(parseCommand('Snowy, Night')).toEqual({ kind: 'preview', phase: 'night', condition: 'snow' })
  expect(parseCommand('day partly cloudy')).toEqual({ kind: 'preview', phase: 'day', condition: 'partly' })
  expect(parseCommand('fog')).toEqual({ kind: 'preview', phase: null, condition: 'fog' })
  expect(parseCommand('dusk constructor')).toEqual({ kind: 'unknown', word: 'constructor' })
  expect(slotOf(SLOT * 3 + 5)).toBe(SLOT * 3)
})
