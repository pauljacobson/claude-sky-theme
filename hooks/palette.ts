// Colors: four times of day, blended by the sun, then tinted by the weather.
import type { ThemeColors } from 'claude-code'

import type { Blend, Condition, Phase } from '../types'
import { makeColors } from './make-colors.js'

type Shades = readonly [string, string, string, string]

const SURFACES: Record<Phase, Shades> = {
  dawn: ['#171b24', '#1d222d', '#232936', '#29303e'],
  day: ['#161c21', '#1c2329', '#222a31', '#28313a'],
  dusk: ['#1e1720', '#251d28', '#2c2330', '#332938'],
  night: ['#0e101a', '#141724', '#1a1e2d', '#202536'],
}

const ACCENT: Record<Phase, string> = { dawn: '#e8a48c', day: '#7fb4d6', dusk: '#e58f5e', night: '#93a0ea' }

const SKY_TOP: Record<Phase, string> = { dawn: '#1a2136', day: '#1d3142', dusk: '#251b36', night: '#080a16' }
const SKY_FOOT: Record<Phase, string> = { dawn: '#7a5256', day: '#46687e', dusk: '#8f4a34', night: '#1b2348' }

/** `tint` colors the app's surfaces; `air` is what the sky fades towards, by `haze`. */
const WEATHER: Record<Condition, { tint: string; amount: number; air: string; haze: number }> = {
  clear: { tint: '#000000', amount: 0, air: '#000000', haze: 0 },
  partly: { tint: '#24272b', amount: 0.12, air: '#26323c', haze: 0.18 },
  cloud: { tint: '#24272b', amount: 0.45, air: '#22272d', haze: 0.55 },
  rain: { tint: '#14222b', amount: 0.4, air: '#1a242b', haze: 0.6 },
  storm: { tint: '#0f0d1a', amount: 0.45, air: '#15141f', haze: 0.72 },
  fog: { tint: '#2a2e31', amount: 0.5, air: '#2b3034', haze: 0.6 },
  dust: { tint: '#33271a', amount: 0.42, air: '#4a3620', haze: 0.62 },
  snow: { tint: '#222b36', amount: 0.45, air: '#27313c', haze: 0.5 },
}

export const TEXT = { primary: '#eceef2', secondary: '#c3c8d1', muted: '#a0a7b3' }

const parts = (color: string) => [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16))

const join = (values: number[]) =>
  `#${values.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`

export const mix = (a: string, b: string, t: number) => {
  const to = parts(b)

  return join(parts(a).map((v, i) => v + ((to[i] ?? v) - v) * t))
}

const blended = (colors: Record<Phase, string>, blend: Blend) => {
  const sum = [0, 0, 0]

  for (const phase of Object.keys(blend) as Phase[]) {
    parts(colors[phase]).forEach((v, i) => {
      sum[i] = (sum[i] ?? 0) + v * blend[phase]
    })
  }

  return join(sum)
}

export type Palette = { surfaces: Shades; accent: string; skyTop: string; skyFoot: string }

export function paletteOf(blend: Blend, condition: Condition): Palette {
  const { tint, amount, haze } = WEATHER[condition]
  // Lit air is bright and unlit air is not, so haze at night stays dark.
  const air = mix(WEATHER[condition].air, '#110e0c', blend.night * (condition === 'dust' ? 0.5 : 0.6))
  const surface = (level: 0 | 1 | 2 | 3) => {
    const all = Object.fromEntries(
      (Object.keys(SURFACES) as Phase[]).map(phase => [phase, SURFACES[phase][level]]),
    ) as Record<Phase, string>

    // The tint steps up with the level, so cards still sit above the page.
    return mix(blended(all, blend), mix(tint, '#ffffff', level * 0.025), amount)
  }
  const accent = blended(ACCENT, blend)

  return {
    surfaces: [surface(0), surface(1), surface(2), surface(3)],
    accent: condition === 'clear' ? accent : mix(accent, '#9aa4ad', condition === 'storm' ? 0.15 : 0.35),
    skyTop: mix(blended(SKY_TOP, blend), air, haze),
    skyFoot: mix(blended(SKY_FOOT, blend), mix(air, '#ffffff', 0.05), haze),
  }
}

/** The app's whole color theme. Meaning keeps its color: red, green and amber never shift. */
export function themeOf(palette: Palette): { theme: ThemeColors; problems: string[] } {
  const [page, card, panel, menu] = palette.surfaces

  return makeColors({
    label: 'Sky',
    only: 'dark',
    roles: { accent: palette.accent, danger: '#e0736a', success: '#7fb286', warning: '#d9a55b', pro: '#a894dc' },
    dark: {
      gray: {
        anchors: {
          'surface-0': page,
          'surface-1': card,
          'surface-2': panel,
          'surface-3': menu,
          'text-primary': TEXT.primary,
          'text-secondary': TEXT.secondary,
          'text-muted': TEXT.muted,
        },
      },
    },
  })
}

const light = (color: string) =>
  parts(color)
    .map(v => v / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0)

/** WCAG contrast, 1 to 21. */
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)]

  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
