// The sun, the weather and the /sky words. Plain functions: nothing here
// touches the app, the clock or the network.
import type { Blend, Condition, Moment, Moon, Phase, Sun } from '../types'

export const MINUTE = 60_000
export const SLOT = 15 * MINUTE
export const STALE_AFTER = 180 * MINUTE

const RAD = Math.PI / 180

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** 0 below `from`, 1 above `to`, and an eased curve between. */
export const ramp = (x: number, from: number, to: number) => {
  const t = clamp((x - from) / (to - from))

  return t * t * (3 - 2 * t)
}

/** The start of the 15-minute slot a time falls in. */
export const slotOf = (ms: number) => Math.floor(ms / SLOT) * SLOT

/** The sun's place in the sky, by the usual low-precision formula (good to a fraction of a degree). */
export function sunAt(ms: number, latitude: number, longitude: number): Sun {
  const days = ms / 86_400_000 + 2_440_587.5 - 2_451_545
  const anomaly = (357.529 + 0.98560028 * days) * RAD
  const mean = 280.459 + 0.98564736 * days
  const ecliptic = (mean + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = 23.439 * RAD
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / RAD
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic))
  const sidereal = (18.697374558 + 24.06570982441908 * days) * 15 + longitude
  const turn = (((sidereal - ascension) % 360) + 540) % 360
  const hour = turn - 180
  const lat = latitude * RAD
  const height = Math.asin(
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hour * RAD),
  )

  return { height: height / RAD, hour }
}

/**
 * How far round its cycle the moon is, 0 to 1: its angle from the sun as seen from
 * here. The usual low-precision formula, with the four largest corrections to it.
 */
export function moonAgeAt(ms: number): number {
  const days = ms / 86_400_000 + 2_440_587.5 - 2_451_545
  const anomaly = (134.963 + 13.064993 * days) * RAD
  const sunAnomaly = (357.529 + 0.98560028 * days) * RAD
  const apart = 297.85 + 12.19074912 * days
  const twice = 2 * apart * RAD
  const angle =
    apart +
    6.289 * Math.sin(anomaly) +
    1.274 * Math.sin(twice - anomaly) +
    0.658 * Math.sin(twice) -
    2.1 * Math.sin(sunAnomaly)

  return (((angle % 360) + 360) % 360) / 360
}

const DAY = 86_400_000

/** One shape a night, taken at the middle of it. It moves on at noon, when no moon is drawn. */
export function moonAt(ms: number, latitude: number, longitude: number): Moon {
  const offset = (longitude / 360) * DAY
  const midnight = Math.round((ms + offset) / DAY) * DAY - offset

  return { age: moonAgeAt(midnight), isSouthern: latitude < 0 }
}

/**
 * How much of each time of day the sun's place makes: night below -12 degrees,
 * twilight around the horizon, day above 12.
 */
export function blendOf(sun: Sun): Blend {
  const day = ramp(sun.height, 2, 12)
  const night = 1 - ramp(sun.height, -12, -2)
  const twilight = Math.max(0, 1 - day - night)
  // Eased across noon and midnight, so a low winter sun never flips dawn to dusk.
  const evening = ramp(Math.sin(sun.hour * RAD), -0.35, 0.35)

  return { dawn: twilight * (1 - evening), day, dusk: twilight * evening, night }
}

/** Where the sun stands for a previewed time of day. */
export const SUN_OF: Record<Phase, Sun> = {
  dawn: { height: 0, hour: -85 },
  day: { height: 48, hour: 25 },
  dusk: { height: 0, hour: 85 },
  night: { height: -35, hour: 150 },
}

export const phaseOf = (blend: Blend): Phase =>
  (Object.keys(blend) as Phase[]).reduce((best, phase) => (blend[phase] > blend[best] ? phase : best))

/** One answer from the weather service, cut down to what the theme reads. */
export type Reading = {
  at: number
  code: number
  cloud: number
  /** Metres. */
  visibility: number
  /** Micrograms per cubic metre. */
  dust: number
  /** The coordinates it is for, so a changed setting never shows the old place. */
  place: string
}

const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

const currentOf = (text: string | undefined): Record<string, unknown> => {
  try {
    const current: unknown = JSON.parse(text ?? '')?.current

    return typeof current === 'object' && current !== null ? (current as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Undefined where the weather itself is missing. Any other missing part reads as unremarkable. */
export function parseReading(
  weather: string | undefined,
  air: string | undefined,
  at: number,
  place: string,
): Reading | undefined {
  const now = currentOf(weather)

  if (!isNumber(now.weather_code)) {
    return undefined
  }
  const { dust } = currentOf(air)

  return {
    at,
    place,
    code: now.weather_code,
    cloud: isNumber(now.cloud_cover) ? now.cloud_cover : 0,
    visibility: isNumber(now.visibility) ? now.visibility : 20_000,
    dust: isNumber(dust) ? dust : 0,
  }
}

/** A stored value is another version's, or anyone's: read it as unknown. */
export function isReading(x: unknown): x is Reading {
  const r = x as Reading | null | undefined

  return (
    typeof r === 'object' &&
    r !== null &&
    [r.at, r.code, r.cloud, r.visibility, r.dust].every(isNumber) &&
    typeof r.place === 'string'
  )
}

/** WMO weather codes, then dust and visibility, which the code alone can miss. */
export function conditionOf({ code, cloud, visibility, dust }: Reading): Condition {
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 51 && code <= 82) return 'rain'
  if (dust >= 120) return 'dust'
  if (code === 45 || code === 48 || visibility < 1000) return 'fog'
  // Overcast hides the sun, so a sky with real gaps in it is only partly cloudy.
  if (code === 3 || cloud >= 80) return 'cloud'
  if (code === 2 || cloud >= 30) return 'partly'

  return 'clear'
}

export const isFresh = (reading: Reading, now: number) => now - reading.at < STALE_AFTER

/** The weather to show: a reading up to three hours old, else a clear sky. */
export const liveCondition = (reading: Reading | undefined, now: number): Condition =>
  reading !== undefined && isFresh(reading, now) ? conditionOf(reading) : 'clear'

export type Command =
  | { kind: 'status' | 'auto' | 'off' }
  | { kind: 'preview'; phase: Phase | null; condition: Condition | null }
  | { kind: 'place'; query: string }
  | { kind: 'unknown'; word: string }

const PHASES: Record<string, Phase> = {
  dawn: 'dawn', sunrise: 'dawn', morning: 'dawn',
  day: 'day', noon: 'day', midday: 'day',
  dusk: 'dusk', sunset: 'dusk', evening: 'dusk',
  night: 'night', midnight: 'night',
}

const CONDITIONS: Record<string, Condition> = {
  clear: 'clear', sunny: 'clear',
  partly: 'partly', partial: 'partly',
  cloud: 'cloud', clouds: 'cloud', cloudy: 'cloud', overcast: 'cloud',
  rain: 'rain', rainy: 'rain',
  storm: 'storm', stormy: 'storm', thunder: 'storm',
  fog: 'fog', foggy: 'fog',
  dust: 'dust', dusty: 'dust', haze: 'dust', sharav: 'dust',
  snow: 'snow', snowy: 'snow',
}

export function parseCommand(args: string): Command {
  // A place keeps its spelling, and may hold a word such as "day".
  const named = /^\s*place(?:\s+([\s\S]*))?$/i.exec(args)

  if (named !== null) return { kind: 'place', query: (named[1] ?? '').trim().slice(0, 100) }
  const words = args.toLowerCase().split(/[\s,+]+/).filter(Boolean)

  if (words.length === 0) return { kind: 'status' }
  if (words.length === 1 && (words[0] === 'auto' || words[0] === 'off')) return { kind: words[0] }
  let phase: Phase | null = null
  let condition: Condition | null = null

  for (const word of words) {
    // Own keys alone, so a word such as "constructor" is no time of day.
    if (Object.hasOwn(PHASES, word)) phase = PHASES[word] ?? null
    else if (Object.hasOwn(CONDITIONS, word)) {
      const named = CONDITIONS[word] ?? null

      // "partly cloudy" is one kind of weather, not two.
      if (condition !== 'partly' || named !== 'cloud') condition = named
    }
    else return { kind: 'unknown', word }
  }

  return { kind: 'preview', phase, condition }
}

export const isSameMoment = (a: Moment, b: Moment) =>
  a.condition === b.condition && a.moon.age === b.moon.age && a.sun.height === b.sun.height && a.sun.hour === b.sun.hour
