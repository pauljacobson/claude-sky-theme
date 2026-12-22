import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Look, Mode, Moment } from '../types'
import { paletteOf, themeOf } from './palette'
import { UNSET, isPlace, parseCoordinates, parseSearch, searchUrl } from './place'
import type { Place } from './place'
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
  '/sky auto follows the live weather, and /sky off turns the theme off. /sky place Berlin sets where the sky is for.'

const WORDS = {
  clear: 'clear', partly: 'partly cloudy', cloud: 'overcast', rain: 'rain', storm: 'storm', fog: 'fog', dust: 'dust haze', snow: 'snow',
} as const

const agoOf = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / MINUTE))

  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)

  return `${hours} hour${hours === 1 ? '' : 's'} ago`
}

type Here = Place & { isSet: boolean; key: string; weatherUrl: string; airUrl: string }

const PLACE = 'place'

/** Read each time, so a place set in one session reaches the others at their next look. */
const hereOf = async ($: EngineInterface): Promise<Here> => {
  const saved: unknown = await $.store.get(PLACE)
  const isSet = isPlace(saved)
  const place = isSet ? saved : UNSET
  const query = `latitude=${place.latitude}&longitude=${place.longitude}`

  return {
    ...place,
    isSet,
    key: `${place.latitude},${place.longitude}`,
    weatherUrl: `https://api.open-meteo.com/v1/forecast?${query}&current=weather_code,cloud_cover,visibility`,
    airUrl: `https://air-quality-api.open-meteo.com/v1/air-quality?${query}&current=dust`,
  }
}

const stored = async ($: EngineInterface, here: Here): Promise<Reading | undefined> => {
  const reading: unknown = await $.store.get('reading')

  return isReading(reading) && reading.place === here.key ? reading : undefined
}

const textOf = async ($: EngineInterface, url: string) => {
  try {
    const answer = await $.http.fetch(url, { timeoutMs: 15_000 })

    return answer.ok ? answer.text : undefined
  } catch {
    return undefined
  }
}

/** Asks for the weather when the shared reading is old. One session asks for all of them. */
const refresh = async ($: EngineInterface, here: Here) => {
  if (!here.isSet) {
    return
  }
  const now = await $.clock.now()
  const reading = await stored($, here)

  if (reading !== undefined && Math.abs(now - reading.at) < CHECK_EVERY) {
    return
  }
  const claim = await $.store.get('claim', { isVersioned: true })

  const held = claim.value as { at?: unknown; key?: unknown } | null | undefined

  // A claim for somewhere else says nothing of here.
  if (held?.key === here.key && typeof held.at === 'number' && Math.abs(now - held.at) < TICK - MINUTE) {
    return
  }
  // Only the session whose write lands goes on, so several waking together ask once.
  if (!(await $.store.set('claim', { at: now, key: here.key }, { ifVersion: claim.version })).isSet) {
    return
  }
  const [weather, air] = await Promise.all([textOf($, here.weatherUrl), textOf($, here.airUrl)])
  const fresh = parseReading(weather, air, now, here.key)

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

const tick = async ($: EngineInterface) => {
  try {
    if ((await read($, mode)).kind === 'off') {
      return
    }
    const here = await hereOf($)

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
  if (!here.isSet) {
    return `No place is set, so this is the daylight in ${here.name} with no weather: ${showing}. Set yours with /sky place, such as /sky place Berlin.`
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

/** Sets the place, and says what came of it. */
const setPlace = async ($: EngineInterface, query: string): Promise<string> => {
  if (query === '') {
    const here = await hereOf($)

    return `${here.isSet ? `The sky is for ${here.name}.` : 'No place is set.'} Try /sky place Berlin, or coordinates such as /sky place 52.5, 13.4.`
  }
  const typed = parseCoordinates(query)

  if (typed === 'bad') {
    return 'Those coordinates are off the map. Latitude comes first, from -90 to 90, then longitude, from -180 to 180.'
  }
  let place = typed
  let label = typed?.name ?? ''
  let others: string[] = []

  if (place === undefined) {
    const text = await textOf($, searchUrl(query))
    const found = text === undefined ? undefined : parseSearch(text)

    if (found === undefined) {
      return "The place search didn't answer, so nothing changed. Try again, or give coordinates such as /sky place 52.5, 13.4."
    }
    if (found === null) {
      return `No place called "${query}" was found, so nothing changed. Try its English name, or add the region or country.`
    }
    ;({ place, label, others } = found)
  }
  await $.store.set(PLACE, place)
  // A preview would hide the change; a theme turned off stays off.
  await update($, mode, current => (current.kind === 'off' ? current : AUTO))
  const here = await hereOf($)

  if ((await read($, mode)).kind !== 'off') {
    await refresh($, here)
    await paint($, here, true)
  }
  const more = others.length === 0 ? '' : ` If you meant another, try ${others.map(other => `/sky place ${other}`).join(' or ')}.`

  return `Place set to ${label}.${more}\n${await describe($, here)}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'sky',
      description: 'Show, preview, place or turn off the weather theme',
      argumentHint: '[dusk rain | place Berlin | auto | off]',
    })
    // From the stored reading, so a session never waits on the network.
    await paint($, await hereOf($), true)
    $.clock.after(500, () => void tick($))
    $.clock.every(TICK, () => void tick($))

    return next(e)
  })

  on('command.run', { command: 'sky' }, async ($, e) => {
    const asked = parseCommand(e.args)
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })

    if (asked.kind === 'unknown') {
      return say(`"${asked.word.slice(0, 40)}" isn't a time or weather I know. ${HELP}`)
    }
    if (asked.kind === 'place') {
      return say(await setPlace($, asked.query))
    }
    const here = await hereOf($)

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
