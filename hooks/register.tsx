import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Look, Mode, Moment } from '../types'
import { paletteOf, themeOf } from './palette'
import { GLASS, sceneOf } from './scenes'
import {
  MINUTE, SUN_OF, blendOf, conditionOf, isFresh, isReading, liveCondition, moonAt, parseCommand, parseReading, phaseOf, slotOf, sunAt,
} from './sky'
import type { Reading } from './sky'

const SCENE = 'sky-theme'
const CHECK_EVERY = 30 * MINUTE
/** How often it looks at the clock, and the soonest it tries again after a failure. */
const TICK = 5 * MINUTE

const AUTO: Mode = { kind: 'auto' }
const mode = atom({ plugin: 'sky-theme', key: 'mode' } as const, AUTO, { shape: 'mode-1' })
const look = atom({ plugin: 'sky-theme', key: 'look' } as const, null, { shape: 'look-2' })

const HELP =
  'Try /sky dusk rain. Times: dawn, day, dusk, night. Weather: clear, partly, cloud, rain, storm, fog, dust, snow. ' +
  '/sky auto follows the live weather, and /sky off turns the theme off.'

const WORDS = {
  clear: 'clear', partly: 'partly cloudy', cloud: 'overcast', rain: 'rain', storm: 'storm', fog: 'fog', dust: 'dust haze', snow: 'snow',
} as const

/** One decimal place is about 10 km: the most that ever leaves this machine. */
const rounded = (value: unknown, limit: number) =>
  Math.round(Math.max(-limit, Math.min(limit, Number(value) || 0)) * 10) / 10

const agoOf = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / MINUTE))

  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)

  return `${hours} hour${hours === 1 ? '' : 's'} ago`
}

type Here = {
  name: string
  latitude: number
  longitude: number
  place: string
  weatherUrl: string
  airUrl: string
}

const hereOf = (options: Readonly<Record<string, unknown>>): Here => {
  const latitude = rounded(options.latitude, 90)
  const longitude = rounded(options.longitude, 180)
  const query = `latitude=${latitude}&longitude=${longitude}`

  return {
    name: String(options.place ?? '') || 'Here',
    latitude,
    longitude,
    place: `${latitude},${longitude}`,
    weatherUrl: `https://api.open-meteo.com/v1/forecast?${query}&current=weather_code,cloud_cover,visibility`,
    airUrl: `https://air-quality-api.open-meteo.com/v1/air-quality?${query}&current=dust`,
  }
}

const stored = async ($: EngineInterface, here: Here): Promise<Reading | undefined> => {
  const reading: unknown = await $.store.get('reading')

  return isReading(reading) && reading.place === here.place ? reading : undefined
}

/** Asks for the weather when the shared reading is old. One session asks for all of them. */
const refresh = async ($: EngineInterface, here: Here) => {
  const now = await $.clock.now()
  const reading = await stored($, here)

  if (reading !== undefined && Math.abs(now - reading.at) < CHECK_EVERY) {
    return
  }
  const claim = await $.store.get('claim', { isVersioned: true })

  if (typeof claim.value === 'number' && Math.abs(now - claim.value) < TICK - MINUTE) {
    return
  }
  // Only the session whose write lands goes on, so several waking together ask once.
  if (!(await $.store.set('claim', now, { ifVersion: claim.version })).isSet) {
    return
  }
  const textOf = async (url: string) => {
    try {
      const answer = await $.http.fetch(url, { timeoutMs: 15_000 })

      return answer.ok ? answer.text : undefined
    } catch {
      return undefined
    }
  }
  const [weather, air] = await Promise.all([textOf(here.weatherUrl), textOf(here.airUrl)])
  const fresh = parseReading(weather, air, now, here.place)

  if (fresh !== undefined) {
    await $.store.set('reading', fresh)
  }
}

const momentOf = async ($: EngineInterface, here: Here, current: Mode): Promise<Moment> => {
  const now = await $.clock.now()
  const asked = current.kind === 'preview' ? current : { phase: null, condition: null }

  return {
    sun: asked.phase === null ? sunAt(slotOf(now), here.latitude, here.longitude) : SUN_OF[asked.phase],
    moon: moonAt(now, here.latitude, here.longitude),
    condition: asked.condition ?? liveCondition(await stored($, here), now),
  }
}

/** Draws the moment. `isSudden` skips the slow fade, and always sets the theme. */
const paint = async ($: EngineInterface, here: Here, isSudden: boolean): Promise<string | undefined> => {
  const current = await read($, mode)

  if (current.kind === 'off') {
    return undefined
  }
  const now = await momentOf($, here, current)
  const last = await read($, look)
  const drawn = (moment: Moment) => sceneOf({ now: moment, before: null, at: 0 })

  // Most of a night looks the same from one slot to the next: leave it be.
  if (!isSudden && last !== null && drawn(last.now) === drawn(now)) {
    return undefined
  }
  const next: Look = { now, before: isSudden ? null : (last?.now ?? null), at: await $.clock.now() }
  await update($, look, () => next)
  const palette = paletteOf(blendOf(now.sun), now.condition)
  const set = await $.theme.set({
    colors: themeOf(palette).theme,
    backdrop: { scene: SCENE, glass: { ...GLASS, tint: palette.surfaces[0] } },
    overrideColorScheme: 'dark',
  })

  return set.isDrawn ? undefined : set.reason
}

const tick = async ($: EngineInterface, here: Here) => {
  try {
    if ((await read($, mode)).kind === 'off') {
      return
    }
    await refresh($, here)
    await paint($, here, false)
  } catch (error) {
    $.ui.log(`sky: ${String(error)}`)
  }
}

const describe = async ($: EngineInterface, here: Here): Promise<string> => {
  const current = await read($, mode)

  if (current.kind === 'off') {
    return 'The sky theme is off in this session. /sky auto turns it back on.'
  }
  const { sun, condition } = await momentOf($, here, current)
  const showing = `${phaseOf(blendOf(sun))}, ${WORDS[condition]}`

  if (current.kind === 'preview') {
    return `Preview: ${showing}. /sky auto goes back to the live weather.`
  }
  const now = await $.clock.now()
  const reading = await stored($, here)

  if (reading === undefined) {
    return `${here.name}: ${showing}. There's no weather reading yet, so it shows a clear sky.`
  }
  const checked = `Weather checked ${agoOf(now - reading.at)}`

  return isFresh(reading, now)
    ? `${here.name}: ${showing}. ${checked}.`
    : `${here.name}: ${showing}. ${checked} (${WORDS[conditionOf(reading)]}), which is too old to show.`
}

export const register: Register = (on, options) => {
  const here = hereOf(options)

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'sky',
      description: 'Show, preview or turn off the weather theme',
      argumentHint: '[dusk rain | auto | off]',
    })
    // From the stored reading, so a session never waits on the network.
    await paint($, here, true)
    $.clock.after(500, () => void tick($, here))
    $.clock.every(TICK, () => void tick($, here))

    return next(e)
  })

  on('command.run', { command: 'sky' }, async ($, e) => {
    const asked = parseCommand(e.args)
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })

    if (asked.kind === 'unknown') {
      return say(`"${asked.word.slice(0, 40)}" isn't a time or weather I know. ${HELP}`)
    }
    if (asked.kind === 'status') {
      return say(`${await describe($, here)}\n${HELP}`)
    }
    if (asked.kind === 'off') {
      await update($, mode, () => ({ kind: 'off' as const }))
      await update($, look, () => null)
      await $.theme.clear()

      return say(await describe($, here))
    }
    await update($, mode, () => (asked.kind === 'auto' ? AUTO : asked))
    if (asked.kind === 'auto') {
      await refresh($, here)
    }
    const undrawn = await paint($, here, true)

    return say(`${await describe($, here)}${undrawn === undefined ? '' : ` It isn't showing here: ${undrawn}`}`)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== SCENE) {
      return next(e)
    }
    const current = await read($, look)

    if (current === null) {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)

    return <Svg source={sceneOf(current)} alt={`A quiet sky: ${WORDS[current.now.condition]}`} isInteractive />
  })
}
