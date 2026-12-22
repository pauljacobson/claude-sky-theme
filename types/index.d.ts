export type Condition = 'clear' | 'partly' | 'cloud' | 'rain' | 'storm' | 'fog' | 'dust' | 'snow'

export type Phase = 'dawn' | 'day' | 'dusk' | 'night'

/** How much of each time of day is showing. The four add up to 1. */
export type Blend = Record<Phase, number>

/** Where the sun is: its height in degrees, and its hour angle (0 at noon, negative before). */
export type Sun = { height: number; hour: number }

/** The moon's age as a share of its cycle: 0 new, 0.25 first quarter, 0.5 full. South of the equator it looks mirrored. */
export type Moon = { age: number; isSouthern: boolean }

/** One moment of sky: everything a palette and a scene are made from. */
export type Moment = { sun: Sun; moon: Moon; condition: Condition }

/** What is on screen now, and what it fades in from. `at` keeps motion continuous. */
export type Look = { now: Moment; before: Moment | null; at: number }

export type Mode =
  | { kind: 'auto' }
  | { kind: 'off' }
  | { kind: 'preview'; phase: Phase | null; condition: Condition | null }

declare module 'claude-code' {
  interface PluginState {
    'sky-theme': { mode: Shaped<Mode>; look: Shaped<Look | null> }
  }
}
