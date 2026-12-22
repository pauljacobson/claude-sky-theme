# Sky theme commands

Everything is done with one command, `/sky`. Type it in the message box of a Claude Desktop session.

## Quick start

1. Set where you are: `/sky place Berlin`
2. Check that it worked: `/sky`
3. Try a preview: `/sky dusk storm`
4. Go back to the live sky: `/sky auto`

## See what is showing

`/sky`

Says the place, the time of day, the weather, and how long ago the weather was checked. It also lists the words you can use.

## Set your place

| Type | To |
| --- | --- |
| `/sky place Berlin` | Set the place by name |
| `/sky place Berlin, New Hampshire` | Pick one of several towns with the same name |
| `/sky place 52.5, 13.4` | Set the place by coordinates, latitude first |
| `/sky place -33.9, 151.2` | Use minus for south and west |
| `/sky place` | See which place is set |

The sky changes straight away. The place is remembered on this computer for every session, including after the app is closed. Other open sessions follow within about five minutes.

A name is sent once to Open-Meteo's place search. Coordinates skip the search.

## Preview a sky

Name a time of day, a kind of weather, or both, in any order. Capital letters don't matter.

| Type | To see |
| --- | --- |
| `/sky dawn clear` | A clear sunrise |
| `/sky day partly cloudy` | Clouds drifting across the Sun |
| `/sky night clear` | Stars, and the Moon in tonight's phase |
| `/sky snow` | Snow, at the current time of day |
| `/sky sunset` | Sunset, in the current weather |

A preview stays until you run `/sky auto`, set a place, or start a new session. It shows only in the session you type it in.

### Times of day

| Time | Words that work |
| --- | --- |
| Dawn | `dawn`, `sunrise`, `morning` |
| Day | `day`, `noon`, `midday` |
| Dusk | `dusk`, `sunset`, `evening` |
| Night | `night`, `midnight` |

### Weather

| Weather | Words that work |
| --- | --- |
| Clear | `clear`, `sunny` |
| Partly cloudy | `partly`, `partial`, `partly cloudy` |
| Overcast | `cloud`, `clouds`, `cloudy`, `overcast` |
| Rain | `rain`, `rainy` |
| Storm | `storm`, `stormy`, `thunder` |
| Fog | `fog`, `foggy` |
| Dust | `dust`, `dusty`, `haze`, `sharav` |
| Snow | `snow`, `snowy` |

## Go back to the live sky

`/sky auto`

Ends a preview, or turns the theme back on after `/sky off`.

## Turn the theme off

`/sky off`

Turns it off in this session only. New sessions start with it on. To turn it off everywhere, disable the plugin.

## If something isn't right

| What you see | What to do |
| --- | --- |
| "No place is set" | Run `/sky place` with your town |
| "isn't a time or weather I know" | Check the word lists above. For a location, put `place` first: `/sky place Berlin`, not `/sky Berlin` |
| "No place called ... was found" | Try the English name, add the region or country, or use coordinates |
| "The place search didn't answer" | Check your connection and try again, or use coordinates |
| "Those coordinates are off the map" | Put latitude first (-90 to 90), then longitude (-180 to 180) |
| "It isn't showing here" | The theme draws only in the desktop and mobile apps, not in a terminal or editor |
| The weather looks wrong | It is checked about every 30 minutes. Run `/sky` to see when it was last checked |
| The sky doesn't change | A preview may be on. Run `/sky auto` |
