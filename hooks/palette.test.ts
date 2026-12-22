import { expect, test } from 'claude-code/testing'

import type { Condition } from '../types'
import { TEXT, contrast, paletteOf, themeOf } from './palette'
import { SLOT, blendOf, sunAt } from './sky'

export const CONDITIONS: Condition[] = ['clear', 'partly', 'cloud', 'rain', 'storm', 'fog', 'dust', 'snow']

for (const [season, start] of [['winter', Date.UTC(2026, 11, 21)], ['summer', Date.UTC(2026, 5, 21)]] as const) {
  test(`every condition paints and reads well at every slot of a ${season} day`, async () => {
    for (let slot = 0; slot < 96; slot++) {
      const blend = blendOf(sunAt(start + slot * SLOT, 30, 31.2))
      for (const condition of CONDITIONS) {
        const palette = paletteOf(blend, condition)
        for (const surface of palette.surfaces) {
          expect(contrast(TEXT.primary, surface) >= 7).toBe(true)
          expect(contrast(TEXT.muted, surface) >= 4.5).toBe(true)
        }
        // The colour tool is slow, so every fourth slot: each hour of the day.
        if (slot % 4 === 0) {
          expect(themeOf(palette).problems.filter(line => line.startsWith("Desktop won't paint"))).toEqual([])
        }
      }
    }
  })
}
