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
| `/sky place Berlin` | Sets where the sky is for, by name or by coordinates such as `52.5, 13.4` |
| `/sky place` | Says which place is set |
| `/sky auto` | Goes back to the live sky |
| `/sky off` | Turns the theme off in this session |

Times: `dawn`, `day`, `dusk`, `night`. Weather: `clear`, `partly`, `cloud`, `rain`, `storm`, `fog`, `dust`, `snow`. Some everyday words work too, such as `sunset`, `overcast` and `partly cloudy`.

See [COMMANDS.md](COMMANDS.md) for the full guide, with examples, every word that works, and what to do when something goes wrong.

## Setting your place

Run `/sky place` with the name of your town. It is remembered for every session, and other open sessions follow within about five minutes.

If several towns share the name, the reply says which one was picked and how to ask for another, such as `/sky place Berlin, New Hampshire`. If nothing is found, try the English name.

Until a place is set, the theme shows the daylight in Greenwich with no weather.

## Privacy

The weather comes from [Open-Meteo](https://open-meteo.com), checked about every 30 minutes once a place is set. The request holds your latitude and longitude, rounded to one decimal place (about 10 km).

A place name you type is sent to Open-Meteo's place search once, when you run the command. To avoid that, give coordinates instead. Only the name and the rounded coordinates are kept, on this computer. The Sun and Moon are worked out here too.

If the weather can't be checked, the last reading is used for up to three hours, and then the sky shows as clear.

## Files

| File | What it does |
| --- | --- |
| `hooks/register.tsx` | Starts the theme, checks the weather and answers `/sky` |
| `hooks/sky.ts` | Works out the Sun, the Moon and the kind of weather |
| `hooks/place.ts` | Reads place names, coordinates and search results |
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
