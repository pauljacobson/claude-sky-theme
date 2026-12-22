// The sky as one SVG. Everything that never changes is built once, as this
// file loads; a scene is those parts joined, with the colors of the moment.
import type { Condition, Look, Moment, Moon, Sun } from '../types'
import { mix, paletteOf } from './palette'
import { blendOf, ramp } from './sky'

/**
 * The panels over the sky. No blur, or thin rain and stars would vanish behind
 * them; the veil alone keeps text readable (measured on every scene).
 */
export const GLASS = { blur: 0, opacity: 0.74 }

const W = 1600
const H = 1000

/** Seeded, so every session and every redraw draws the same sky. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647

  return seed / 2147483647
}

const n = (x: number) => String(Math.round(x * 10) / 10)

/** Round dots, as one path of tiny strokes: far shorter than a circle each. */
const dots = (seed: number, count: number, width: number, height: number) => {
  const next = seeded(seed)

  return Array.from({ length: count }, () => `M${n(next() * width)} ${n(next() * height)}h.01`).join('')
}

const streaks = (seed: number, count: number, length: number) => {
  const next = seeded(seed)

  return Array.from(
    { length: count },
    () => `M${n(next() * 2000 - 200)} ${n(next() * H)}v${n(length * (0.6 + next() * 0.8))}`,
  ).join('')
}

const PATHS = {
  starsA: dots(11, 70, W, 760),
  starsB: dots(29, 55, W, 700),
  starsC: dots(47, 16, W, 620),
  rainFar: streaks(3, 90, 26),
  rainNear: streaks(17, 45, 44),
  snowFar: dots(5, 80, 1800, H),
  snowNear: dots(23, 34, 1800, H),
  motes: dots(41, 40, W, H),
}

/**
 * One moving part. `seconds` is its loop; the negative delay places it where the
 * clock says it is, so a redraw carries on instead of starting over.
 */
const move = (name: string, seconds: number, at: number, more = 'linear infinite') =>
  `animation:${name} ${seconds}s ${more};animation-delay:-${((at / 1000) % (seconds * 2)).toFixed(2)}s`

/** A window narrower than the scene crops its sides, so the sun and moon step in to stay whole. */
const PIN = [1.6, 1.45, 1.3, 1.15, 1, 0.85, 0.7]
  .map((shape, i) => `@media (max-aspect-ratio:${Math.round(shape * 100)}/100){.pin{transform:translateX(${-75 * (i + 1)}px)}}`)
  .join('')

const KEYFRAMES = `
@keyframes fall{from{transform:translateY(-1000px)}to{transform:translateY(0)}}
@keyframes drift{from{transform:translateX(-800px)}to{transform:translateX(2400px)}}
@keyframes sway{from{transform:translateX(-46px)}to{transform:translateX(46px)}}
@keyframes roll{from{transform:translateX(-150px)}to{transform:translateX(150px)}}
@keyframes twinkle{from{opacity:.3}to{opacity:.62}}
@keyframes swell{0%,55%,100%{opacity:.15}78%{opacity:.8}}
@keyframes arrive{from{opacity:0}to{opacity:1}}
@keyframes leave{from{opacity:1;visibility:visible}to{opacity:0;visibility:hidden}}
.arrive{animation:arrive 90s ease-in-out both}
.leave{opacity:0;visibility:hidden;animation:leave 90s ease-in-out both}
`

/** Two copies, one above the other, so the fall never shows a seam. */
const falling = (id: string, path: string, seconds: number, at: number, look: string) =>
  `<g style="${move('fall', seconds, at)}"><path id="${id}" d="${path}" ${look}/><use href="#${id}" y="1000"/></g>`

const cloud = (x: number, y: number, size: number, seconds: number, start: number, at: number, look: string) =>
  `<g transform="translate(${x} 0)" style="${move('drift', seconds, at + start * seconds * 1000)}"><g transform="translate(0 ${y}) scale(${size})" ${look}>` +
  '<ellipse cx="0" cy="0" rx="330" ry="80"/><ellipse cx="-130" cy="-34" rx="190" ry="78"/>' +
  '<ellipse cx="90" cy="-52" rx="220" ry="92"/><ellipse cx="240" cy="-8" rx="180" ry="62"/></g></g>'

const clouds = (at: number, opacity: number) => {
  const look = `fill="url(#puff)" opacity="${opacity}"`

  return (
    cloud(180, 130, 1.25, 420, 0.05, at, look) +
    cloud(760, 90, 1.5, 520, 0.36, at, look) +
    cloud(1240, 210, 1.1, 380, 0.62, at, look) +
    cloud(480, 330, 0.95, 460, 0.8, at, look) +
    cloud(1420, 60, 1.35, 560, 0.2, at, look)
  )
}

/**
 * Separate, denser clouds that pass in front of the sun and partly cover it. Their
 * heights are fixed across the sun's climb: following it, they would jump on a redraw.
 */
const passing = (sun: Sun, at: number, opacity: number, id: string) => {
  const { dawn, dusk } = blendOf(sun)
  // A low sun lights them warm.
  const color = mix('#8799a8', '#a87a6a', dawn + dusk)
  const look = `fill="url(#${id}dense)" opacity="${opacity.toFixed(2)}"`

  return (
    `<radialGradient id="${id}dense"><stop offset="0" stop-color="${color}" stop-opacity=".8"/><stop offset=".55" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>` +
    cloud(1250, 440, 0.62, 400, 0.6, at, look) +
    cloud(420, 350, 0.75, 470, 0.36, at, look) +
    cloud(760, 170, 0.8, 540, 0.15, at, look) +
    cloud(100, 520, 0.6, 430, 0.05, at, look) +
    cloud(980, 690, 0.7, 500, 0.8, at, look)
  )
}

/** A bank of fog: far wider than it is tall, so it reads as a layer of air. */
const bank = (x: number, y: number, rx: number, ry: number, seconds: number, at: number, opacity: number) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#bank)" opacity="${opacity}" style="${move('roll', seconds, at, 'ease-in-out infinite alternate')}"/>`

const snowing = (id: string, path: string, seconds: number, swaying: number, at: number, look: string) =>
  `<g style="${move('sway', swaying, at, 'ease-in-out infinite alternate')}">${falling(id, path, seconds, at, look)}</g>`

/** What the weather adds over the sky. `id` keeps two sets apart while one fades to the other. */
function weather({ sun, condition }: Moment, at: number, id: string): string {
  const light = (1 - 0.75 * blendOf(sun).night).toFixed(2)
  const line = (width: number, opacity: number) =>
    `fill="none" stroke="#bed4e4" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"`
  const flake = (width: number, opacity: number) =>
    `fill="none" stroke="#e6eef7" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"`

  switch (condition) {
    case 'clear':
      return ''
    case 'partly':
      return passing(sun, at, 0.8 * Number(light), id)
    case 'cloud':
      return bank(520, 150, 1150, 260, 88, at, 0.34) + bank(1240, 400, 1050, 240, 104, at, 0.34) + clouds(at, 0.5)
    case 'rain':
      return (
        clouds(at, 0.34) +
        `<g transform="rotate(6 800 500)">${falling(`${id}far`, PATHS.rainFar, 3.4, at, line(1.3, 0.32))}${falling(`${id}near`, PATHS.rainNear, 2.3, at, line(1.8, 0.4))}</g>`
      )
    case 'storm':
      return (
        `<ellipse cx="1180" cy="150" rx="620" ry="330" fill="url(#glow)" opacity=".15" style="${move('swell', 17, at, 'ease-in-out infinite')}"/>` +
        clouds(at, 0.3) +
        `<g transform="rotate(12 800 500)">${falling(`${id}far`, PATHS.rainFar, 2.6, at, line(1.4, 0.36))}${falling(`${id}near`, PATHS.rainNear, 1.7, at, line(2, 0.42))}</g>`
      )
    case 'fog':
      return (
        bank(420, 210, 1050, 190, 74, at, 0.42) +
        bank(1280, 400, 980, 150, 96, at, 0.38) +
        bank(560, 610, 1200, 230, 83, at, 0.46) +
        bank(1180, 860, 1150, 210, 68, at, 0.42)
      )
    case 'dust':
      return (
        '<rect width="1600" height="1000" fill="url(#dust)" opacity="' + light + '"/>' +
        `<path d="${PATHS.motes}" fill="none" stroke="#e2bd88" stroke-width="2.4" stroke-linecap="round" opacity=".22" style="${move('sway', 64, at, 'ease-in-out infinite alternate')}"/>`
      )
    case 'snow':
      return (
        clouds(at, 0.26) +
        snowing(`${id}far`, PATHS.snowFar, 46, 19, at, flake(3, 0.3)) +
        snowing(`${id}near`, PATHS.snowNear, 31, 13, at, flake(5, 0.32))
      )
  }
}

/** How well the sun, moon and stars show through each kind of weather. */
const THROUGH: Record<Condition, number> = { clear: 1, partly: 0.85, cloud: 0.25, rain: 0, storm: 0, fog: 0.12, dust: 0.45, snow: 0 }

/**
 * Where the sun is drawn: in the clear margin right of the words, climbing until
 * noon and sinking after, with a small drift from left to right. The climb levels
 * off, and stops short of the top, which a wide window crops.
 */
const placeOf = (sun: Sun) => ({
  x: 1385 + 45 * Math.max(-1, Math.min(1, sun.hour / 100)),
  y: 900 - 600 * Math.max(-0.1, 1 - Math.exp(-sun.height / 18)),
})

/** Twelve rays around the origin, long and short by turns. */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const [cos, sin] = [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]
  const end = i % 2 === 0 ? 92 : 78

  return `M${n(62 * cos)} ${n(62 * sin)}L${n(end * cos)} ${n(end * sin)}`
}).join('')

/** Gone below the horizon and behind full cloud. Haze softens the line less than it does the glow. */
const lineOf = ({ sun, condition }: Moment) =>
  condition === 'cloud' ? 0 : 0.65 * Math.sqrt(THROUGH[condition]) * ramp(sun.height, -3, 3)

/**
 * The sun as a line drawing. It sits outside the sky's fade and glides from its
 * last place instead, or two suns would show for as long as the fade lasts.
 */
function sunLine(now: Moment, before: Moment | null): string {
  const opacity = lineOf(now)
  const last = before === null ? opacity : lineOf(before)

  if (Math.max(opacity, last) < 0.02) {
    return ''
  }
  const { x, y } = placeOf(now.sun)
  const from = placeOf((before ?? now).sun)
  const { day } = blendOf(now.sun)
  const color = mix(now.sun.hour < 0 ? '#ffc4a8' : '#ffb07a', '#ffe6b8', day)
  const glide =
    before === null
      ? ''
      : `<style>@keyframes glide{from{transform:translate(${n(from.x - x)}px,${n(from.y - y)}px);opacity:${last.toFixed(2)}}}</style>`

  return (
    `${glide}<g class="pin"><g opacity="${opacity.toFixed(2)}"${before === null ? '' : ' style="animation:glide 90s ease-in-out both"'}>` +
    `<g transform="translate(${n(x)} ${n(y)})" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round">` +
    `<circle r="44"/><path d="${RAYS}"/></g></g></g>`
  )
}

const MOON = 36

/**
 * The moon in its phase, around the origin. A half circle is its lit edge, and half
 * an ellipse is the line between light and dark: its width makes every phase.
 */
function moonShape({ age, isSouthern }: Moon): string {
  const isGrowing = age < 0.5
  const side = Math.cos(2 * Math.PI * age)
  const lit = (1 - side) / 2
  const edge = `A${n(MOON * Math.abs(side))} ${MOON} 0 0 ${side > 0 ? 0 : 1} 0 -${MOON}z`
  // Drawn lit on the right, leaning towards the sun below, then mirrored to suit.
  const flip = isGrowing === isSouthern ? 'scale(-1 1) ' : ''

  return (
    `<circle r="150" fill="url(#moonlight)" opacity="${(0.12 + 0.88 * lit).toFixed(2)}"/>` +
    // The dark part, just visible, so a new moon still has a place in the sky.
    `<circle r="${MOON}" fill="#dfe5ff" fill-opacity=".04" stroke="#dfe5ff" stroke-width="1.2" stroke-opacity=".14"/>` +
    `<g transform="${flip}rotate(20)"><path d="M0 -${MOON}A${MOON} ${MOON} 0 0 1 0 ${MOON}${edge}" fill="#dfe5ff" opacity=".42"/></g>`
  )
}

/** The sky itself: its color, and the sun's glow or the stars. */
function sky({ sun, moon, condition }: Moment, at: number, id: string): string {
  const blend = blendOf(sun)
  const { skyTop, skyFoot } = paletteOf(blend, condition)
  const through = THROUGH[condition]
  let out =
    `<linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyTop}"/><stop offset="1" stop-color="${skyFoot}"/></linearGradient>` +
    `<rect width="${W}" height="${H}" fill="url(#${id}sky)"/>`
  const up = through * (1 - blend.night)

  if (up > 0.02) {
    const { x, y } = placeOf(sun)
    const color = condition === 'dust' ? '#e8b878' : blend.day > 0.5 ? '#cfe8f7' : sun.hour < 0 ? '#ffb59a' : '#ff9a5c'

    out +=
      `<radialGradient id="${id}sun"><stop offset="0" stop-color="${color}" stop-opacity=".38"/><stop offset=".35" stop-color="${color}" stop-opacity=".18"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>` +
      `<circle class="pin" cx="${n(x)}" cy="${n(y)}" r="520" fill="url(#${id}sun)" opacity="${up.toFixed(2)}"/>`
  }
  const dark = through * blend.night

  if (dark > 0.02) {
    const star = (path: string, width: number, seconds: number, color: string) =>
      `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity=".5" style="${move('twinkle', seconds, at, 'ease-in-out infinite alternate')}"/>`

    out +=
      `<g opacity="${dark.toFixed(2)}">${star(PATHS.starsA, 1.8, 7, '#cdd5f2')}${star(PATHS.starsB, 2.4, 11, '#e6eaff')}${star(PATHS.starsC, 3.4, 15, '#fff1dc')}` +
      // Low enough that a window three times as wide as it is tall still shows all of it.
      `<g class="pin"><g transform="translate(1440 292)">${moonShape(moon)}</g></g></g>`
  }

  return out
}

const DEFS =
  '<radialGradient id="puff"><stop offset="0" stop-color="#8794a2" stop-opacity=".55"/><stop offset="1" stop-color="#8794a2" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="glow"><stop offset="0" stop-color="#a9a5e6" stop-opacity=".5"/><stop offset="1" stop-color="#a9a5e6" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="moonlight"><stop offset="0" stop-color="#cdd6ff" stop-opacity=".3"/><stop offset="1" stop-color="#cdd6ff" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="bank"><stop offset="0" stop-color="#aab4bb" stop-opacity=".6"/><stop offset=".5" stop-color="#aab4bb" stop-opacity=".28"/><stop offset="1" stop-color="#aab4bb" stop-opacity="0"/></radialGradient>' +
  '<linearGradient id="dust" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6334" stop-opacity=".12"/><stop offset="1" stop-color="#b07c3e" stop-opacity=".34"/></linearGradient>'

/**
 * The whole scene. With a `before`, the sky fades from it over 90 seconds, and the
 * weather too where that changed. With motion off, only `now` shows.
 */
export function sceneOf({ now, before, at }: Look): string {
  const changes = before !== null && before.condition !== now.condition

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><style>${KEYFRAMES}${PIN}</style><defs>${DEFS}</defs>` +
    (before === null ? '' : sky(before, at, 'p')) +
    `<g${before === null ? '' : ' class="arrive"'}>${sky(now, at, 'n')}</g>` +
    sunLine(now, before) +
    (changes ? `<g class="leave">${weather(before, at, 'q')}</g>` : '') +
    `<g${changes ? ' class="arrive"' : ''}>${weather(now, at, 'm')}</g></svg>`
  )
}
