import { expect, test } from 'claude-code/testing'

import type { Condition, Moment, Moon, Phase } from '../types'
import { sceneOf } from './scenes'
import { SUN_OF, sunAt } from './sky'

const CONDITIONS: Condition[] = ['clear', 'partly', 'cloud', 'rain', 'storm', 'fog', 'dust', 'snow']
const PHASES = Object.keys(SUN_OF) as Phase[]
const MOON: Moon = { age: 0.1, isSouthern: false }
const moment = (phase: Phase, condition: Condition): Moment => ({ sun: SUN_OF[phase], moon: MOON, condition })

test('every scene is small, plain and different, alone or mid-fade', async () => {
  const seen = new Set<string>()
  for (const phase of PHASES) {
    for (const condition of CONDITIONS) {
      const alone = sceneOf({ now: moment(phase, condition), before: null, at: 5000 })
      const fading = sceneOf({ now: moment(phase, condition), before: moment('day', 'storm'), at: 5000 })
      seen.add(alone)
      for (const svg of [alone, fading]) {
        expect(svg.length < 55_000).toBe(true)
        expect(/data:|<image|foreignObject|@import|NaN|undefined|Infinity/.test(svg)).toBe(false)
        const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
        expect(new Set(ids).size).toBe(ids.length)
        for (const [, used] of svg.matchAll(/(?:url\(#|href="#)([\w]+)/g)) expect(ids.includes(used)).toBe(true)
      }
    }
  }
  expect(seen.size).toBe(PHASES.length * CONDITIONS.length)
})

test('nothing but falling rain loops in under 7 seconds, so nothing flashes', async () => {
  for (const condition of CONDITIONS) {
    const svg = sceneOf({ now: moment('night', condition), before: null, at: 0 })
    for (const [, name, seconds] of svg.matchAll(/animation:(\w+) ([\d.]+)s/g)) {
      if (name !== 'fall') expect(Number(seconds) >= 7).toBe(true)
    }
  }
})

test('motion carries on across a redraw, and the weather fades only when it changes', async () => {
  const now = moment('night', 'rain')
  const delays = (at: number) => [...sceneOf({ now, before: null, at }).matchAll(/delay:-([\d.]+)s/g)].map(m => m[1])
  expect(delays(0).join() === delays(1000).join()).toBe(false)
  expect(sceneOf({ now, before: moment('dusk', 'rain'), at: 0 }).includes('class="leave"')).toBe(false)
  expect(sceneOf({ now, before: moment('night', 'clear'), at: 0 }).includes('class="leave"')).toBe(true)
})

/** Where the line-art sun is drawn, or null when it isn't. */
const sunIn = (svg: string) => {
  const found = svg.match(/<g transform="translate\(([\d.]+) ([\d.]+)\)"[^>]*><circle r="44"/)
  return found && { x: Number(found[1]), y: Number(found[2]) }
}

test('the line-art sun stays in the right margin, high at noon, on a winter day and a summer one', async () => {
  for (const [month, day] of [[11, 22], [5, 21]] as const) {
    const at = (hour: number) =>
      sunIn(sceneOf({ now: { sun: sunAt(Date.UTC(2026, month, day, hour), 31.9, 35), moon: MOON, condition: 'clear' }, before: null, at: 0 }))
    const seen = [6, 8, 10, 12, 14].map(at)
    for (const place of seen) expect(place !== null).toBe(true)
    const xs = seen.map(place => place!.x)
    expect(xs.join()).toBe([...xs].sort((a, b) => a - b).join())
    for (const x of xs) expect(x >= 1340 && x <= 1430).toBe(true)
    expect(seen[2]!.y > 280 && seen[2]!.y < 420).toBe(true)
    expect(seen[0]!.y > seen[2]!.y && seen[4]!.y > seen[2]!.y).toBe(true)
    expect(at(22)).toBe(null)
  }
})

test('overcast, rain, storm and snow hide the line-art sun, and partly cloudy draws clouds over it', async () => {
  for (const condition of ['cloud', 'rain', 'storm', 'snow'] as const)
    expect(sunIn(sceneOf({ now: moment('day', condition), before: null, at: 0 }))).toBe(null)
  const svg = sceneOf({ now: moment('day', 'partly'), before: null, at: 0 })
  expect(sunIn(svg) !== null).toBe(true)
  expect(svg.lastIndexOf('dense)') > svg.indexOf('<circle r="44"')).toBe(true)
})

test('rain hides the line-art sun, and a redraw glides one sun instead of fading two', async () => {
  expect(sunIn(sceneOf({ now: moment('day', 'rain'), before: null, at: 0 }))).toBe(null)
  const moved = sceneOf({ now: moment('day', 'clear'), before: moment('dawn', 'clear'), at: 0 })
  expect(moved.split('<circle r="44"').length).toBe(2)
  expect(moved.includes('animation:glide 90s')).toBe(true)
  expect(sceneOf({ now: moment('day', 'clear'), before: null, at: 0 }).includes('glide')).toBe(false)
})

test('the moon is pinned, and below what a window three times as wide as tall crops', async () => {
  const svg = sceneOf({ now: moment('night', 'clear'), before: null, at: 0 })
  const middle = Number(svg.match(/<g class="pin"><g transform="translate\(1440 (\d+)\)"><circle r="150"/)?.[1])
  // The moon reaches 36 above its middle. That window shows 233 to 767.
  expect(middle - 36 > 233).toBe(true)
})

test('the moon is lit on the right while it grows, on the left while it shrinks, and mirrored in the south', async () => {
  const night = (age: number, isSouthern = false) =>
    sceneOf({ now: { ...moment('night', 'clear'), moon: { age, isSouthern } }, before: null, at: 0 })
  const isMirrored = (svg: string) => svg.includes('scale(-1 1)')
  expect([night(0.2), night(0.8), night(0.2, true), night(0.8, true)].map(isMirrored)).toEqual([false, true, true, false])
  // Either side of a half moon the dividing line bends the other way.
  expect(/A11\.1 36 0 0 0 0 -36z/.test(night(0.2))).toBe(true)
  expect(/A11\.1 36 0 0 1 0 -36z/.test(night(0.3))).toBe(true)
})
