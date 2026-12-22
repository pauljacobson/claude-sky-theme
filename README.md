# Sky theme

A dark theme for Claude Desktop with a quiet, moving sky behind the chat. It follows the time of day, the weather where you are, the Sun's real position and the Moon's real phase.

## What you see

- **Colours** blend between dawn, day, dusk and night as the Sun moves, and are tinted by the weather.
- **The Sun** is a line drawing in the margin to the right of the chat. It climbs until midday and sinks after, and moves every 15 minutes.
- **The Moon** shows its real phase, one shape per night. It is mirrored for places south of the equator. It stays in one spot and does not follow moonrise or moonset.
- **The weather** adds clouds, rain, storms, fog, dust or snow:

| Weather | When | The Sun |
| --- | --- | --- |
| Clear | Under 30% cloud | Bright |
| Partly cloudy | 30-79% cloud, or reported as partly cloudy | Bright, with clouds drifting across it |
| Overcast | 80% cloud or more, or reported as overcast | Hidden |
| Rain, storm, snow | Reported by the weather service | Hidden |
| Fog, dust | Fog reported or visibility under 1 km; dust at 120 µg/m³ or more | Faint |

## The /sky command

| Command | What it does |
| --- | --- |
| `/sky` | Says what is showing and when the weather was last checked |
| `/sky dusk rain` | Previews a time of day, a kind of weather, or both |
| `/sky auto` | Goes back to the live sky |
| `/sky off` | Turns the theme off in this session |

Times: `dawn`, `day`, `dusk`, `night`. Weather: `clear`, `partly`, `cloud`, `rain`, `storm`, `fog`, `dust`, `snow`. Some everyday words work too, such as `sunset`, `overcast` and `partly cloudy`.

## Settings

The plugin has three settings: a place name, a latitude and a longitude. Their defaults are in `.claude-plugin/plugin.json`.

## Privacy

The weather comes from [Open-Meteo](https://open-meteo.com), checked about every 30 minutes. The only personal detail in the request is the latitude and longitude, rounded to one decimal place (about 10 km). The place name is never sent. The Sun and Moon are worked out on this computer.

If the weather can't be checked, the last reading is used for up to three hours, and then the sky shows as clear.

## Files

| File | What it does |
| --- | --- |
| `hooks/register.tsx` | Starts the theme, checks the weather and answers `/sky` |
| `hooks/sky.ts` | Works out the Sun, the Moon and the kind of weather |
| `hooks/palette.ts` | Picks the colours |
| `hooks/scenes.ts` | Draws the sky as one SVG |
| `hooks/make-colors.js` | Copied from Claude Code's plugin-authoring skill. Leave it as it is |
| `types/index.d.ts` | The types and saved state |
| `hooks/*.test.ts`, `hooks/*.test.tsx` | The tests |

Two easy things to adjust, both in `hooks/scenes.ts`: the strength of the Sun's lines is the `0.65` in `lineOf`, and its path is in `placeOf`.

## Making a change

Edit the files in this folder, not the installed copy under `~/.claude/plugins/cache`. Raise `version` in `.claude-plugin/plugin.json`, then run:

```bash
claude plugin validate ~/.claude/mods/sky-theme
```

```bash
claude plugin test ~/.claude/mods/sky-theme
```

```bash
claude plugin update sky-theme@my-mods
```

Then restart Claude Desktop.
