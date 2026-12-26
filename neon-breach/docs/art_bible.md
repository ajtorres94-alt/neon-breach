# Art bible

One page to check new work against, so every asset, light and effect belongs to the same night.

## Mood
A city a few days after it was abandoned. Damp, quiet, lit by whatever still has power or is burning. Grounded and grimy, never neon. The player should always be able to read the route, the threat and their team-mates.

## Colour
| Role | Colour | Where |
|---|---|---|
| Night | blue-black, sky about (0.035, 0.040, 0.055) | sky, fog, far shadows |
| Safety and direction | warm sodium orange, fire | street lamps, burning barrels, safe rooms |
| Ground | grey-brown, low saturation | asphalt, concrete, dust |
| Accents | faded red, blue, olive, always worn | containers, bus, cars |
| Reserved | cyan = survivors, saturated red = danger or damage, acid green = Spitter and bile | HUD and gameplay only, never decoration |

Variants in the horde carry one loud, worn accent so they can be picked out of a crowd: clown red wig and purple trousers, policeman blue shirt and cap, coach cap and whistle. The reticle is white; red means a kill.

## Light
- One dim, high key light per chapter plus practical lamps. Every bright pool needs a visible source.
- Chapter `light`: Blackout 0.88, Underpass 0.78, Harbor 0.68. Fog ends at 46, 40 and 50 m.
- Shadows are dark but not black: the film pass stops blacks short of zero. If a corner can't be read at brightness 1, add a lamp rather than raising `light`.
- Lamps glow in the air (`drawBeams`) and mist lies below about 1 m (`uMist`, per chapter `theme.mist`, default 0.75).

## Camera
- 90 degrees horizontal by default (player setting), 1.2x zoom or more when aiming.
- Recoil kicks pitch and yaw, widens the view by up to 1.8% and settles in about a sixth of a second. The gun breathes and trails quick turns; aiming cuts both to a fraction. Sway never moves the point of aim.
- "Reduce camera shake" turns all of it off.

## Post-processing
Order: ambient occlusion, bloom, edge smoothing, sharpening, film. ACES tone curve in the world shader.
- Film look 0.6 by default: grain strongest in dark midtones, colour fringing only near the corners, lens smudges only where bloom is behind them. Never at the crosshair. Off on Low.

## Surfaces and impacts
Every surface has colour, relief and gloss. Wet is glossy, dust is matt; nothing is uniformly shiny.
| Hit | Effect |
|---|---|
| Steel (metal, rust, painted panels) | sparks, a punched hole with a bright rim, thin smoke |
| Concrete, asphalt, stone, tile | pale chipped hole, grit, a puff of dust |
| Brick | the same in brick red |
| Wood | splintered hole along the grain, splinters |
| Bodies | short dark mist |

Set in `SURFACES` in `client/impacts.js`. Holes only go on real walls, floors and slabs, not on boxes hidden inside a model.

## Models
- Metres, y up. Pivot on the ground in the middle, except guns (trigger hand).
- Close-up budgets: common infected 10-12k, specials 14-17k, survivors 19-23k, held guns about 24k, vehicles up to 26k, clutter under 3k. Characters and guns need three levels of detail.
- Edges are bevelled and worn, never razor sharp. Dirt collects low and in creases, wear shows on corners and handles.
- What exists and what is still wanted: `asset_checklist.md`.
