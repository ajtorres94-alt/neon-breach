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
- Nothing glows in mid air. `client/lights.js` hangs every bulb from a ceiling, a wall bracket, a cable across the street or a pole; a light that belongs to a model is marked `on: 'inside'`. `test/lights.js` checks it.
- Chapter `light`: Blackout 0.6, Underpass 0.5, Harbor 0.5: light comes from lamps, fires and flashlights, not from the sky. Fog ends at 46, 40 and 50 m.
- Shadows are dark but not black: the film pass stops blacks short of zero. If a corner can't be read at brightness 1, add a lamp rather than raising `light`.
- Everything that moves throws a real shadow (`renderDyn`), away from the nearest lamp, or the moon where there is none.
- The eyes of the infected glow a dull yellow. Teammates are outlined along their own silhouette: blue, red when they need help, white when the next fall kills them.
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
| Bloater bursting | wet cloud, gobs that fly and stick, lumps, a puddle; never a plain sphere (`client/gore.js`) |

Set in `SURFACES` in `client/impacts.js`. Holes only go on real walls, floors and slabs, not on boxes hidden inside a model.

## Models
- Metres, y up. Pivot on the ground in the middle, except guns (trigger hand).
- Close-up budgets: common infected 10-12k, specials 14-17k, survivors 19-27k, held guns about 24k, vehicles up to 26k, clutter under 3k. Characters and guns need three levels of detail.
- Edges are bevelled and worn, never razor sharp. Dirt collects low and in creases, wear shows on corners and handles.
- Nothing on a map may show its facets: soft things use `lump` (art/story.py), living shapes `sculpt` (art/sculpt.py), round things at least 12 sides, 40 when they are wider than a metre.
- Sandbag walls come in four arrangements (`sandbags` in client/mapmesh.js); no two bags lie the same way. The bags are three modelled burlap sacks (`sandbag_a` to `sandbag_c`) in real weave (`sand`), slumped, with tied ends.
- No trim strips between the storeys of a building: walls run clean from the ground to the roof line.
- Fire on the ground is made of patches that catch, climb and die one by one (`shared/fire.js` decides where, `client/blaze.js` draws it): low at the creeping edge, tall in the middle, scorched ground after. Never a ring of equal flames.
- A dead Tether's smoke is dirty grey, never green, and hides everything behind it, flames too.
- The Brute is built like a silverback: one smooth line from shoulder to fist (`limb` in art/warp.py gives a limb a single thickness curve; never thicken it piece by piece), a hump higher than his head, short bowed legs. Only the head itself takes headshots, not the shoulders round it.
- The Brute runs on its knuckles like a gorilla (`poseApe` in client/models.js) and rears up to hit or throw. Each landing gives the picture a slight jolt; "Reduce shake" turns it off.
- Things are thrown with the left arm (`client/throwables.js`), in first person and on teammates; the gun stays low in the right hand.
- The horde is heard before it is seen: `roarfar` streets away, `roarloop` close, both from `art/roar.py`, with eight separate voices screaming over it (`screechloop`, `art/screech.py`). None of them may sound like a special: players listen for those.
- What you throw is modelled (`art/throwables.py`), glass and all, with the printed side towards you in first person; anything burning in the hand uses real flames (`R.vmFlame`), never solid cones.
- Bullet trails are short thin streaks, thinner near the eye; blood flies as fine dark drops, never as balls. A muzzle flash is a ragged star (`client/flash.js`) and lights only what is close: firing must not turn the street to daylight.
- Wrists bend 60 degrees at most (`HOLD` in client/hands.js, `elbowFor` in client/models.js, checked by test/wrists.js).
- What exists and what is still wanted: `asset_checklist.md`.

## Buildings
- A wall is never just a wall with a balcony on it. `balcony()` in `shared/town.js` puts a whole house there: it stands out of the fence, has four faces and a roof.
- A row of houses that stops in the open gets a corner house (`corners()`), wherever 2.4 m stay free round it.
- Nothing crosses a window (`test/windows.js`).
- No concrete strips up the walls: a wall is brick, windows, doors and pipes.

## Survivors
Ordinary people in what they wore that day, each known from behind by one thing: briefcase, satchel, SECURITY, RESCUE, axe, bedroll. No military kit. The cyan armband is the only team colour on them.

## Taking a hit, falling, hopping
- Nobody plays a death animation. The dead are their own skeleton turned into weights and strings (`client/ragdoll.js`): they start in the pose they died in, with the speed they had, take the blow where it landed, and fall as that works out. Muscles let go one after the other. Bodies laid out by the map and the Spider keep a fixed pose.
- The living give where they are hit (`react` in `client/models.js`): a face snaps back, a shoulder turns, a belly folds, a knee buckles. Straight again in under a second. The server decides who stumbles (`HITS` in `shared/outbreak.js`): commons often, light specials on a heavy hit, never the Brute, Rammer, Vanguard or Spider.
- Specials go over anything up to 1.45 m (`VAULT`): hands down, knees up. A Brute lands with a thump. Commons still climb or go round, and flipped tables still have to be beaten down.
- Each special has a jump of its own (`client/jumps.js`): Lurker a cat, Tether a hurdler, Bloater on his belly, Spitter on one hand, Rammer shoulder first, Crawler off his palms, Vanguard between his shields, Weeper as if lifted, Spider pair of legs after pair, Brute over his fists. The specials people play use the same ones.
- Every special has a plain claw swipe (`SWIPE` in `client/attacks.js`, sound `swipe`) for whenever its special attack is not ready; every third blow is its own kind (`ATTACK`). Lurker, Tether and Weeper swipe anyway. The Lurker carries no skateboard.
- A Tether that has reeled somebody in claws at them from both sides (`RAKE` in `client/rip.js`). Whoever lies under a Rammer or a Lurker is laid clear of walls (`layOut`, `LAID`; `test/room-to-lie.js`).
- Fire (`shared/fire.js`, drawn by `client/blaze.js`): a bottle throws 10-20 burning drops that bounce, splatter and leave streaks; each puddle is a cell with fuel and heat that lights its neighbours; wood, crates, hedges and dry ground burn by themselves and are climbed, concrete only burns while there is petrol on it, water puts it out, the wind leans on it, and the rim dies first. Most infected and all teammates go round it; Brutes, Vanguards, Weepers and the spider do not care, and nor do three commons in ten.
- Where fire comes from: flames, fireball and smoke are filmed from a 3D fluid simulation of our own (`art/fluid.py`, about two minutes each; sheets in `client/fx`), played between frames with the simulation's own motion, smoke lit from five sides. Colours are Planck's law (`body` in `client/gl.js`), never picked by hand. A bottle goes up in a third of a second of fireball with a flash of light; each patch is char that catches torchlight inside a ring of petrol that burns away inwards; ash flakes fall; one fire at a time throws real shadows (`renderFire`), swayed by its flicker. Texture units 8-15 belong to fire.
- How fire looks (`client/blaze.js`; shaders FLAME, card kinds 10 and 11 in `client/gl.js`): every tongue lives half a second or so, is fullest a fifth of the way through, cools from yellow to orange, deep red and soot, and fades where it meets the ground. Petrol glistens before it catches; the ground under it glows in cracks, cools to soot and wears off in 20-40 s, with noise fixed to the world so patches join up. Black smoke while it burns, pale steam as it goes out, both lit from below and swirling (`curl`); sparks; one flickering light in the middle; the air above it swims (`swim` in `client/post.js`).
- Each special runs and stands in its own way and throws its whole body into its special attack (`client/manners.js`): the Lurker low and springy, the Tether loose-limbed, the Bloater waddling, the Spitter neck first, the Rammer after his own arm, the Weeper with both hands out. Poses melt into each other over a sixth of a second (`fade` in `client/models.js`).
- Survivors (`client/survive.js`): feet follow the way they move, a limp under 40 health, the gun carried low in a sprint, down on one elbow with a pistol, on one knee over a friend, bandaging, getting up, reloading.
- Guns in the hand: blued steel rubbed bright on every edge (how sharply a surface bends is worked out on loading, `bend` in `client/gunmodels.js`), scratches, oil and grime, wood with rings and pores, coated lenses, something to reflect; milled seams, screws and markings come from `detail()` in `art/guns.py`.
- Each special also strikes in its own way (`client/attacks.js`) and with its own sound (`hit_<kind>`, `strikes()` in `art/sounds.py`): crossing cuts, a lash, a belly, a bite, an uppercut, gnawing, two doors slamming, nails, two stings, both fists. Claws in a survivor always sound like flesh (`flesh`); a Lurker on top of somebody rips (`rip`, timed by `RIP`).
- Being hit: the picture goes red, deepest on the side it came from, and clears in about a second. Nothing red stays on the screen of somebody who is not being hurt.
- Thrown (`FLING`): a Vanguard's shove 10 m, a Brute's fist 5.5 m, then flat on your back, seen with your own eyes. Pinned by a Lurker, Tether or Rammer you see yourself from behind (`third()`); with a wall there the camera goes to the side.
- A Brute hits cars (`shared/loose.js`, `server/cars.js`, `client/cars.js`). They never come to rest across a street.
- `test/ragdoll.js` and `test/hits.js` hold all of it.

## Dead skin and old steel
- The skin of every infected is greyed and darkened in the shader (`deadSkin`, `DEADC`, `DEADL` in `client/models.js`), about 30% on screen, with half the wet shine gone. Wounds, clothes and eyes are left alone.
- Drums are dark, chalky paint with a little sheen (`DRUM` in `client/mapmesh.js`). An oil drum stays recognisably red with ochre bands: people have to know it blows up.

## Guns
Each keeps the finish of the thing it is modelled on (`PAL` in `art/guns.py`): black service pistol, stainless magnum, nickel hand cannon, wood and orange rifle, sand-coloured carbine, green bullpup and long rifle, walnut pump, grey combat shotgun, red shells on the autoloader. Wrists bend from the hand into the forearm (`bendWrist`), never at an angle.

## Sound
Recordings, layered: crack, body, chest and the answer of the place. Warnings come first: each special has a voice you can name with your eyes shut. The score is four layers in D (dread, unease, horde, Brute) that follow the tension.

## Light and surfaces (HDR renderer)

- Scene is drawn in linear half-float light and goes through one film curve at the end (`TONE` in `client/post.js`). Shaders that think in screen colours (sky, fire, particles, fog) wrap their output in `SCR()`.
- Surfaces are Lambert + GGX with inverse-square lamps. The map itself also gets broken-up tiling, stains, streaks and dirt along the foot of ground-floor walls (`uWorld`).
- Wet ground: how much each material can hold is `WET` in `client/gl.js`. The map writes its wetness to alpha; `SSR_FS` mirrors the screen in it. Under a roof it is cut to a quarter.
- Light in the air: `AIR_FS`, half resolution. Embers, ash and dust: `client/air.js`, no stored state.
- Each chapter has its own colour grade: `theme.grade` { shadow, mid, high, sat, contrast }. Keep the picture about as dark as it is: compare average brightness before and after any change.
- Quality: High = everything; Medium = the same with 2x smoothing; Low = no reflections, no light in the air. If the frame rate stays under 36 at reduced resolution the game drops light in the air first, then reflections.
- No half-float targets: the old 10-bit path is used (`window.__noHDR = 1` forces it for testing).
