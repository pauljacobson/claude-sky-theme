// Where the sky is for. Plain functions: nothing here touches the app, the
// store or the network.

/** Coordinates to one decimal place, about 10 km: the most that is ever kept or sent. */
export type Place = { name: string; latitude: number; longitude: number }

/** Until a place is set: the sun over Greenwich, and no weather. */
export const UNSET: Place = { name: 'Greenwich', latitude: 51.5, longitude: 0 }

const isWithin = (x: unknown, limit: number): x is number =>
  typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= limit

const rounded = (x: number) => Math.round(x * 10) / 10

const placeOf = (name: string, latitude: unknown, longitude: unknown): Place | undefined =>
  isWithin(latitude, 90) && isWithin(longitude, 180)
    ? { name, latitude: rounded(latitude), longitude: rounded(longitude) }
    : undefined

/** A stored value is another version's, or anyone's: read it as unknown. */
export function isPlace(x: unknown): x is Place {
  const p = x as Place | null | undefined

  return typeof p === 'object' && p !== null && typeof p.name === 'string' && isWithin(p.latitude, 90) && isWithin(p.longitude, 180)
}

const COORDINATES = /^([-+]?\d+(?:\.\d+)?)\s*[,\s]\s*([-+]?\d+(?:\.\d+)?)$/

/** A place typed as "52.5, 13.4", `bad` where those are off the map, or undefined for a name. */
export function parseCoordinates(text: string): Place | 'bad' | undefined {
  const found = COORDINATES.exec(text.trim())

  if (found === null) return undefined
  const place = placeOf('', Number(found[1]), Number(found[2]))

  return place === undefined ? 'bad' : { ...place, name: `${place.latitude}, ${place.longitude}` }
}

export const searchUrl = (name: string) =>
  `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json`

export type Found = {
  place: Place
  /** The place in full, such as "Berlin, State of Berlin, Germany". */
  label: string
  /** Other towns of the same name, each as something to type instead. */
  others: string[]
}

const word = (x: unknown) => (typeof x === 'string' ? x.replace(/\p{C}/gu, '').trim().slice(0, 60) : '')

/** Undefined where the answer is no answer; null where it names nowhere. */
export function parseSearch(text: string): Found | null | undefined {
  let answer: unknown

  try {
    answer = JSON.parse(text)
  } catch {
    return undefined
  }
  if (typeof answer !== 'object' || answer === null) return undefined
  const { results } = answer as { results?: unknown }
  const rows = (Array.isArray(results) ? results : []).filter(row => typeof row === 'object' && row !== null) as Record<string, unknown>[]

  for (const [i, row] of rows.entries()) {
    const name = word(row.name)
    const place = placeOf(name, row.latitude, row.longitude)

    if (name === '' || place === undefined) continue
    const partsOf = (r: Record<string, unknown>) => [...new Set([word(r.name), word(r.admin1), word(r.country)])].filter(Boolean)
    // Towns alone: the search also lists airports, parks and farms.
    const others = rows
      .slice(i + 1)
      .filter(r => word(r.name) === name && typeof r.population === 'number')
      .map(r => partsOf(r).slice(0, 2).join(', '))

    return { place, label: partsOf(row).join(', '), others: [...new Set(others)].slice(0, 2) }
  }

  return null
}
