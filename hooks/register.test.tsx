import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const MINUTE = 60_000
// 21 December 2026, 12:00 in Israel.
const NOON = Date.UTC(2026, 11, 21, 10)
const PLACE = '31.9,35'
const RAIN = { at: NOON - 10 * MINUTE, code: 61, cloud: 100, visibility: 9000, dust: 5, place: PLACE }

type Answer = { weather?: string; air?: string; status?: number; isDown?: boolean }

/** What sits beneath the mod: a clock, a store, the weather service and the app. */
const world = (on: On, { now = NOON, entries = {}, answer = {} as Answer } = {}) => {
  const clock = mock.clock(on, { now })
  mock.store(on, entries)
  const asked: string[] = []
  const themes: any[] = []
  const cleared = { count: 0 }
  const service = { ...answer }
  on('command.register', () => ({ value: { command: 'sky' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.log', () => ({ value: undefined }))
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('theme.clear', () => {
    cleared.count++
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('http.fetch', (_, e) => {
    asked.push(e.url)
    if (service.isDown) throw new Error('offline')
    const status = service.status ?? 200
    const text = e.url.includes('air-quality')
      ? (service.air ?? '{"current":{"dust":3}}')
      : (service.weather ?? '{"current":{"weather_code":61,"cloud_cover":100,"visibility":9000}}')
    return { value: { status, ok: status < 400, headers: {}, text } }
  })
  return { clock, asked, themes, cleared, service }
}

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const sceneProps = { scene: 'sky-theme', plugin: 'sky-theme', glass: false } as const

const alt = async ($: any) => {
  const ui = await $.ui.mount({ plugin: 'sky-theme', component: 'Backdrop', requestId: 'backdrop', surface: 'desktop', props: sceneProps })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return svg?.props?.alt as string | undefined
}

test('it starts from the stored reading, dark, and asks nothing while that is fresh', async ($, on) => {
  const { clock, asked, themes } = world(on, { entries: { reading: RAIN } })
  await $.session.start(START)
  expect(themes.length).toBe(1)
  expect(themes[0].overrideColorScheme).toBe('dark')
  expect(themes[0].backdrop.scene).toBe('sky-theme')
  expect(await alt($)).toBe('A quiet sky: rain')
  await clock.advance(1000)
  expect(asked.length).toBe(0)
})

test('it asks once per half hour, sending only the rounded place', { options: { latitude: 31.89876, longitude: 35.01234 } }, async ($, on) => {
  const { clock, asked } = world(on)
  await $.session.start(START)
  expect(asked.length).toBe(0)
  await clock.advance(1000)
  expect(asked.length).toBe(2)
  for (const url of asked) {
    expect(url.includes('latitude=31.9&longitude=35&')).toBe(true)
    expect(/31\.89|35\.01|Modi/.test(url)).toBe(false)
  }
  expect(await alt($)).toBe('A quiet sky: rain')
  await clock.advance(25 * MINUTE)
  expect(asked.length).toBe(2)
  await clock.advance(10 * MINUTE)
  expect(asked.length).toBe(4)
})

test('a session that finds another one asking does not ask too', async ($, on) => {
  const { clock, asked } = world(on, { entries: { claim: NOON - 1000 } })
  await $.session.start(START)
  await clock.advance(1000)
  expect(asked.length).toBe(0)
})

test('errors keep the last reading, then a clear sky after three hours, then recover', async ($, on) => {
  const { clock, service, asked } = world(on, { entries: { reading: RAIN }, answer: { isDown: true } })
  await $.session.start(START)
  await clock.advance(60 * MINUTE)
  expect(asked.length > 0).toBe(true)
  expect(await alt($)).toBe('A quiet sky: rain')
  service.isDown = false
  service.status = 500
  await clock.advance(130 * MINUTE)
  expect(await alt($)).toBe('A quiet sky: clear')
  service.status = 200
  await clock.advance(10 * MINUTE)
  expect(await alt($)).toBe('A quiet sky: rain')
})

test('weather still shows when only the dust answer is broken, and dust shows when it is high', async ($, on) => {
  const { clock, service } = world(on, { answer: { air: '<html>', weather: '{"current":{"weather_code":3}}' } })
  await $.session.start(START)
  await clock.advance(1000)
  expect(await alt($)).toBe('A quiet sky: overcast')
  service.air = '{"current":{"dust":400}}'
  await clock.advance(36 * MINUTE)
  expect(await alt($)).toBe('A quiet sky: dust haze')
})

test('themes are at least 15 minutes apart, and stop while the night looks the same', async ($, on) => {
  const { clock, themes } = world(on, { now: Date.UTC(2026, 11, 21, 21), entries: { reading: { ...RAIN, at: Date.UTC(2026, 11, 21, 21) } } })
  await $.session.start(START)
  await clock.advance(120 * MINUTE)
  expect(themes.length).toBe(1)
  await clock.advance(8 * 60 * MINUTE)
  const dawn = themes.length
  expect(dawn > 3).toBe(true)
  expect(dawn <= 1 + (8 * 60) / 15).toBe(true)
})

test('/sky previews, goes back, turns off, and refuses words it does not know', async ($, on) => {
  const { clock, themes, cleared, asked } = world(on, { entries: { reading: RAIN } })
  await $.session.start(START)
  const sky = async (args: string) => (await $.command.run({ command: 'sky', args } as never)).text ?? ''

  expect((await sky('')).startsWith("Modi'in: day, rain. Weather checked 10 minutes ago.")).toBe(true)
  expect(await sky('dusk snow')).toBe('Preview: dusk, snow. /sky auto goes back to the live weather.')
  expect(await alt($)).toBe('A quiet sky: snow')
  await clock.advance(20 * MINUTE)
  expect(await alt($)).toBe('A quiet sky: snow')

  const before = themes.length
  expect((await sky('dusk hail')).startsWith('"hail" isn\'t a time or weather I know.')).toBe(true)
  expect(themes.length).toBe(before)

  expect((await sky('auto')).startsWith("Modi'in: day, rain.")).toBe(true)
  expect(await alt($)).toBe('A quiet sky: rain')

  await sky('off')
  expect(cleared.count).toBe(1)
  const [set, sent] = [themes.length, asked.length]
  await clock.advance(120 * MINUTE)
  expect(themes.length).toBe(set)
  expect(asked.length).toBe(sent)
  await sky('auto')
  expect(themes.length).toBe(set + 1)
})
