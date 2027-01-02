# Dead2Rights

A co-op zombie shooter in the browser, built as a spiritual successor to Left 4 Dead. Up to six survivors fight from one safe room to the next through linear, choke-pointed chapters while an **AI Director** reads how the team is doing and decides what comes at them, and when. In **Versus**, one squad plays the survivors while the other plays the special infected, then they swap.

Node server (`ws`) + a dependency-free WebGL client. No build step and no CDN: sounds are generated in code; characters, guns, hands, props and surfaces are made by the scripts in `art/`.

## Run it

```bash
npm install
npm start          # http://localhost:3000   (PORT env var overrides)
npm test           # chapter validation, bot campaign runs, Versus, plus the engine tests
```

Deploy anywhere that runs Node ≥ 18 (Railway, Fly, Render…): the start command is `npm start`, it listens on `$PORT`, and `/healthz` returns `ok`. WebSockets are served on `/ws` of the same origin.

## The game

- **Campaign**: up to six people (bots make up the team to four; a player who joins mid-chapter takes over a bot's body, or drops in beside a teammate when there is none). Three chapters: **Blackout** (city streets at night), **Underpass** (a jammed highway, a motel and a fairground), **Harbor** (rooftops, tunnels and a hospital, ending with a helicopter on its roof). Health, weapons and items carry between chapters. A wipe restarts the chapter. Difficulty: Easy / Normal / Hard / Expert.
- **Versus** (6v6): squad A plays survivors while squad B plays the special infected, then they swap on the same layout (same barricades, items and boss). Score per half = how far each survivor got (up to 100 each) + 25 per survivor who reaches the safe room. Infected players wait as ghosts, pick a spot out of every survivor's sight (at least 9 m away) and spawn; the Director hands the Brute to an infected player. While a player waits for their next special they steer **one of the horde** instead of watching (`BODY` in `shared/outbreak.js`); when the special is ready, Use takes it.
- **Survivors**: 100 health, limp below 40. At 0 you go down (300 bleed-out health, you can still fire your pistol); a teammate holds Use for 4 s to revive you with 30 temporary health. The third time you go down you die ("black and white" after the second). Dead survivors wait in a **rescue closet** further along the route until the team opens the door. Carry one primary, a pistol, a medkit (4.5 s to heal 80% of missing health and clear black-and-white), pills (+50 temporary health that bleeds away) and one throwable: **pipe bomb** (beeps, draws the horde, explodes), **molotov** (fire area), **bile jar** (the horde attacks wherever it lands). **Shove** knocks infected back and frees a pinned teammate.
- **The infected**: the **horde** (fast, weak, dangerous in numbers) and seven **specials**, each with a sound cue you learn to hear coming:
  - **Lurker**: stalks crouched, then leaps on one survivor and pins them, slashing until someone shoves or shoots it off.
  - **Tether**: hooks a survivor with a long tongue from 19 m and drags them away; breaking line of sight or killing it frees them.
  - **Bloater**: slow and fragile; its bile blinds survivors and calls a mob onto them. Bursts (and splashes bile) when shot up close.
  - **Spitter**: lobs acid that leaves a burning pool, to break up a team holding a corner.
  - **Rammer**: braces for half a second, then charges in a straight line, carries off the first survivor it hits and pounds them into the ground. It can't be shoved; kill it or sidestep and let it hit a wall.
  - **Crawler**: lies in a pool of blood pretending to be dead on the team's path, grabs the first survivor who walks past and holds them on the spot. Shove it off, or shoot suspicious bodies from a distance.
  - **Vanguard**: walks at the head of 20-30 infected behind two big oval shields of bone grown out of his forearms. A bullet into the shields does a tenth of its damage and hits nobody behind them. Go round him, throw something over him, or wait until he staggers. Up close he bashes. He can't be shoved and doesn't climb.
  - **Horde variants** that lift the ordinary infected around them: the **clown** pulls a crowd along with him, the **policeman** has 30% more health and makes those near him hit 10% harder, the **coach** runs 15% faster and so does everyone near him. Kill them first.
  - Bosses: the **Brute** (4000 health, as the Tank, punches survivors across the room, throws slabs of concrete) and the **Weeper** (sits sobbing in the dark; startle her and she incapacitates one survivor instantly).
- **Helicopter** (where there is sky overhead): every one or two minutes it flies over with a searchlight and drops one thing a little ahead of the team, on a parachute with a red flare. Times and odds are `HELI` in `shared/outbreak.js`.
- **Supplies lie where they make sense** (`furnish`, `police`, `locker`, `ambulance`, `triage`, `bench` in `shared/campaign.js`; models in `art/scenes.py`): guns and ammunition by police cars that ran into a wall (gun lockers underground and in buildings), medkits and pills at abandoned ambulances, stretchers and first-aid cabinets, molotovs by fuel cans, pipe bombs by tools, bile by a biohazard case.
- **Left 4 Dead 2's numbers**: Lurker = Hunter, Tether = Smoker, Bloater = Boomer, Spitter, Rammer = Charger, Brute = Tank and Weeper = Witch have its recharge, range, damage and health, for each difficulty and for Versus (`INF` and `VALVE` in `shared/outbreak.js`, measured by `test/valve.js`). Crawler, Vanguard and Spider have no counterpart and follow `DIFFICULTY`.
- **Held by a special**: you are seen from behind, fighting it (`client/pinned.js`: on your back under the Lurker and the Rammer, carried, dragged, held up by the throat), and you scream (`client/distress.js`; a man's or a woman's voice, one pitch for each operator, sounds from `screams()` in `art/sounds.py`). The Tether's tongue (`client/tongue.js`) is built afresh every frame and winds round whoever it has. Teammates get a card with who, how far, which way and what to do; on Expert only what to do.
- **Things to use** (`server/usables.js`, numbers in `USABLES`): red **oil drums** blow up when shot or burnt, set off their neighbours, leave burning oil and hurt survivors too; **fire extinguishers** burst when shot, which staggers and slows the infected near them, frees anyone pinned and puts out fires; **shop tables** can be thrown over into the doorway beside them (Use), which holds the horde until they break it. Survivors can jump over.
- **The dead**: every chapter has 60-70 bodies lying in it, blood dragged over the ground and handprints on walls and cars, in the same places every time (`client/gorescape.js`). A few use the Crawler's body, so a real one can lie among them.
- **Numbers**: about 20 infected around you in quiet stretches, 100 or more at once in a horde (up to 160-200 on Hard and Expert, never above 200). Only a few can claw one survivor at a time.
- **Height**: infected climb to windows, fire escapes, container tops and roofs and drop on the team from there; player infected can climb the same spots.
- **Safe-room doors**: tap Use to open or close, hold it to lock or unlock (from inside). The infected pound on a shut door: a locked one holds far longer. A chapter ends when everyone is in and the door is shut.
- **Blackout** (`shared/blackout.js`): semi-linear, on the same town grid as Harrow Creek (`shared/town.js`). Each run draws one of three starts (Sal's diner, the Meridian hotel, the fifth precinct), which meet at Mercer Square. The middle runs up through the flats, over the shops, across the car park and the roofs to Fifth & Mercer; its last alarm raises two barriers and the team picks one of two safe rooms, the metro stairs or the loading dock (`exits`). The chapter ends when everyone alive is in the same one with the door shut. Each note is tied to the street it was written in, so every start tells its own beginning.
- **Upper floors** (`shared/places.js`): `arcade` (galleries round a hall), `parkade` (over the open top deck), `rooftops` (planks over an alley; whoever falls gets out through the cellar passage), `houses` (up the front stairs, down the back), `stacks` (over the containers) and `flats`. The ground floor is blocked in each, so the way on is upstairs: about 110-150 m of every run in the first three chapters. `test/validate-campaign.js` fails if that shrinks to almost nothing.
- **Harrow Creek** (`shared/harrow.js`): a standalone, semi-linear mission in a rainy mill town. Each run draws one of six versions: three places to start (trailer court, rail sidings, motel) and one of two river crossings (covered bridge or weir). The ways in meet at Mill Square, the crossings meet at the sawmill, and there the team picks its way out: the helicopter on Signal Hill or the boat at the Landing. Five crescendos a run, of three kinds: hold until the gate opens, throw two switches, or run while a siren calls the horde until someone shuts it off. Alarms grow from 35% of a full horde to 75%. `getMap('harrow~k')` gives version k; `Town` in that file builds a map from a grid of cells, streets and links, for more maps like it.
- **Length**: a chapter is a route of about 1,000 m (Blackout 1,011-1,022 depending on the start, Underpass 1,124-1,127, Harbor 1,077, Harrow Creek 957-981 depending on the version). All of them are streets on a grid (`shared/town.js`).
- **Places** (`shared/places.js`): flats with stairs up one side and down the other, houses, a market, an army checkpoint, a ward and an avenue. Dividers between lanes are rows of buildings; balconies, fire escapes and porches only go on a wall with a building behind it.
- **Storytelling** (`shared/story.js`, drawn by `client/notes.js`): survivors' notes, flyers and wall paint tell what happened on each map, in route order. Look at a note from close up to read it in the HUD.
- **Item outlines**: anything you can pick up gets an outline through its own shape within 3 m. The ammo point is a pile of loose ammunition.
- **Player infected** choose where they spawn: the ghost flies freely through walls, the screen says whether the spot is allowed and why not (too close, seen by a survivor, inside a wall), Use jumps to the next survivor, click spawns there.
- **HUD by difficulty** (campaign only, `HUD_CUT` in `shared/outbreak.js`): Easy shows everything; Normal drops key reminders and the weapon numbers; Hard also drops the minimap; Expert has no team list and never shows a teammate's name (the outline round their body and HELP / PINNED stay). Your own card is never in the list: your health is in the corner.
- **Ways** (`wayCosts` in `server/fields.js`): seven ways through every street (five strips from side to side, two that wander). Every infected gets one of them and closes in from its own side; each bot has its own too, and keeps a loose formation round the player it follows. At most one of the places where the street splits has a side barricaded in a run (60% of runs).
- **Light**: what no lamp reaches is `DARK` (0.67) of a chapter's theme, which measures as 30% darker on screen; lamps and flashlights are 10% brighter. The Weeper gets angry faster while a flashlight is on.
- **Downs**: three on Easy, two on Normal, one on Hard, none on Expert; the next one kills. The dead come back in a rescue closet further on, and the team has to open its door.
- **Sprint**: hold Sprint for up to 5 seconds of stamina; it refills in 8 after a short pause.
- **Gunsmith**: eight scopes, barrels, magazines, grips, stocks and attachments per gun, each with a drawback (`shared/gunsmith.js`). The screen belongs to a **bench in every safe room** (`gunbench` in `shared/campaign.js`, `benchAt` and `refit` on the server, `benchPanel` in `client/ui.js`): weapons by type, three parts lying on it, and any one melee weapon from its board. Every gun starts as it comes and parts are **found on the map** (16 to 20 a chapter, beside supplies, one of every four places; `givePart`, `refit`, `loseParts` in `server/outbreak.js`). Everybody can take each one once, planned parts fit themselves, and you keep them from chapter to chapter until you die. Better pistols (revolver, hand cannon) replace the starting one; the launcher only comes from the helicopter. Head shots shorten every weapon's time to kill.
- **Melee** (`MELEE` in `shared/weapons.js`, `onSwing` and `blow` in `server/outbreak.js`, poses in `client/melee.js`, models in `art/melee.py`): knife, steel pipe, bat, sword, sledgehammer, in a slot of their own (key 3). They differ in reach, arc, speed, how many they hit and how hard they stagger.
- **Choke points and events**: Underpass follows the pacing of a travelling-fair campaign (highway, motel, creek, fair, ride tunnel, coaster track, barns, a stage where you make all the noise you can) and Harbor that of a city-to-hospital one (roofs, station, train tunnel, generator, drains, hospital, lift lobby, unfinished floor, helipad); places, names, story and geometry are our own. Both have two starts.
- **Split starts** (`Outbreak.deal`, `drawSplit`): in the campaign the team is dealt out as evenly as possible over a map's places to start, never fewer than two to a place (4 = 2+2, 5 = 3+2, 6 = 2+2+2 or 3+3), people before bots. Each group has its own shelter, alarm, horde (sized for its number) and closets; the first shared alarm waits up to 75 s for everybody. `map.way` says whose street every spot is on. Versus still starts together in one place.
- **Events**: Each chapter has two places where the street splits, and **the Director may barricade one side of one of them**, a **crescendo** (an alarm gate / flood shutter: start it and hold out until it opens) and, in Harbor, a **finale** (radio the boat, survive the waves and two Brutes, then get everyone onto the pier).

## How the AI Director works

The Director is modelled on Michael Booth's description of Left 4 Dead's director ("The AI Systems of Left 4 Dead", GDC 2009). `server/director.js`.

| Left 4 Dead | Here |
|---|---|
| Each survivor has an **intensity** value; it rises in proportion to damage taken, when incapacitated or pinned, and when infected die nearby (less the further away); it decays when no infected are attacking that survivor. The director tracks the highest of the four. | `bump / onHurt / onDown / onPinned / onInfectedDied`; decay `DIRECTOR.decay` per second, only once 2.5 s have passed without an attack. Team intensity = max. |
| **Adaptive pacing**: Build Up (full threat population until intensity peaks) → Sustain Peak (3–5 s more) → Peak Fade (minimal population until intensity drops and the fighting lulls) → Relax (30–45 s, or until the team has travelled far enough), then Build Up again. | Same four phases (`peak` 0.85, `sustain` 3–5 s, fade until intensity < 0.35 with nobody engaged, `relax` 30–45 s or 45 m of progress). |
| Pacing changes **frequency**, not amplitude. Full population = wanderers, mobs, specials; minimal = none of those (bosses are unaffected). | Mob and special timers keep running but spawns are held during Fade/Relax; bosses ignore pacing. |
| **Flow distance**: travel distance from the start along the route, used to tell ahead from behind and to place things. | `computeFlow` in `shared/maps.js` (Dijkstra over the nav graph). |
| **Active Area Set**: spawns only near the team and never where a survivor can see. Mobs come mostly (75%) from behind; Boomers spawn ahead; Smokers prefer high ground. | `pickSpawn`: 14–42 m of walking from the nearest survivor, hidden from every survivor (line-of-sight to head and feet), 75% of mobs from behind, the Bloater ahead, the Tether on raised spots when it can. |
| **Wandering infected** placed along the route by escape-route length and density; **mobs** every 90–180 s growing from a minimum to 20–30; a Boomer's vomit forces a mob on its victim. | Wanderers at chapter start (`wanderDensity`); mobs every 55–95 s (scaled by difficulty) growing 8 → 22; bile triggers a mob "near the vomit victim". Wanderers wake on sight, being shot at, or nearby gunfire. Far-behind commons are recycled. |
| **Specials** on individually randomised timers, in hidden areas suited to their class. | Per-class timers (26–46 s, so six classes come as often in total as four did), never two of a kind. At once: 3 against four survivors, 5 against five, all 7 against six, where they gather for up to 9 s and attack together. While the team is split, a group never has more on it than one fewer than its people. In Versus (six a side) the AI only fills slots no player holds. |
| **Bosses** placed along the escape route; Tank / Witch / nothing shuffled so the same event doesn't repeat back to back. | Brute / Weeper / nothing, never the same as the previous chapter; the Brute triggers when the team reaches its flow position, the Weeper sits waiting. |
| **Items**: designers place candidate spots, the director picks which ones hold items each game. | Every item spot lists possible items; the Director decides which spots are filled and with what (more medkits when the team arrives hurt). Weapon caches are fixed. |
| Crescendos and finales are scripted panic events. | `startPanic` waves (natural mobs are held off around them); the finale is a stage list: waves → quiet → Brute → waves → quiet → last push with a Brute → escape. |

The horde itself is cheap: every common walks downhill on one **flow field** (a multi-source Dijkstra from all survivors, rebuilt a few times a second, `server/fields.js`), steering straight at its target once it's close with line of sight, spreading out from its neighbours, and getting unstuck on corners.

## Controls

**Mouse & keyboard**: WASD move · mouse aim · click fire · right-click aim · R reload · **E** use / pick up / hold to revive · **V** hold to use a medkit · **Q** pills · **G** throw · **F** shove · **T** flashlight · **X** laser sight (if one is fitted) · C crouch · Space jump · 1 primary, 2 pistol · **Z** tap to ping what is under the crosshair (an infected, an item, a teammate, a drum, a switch, a spot), tap twice for danger, hold for the wheel · Tab scoreboard. As the infected: click to claw, right-click (or E) for your ability; as a ghost, fly anywhere (Space up, C down), E jumps to the next survivor and click spawns where you are. Everything is rebindable in Settings.

**Controller**: left stick move · right stick aim · LT aim · RT fire · A jump · B crouch · X reload · Y switch weapon · RB shove · right-stick click flashlight · LB throw · D-pad down use / revive · D-pad left medkit · D-pad right pills · D-pad up ping (hold for the wheel).

## Layout

```
server/index.js        HTTP static + /api/rooms + WebSocket entry (three public rooms: two Campaign, one Versus)
server/room.js         lobby, match lifecycle, hitscan; hands Campaign/Versus to the Outbreak
client/rain.js          rain: drops, splashes and runoff on the graphics card, and the map of the roofs that keeps it all out of dry places
server/pings.js        pings: what may be pointed out, who hears it, what the AI teammates do about it (shared/pings.js, client/pings.js)
server/outbreak.js     Outbreak rules: survivors (downs, revives, items, closets, safe rooms), infected AI + abilities, pins, projectiles, chapters, Versus halves
server/director.js     the AI Director (intensity, pacing, spawns, bosses, items, crescendo, finale)
server/fields.js       flow fields for the horde
server/survivorbots.js survivor bots: follow the team, shoot (pinners first), shove, free pins, revive, heal, pick up
shared/town.js         streets on a grid of 14 m cells: walls, links, balconies, alarms, shelters
shared/blackout.js     Blackout: three starts, two safe rooms
shared/harrow.js       Harrow Creek: grid-built town, versions, alarm kinds, two endings
shared/places.js       buildings and set places used by the chapters; shared/story.js the notes, flyers and wall paint
shared/campaign.js     what every campaign map is built from: lane helpers, set places, supplies, writing on walls
shared/underpass.js    Underpass
shared/harbor.js       Harbor, with ground at four heights (`Town.raise`)
shared/outbreak.js     survivor rules, infected classes, items, director tuning, difficulty
shared/gunsmith.js     gun parts and what they change; shared/maps.js map assembly, flow distance; shared/nav.js navigation (links tagged by the dynamic boxes that block them)
client/outbreak.js     client side: snapshots, controls for both sides, HUD, audio cues, lights (flashlights, fires)
client/models.js       Blender characters: loading, skeleton, skinning, the horde drawn in batches
client/gore.js         bursts, vomit, explosions, splats
client/audio.js        recorded sounds, wall muffling, echo by place, ambience, the layered score (client/sounds, mixed by art/sounds.py)
client/kits.js         where each gunsmith part sits on each gun
client/post.js         ambient shadows, bloom, anti-aliasing, upscaling
client/usables.js      draws oil drums, extinguishers and tables; police car lights and smoke
client/notes.js        notes, flyers and paint on the walls
client/heli.js         the helicopter's flight, searchlight and drawing
client/gorescape.js    where the bodies, blood streaks and handprints of each map go
client/citysky.js      the burning city over Blackout: skyline, fires, smoke, police lights and helicopter, all in one shader (`theme.city`)
client/infected.js     corpses, items, barricades/gates/doors, panels, claws; client/avatar.js draws the infected bodies
test/                  validate-campaign, sim-outbreak (four bots vs the Director on every chapter; OB_SEED=n replays a run),
                       versus (node test/versus.js <seed>), horde (hordes, variants, doors, climbing, sprint, parts), standing-on-props, ghost (free spawn), plus the engine tests
```

The original arena modes and maps (deathmatch, CTF, …) are still in the code (`ARENA_IDS`, hidden modes) and their tests still run, but they are no longer offered in the menus.

## Engine notes (from the arena version)

## 3D models (Blender)

The characters, vehicles, street props and world surfaces are built by scripts in `art/` that run Blender's Python module, and shipped in `client/models/` and `client/textures/` (about 51 MB on disk, streamed in while the menu is up; the game itself never needs Blender).

Close-up triangle counts, against roughly 5,000 for a Left 4 Dead 2 common infected and 13,800 for its average player model: common infected 10.5-12.2k, specials and bosses 13.9k and up, survivors 18.9-22.9k. `test/models.js` fails if a model drops below the Left 4 Dead 2 figure.

- `art/infected.py` + `art/specs.py`: body and face morphs -> claw hands -> cloth-simulated clothes -> a high-detail sculpt with wounds, veins, dirt and blood -> three levels of detail (switching at 11 m and 24 m), weighted to 17 bones, with 2048 px colour, normal and mask maps baked from the sculpt. `common_*` cloth, hair and skin are tinted per zombie in the game.
- `art/warp.py`: exaggerates bodies before the clothes go on (the Tether's neck, the Bloater's belly, the Spitter's throat sac, the Rammer's arm) and grows the Vanguard's shields. `hit` in `INF` keeps the hit shapes in step with them.
- `art/scenes.py`: police car (from `art/car.py`), ambulance, stretcher, lockers, benches, cases and cans, oil drum, extinguisher, shop table.
- `docs/art_bible.md` sets the look (light, colour, camera, post-processing, impacts) and `docs/asset_checklist.md` lists every asset with size, pivot and triangles, plus what is still wanted. `client/impacts.js` draws bullet holes, dust, sparks, splinters, gun smoke and spent cases by surface.
- `art/guns.py`: all 15 guns (about 24k triangles held, 5k and 1.3k further away), with the slide or bolt, forend and magazine as separate parts. `client/gunmodels.js` loads one file per gun when it is first needed; reloads carry the gun's real magazine, and aiming lines up the modelled sights.
- `art/hands.py`: the MakeHuman hand with its finger joints solved (least squares) so the fingers rest on whatever is held, under a sculpted half-finger glove. Poses: pistol grip, handguard, and the supporting hand on a pistol. Rebuilding needs `scipy`.
- `art/bigprops.py`: containers, bus, box truck, subway car, dumpster, generator, boat. `block(..., model)` in `shared/campaign.js` picks one; it is scaled onto the collision box and repeated or stacked when the box is longer or taller (`SET_PIECES` holds the natural sizes).
- `art/heli.py`: the rescue helicopter (about 36k triangles, our own design; main rotor and tail fan are separate parts).
- `art/fair.py`: the fairground, hospital and rooftop pieces (carousel, wheel, coaster track, beds, water tanks ...).
- `art/story.py`: suitcases, beds, cots, body bags, dining tables, shelves, the ammo pile and other things people left.
- `art/sculpt.py`: rounded shapes (strokes of balls melted together) and the carousel horses.
- `art/props.py`: barrels, lamps, bags, cones, tyres, pallets, cartons and other clutter.
- `art/materials.py`: 13 tiling surfaces with relief and wetness (`.c` colour, `.d` slope + gloss). High uses 2048 px, Medium 1024 px, Low keeps the light procedural ones.
- `art/gear.py`: the survivors' living skin, hats and hair, and what the special infected wear. `art/outfits.py`: the clothes of the six survivors (Lawyer, Teacher, Bouncer, Fireman, Lumberjack, Drifter): `kit()` models what they carry, `paint()` colours the cloth. `SURVIVORS` in `art/specs.py` matches `OPERATORS` in `client/settings.js` by name (`op_<name>`). Their hands are left off: `client/hands.js` draws them gripping whichever gun is held, and the arms reach for those wrists.
- `art/car.py`: sedan, hatchback and SUV, vertex-coloured, sized to the existing collision boxes.
- `client/models.js`: loads them, works out the skeleton from the server state (run, claw, stagger, pounce, pin, weep, wind-up, dead) and draws each infected in one call with the world's lighting. If a file is missing the old procedural bodies are used.

Rebuild: `pip install bpy numpy pillow` (Python 3.13), clone `makehumancommunity/mpfb2`, then `MPFB_DATA=<clone>/src/mpfb/data ART_TMP=/tmp python3 art/infected.py [name ...]` `python3 art/car.py`, `art/props.py`, `art/bigprops.py`, `art/guns.py [name ...]`, `art/hands.py`, `art/heli.py`, `art/story.py`, `art/fair.py` and `art/materials.py [name ...]`. `node test/models.js` checks the results.

Credits: the base body and morphs are MakeHuman / MPFB assets, released under CC0 (public domain).

## Post-processing

`client/post.js` (WebGL 2; without it the game draws straight to the screen as before). The world renders off-screen at the render resolution in 10-bit colour, then: **ambient shadowing** from the depth buffer, applied before particles and the first-person gun so they get no halos; **bloom** on anything brighter than a lit surface can get (lamps, fire, acid, muzzle flashes); **edges** from 4x MSAA (2x on Medium and Low) plus FXAA; and an edge-clamped Catmull-Rom **upscale** to the full screen with contrast-adaptive sharpening and dithering. Medium (75%), Low (50%) and dynamic resolution all go through the upscaler. Settings > Graphics has Ambient shadows, Bloom, Sharpening and Dynamic resolution. Test hook: `window.__showAO = 1` shows the occlusion buffer.

## Rendering

Everything visual is generated in code, so there are no image or model files to ship.

- `client/textures.js` builds tileable procedural textures (brick, concrete, corrugated metal, marble, stone, wood, grass, foliage, fabric and more) with a baked bump emboss.
- `client/mapmesh.js` turns each map's boxes into UV-mapped meshes with per-vertex ambient occlusion, rounded edges on soft materials (hedges, sandbags, rocks) and the visual-only scenery listed in each map's `decor`: trees, cars, a helicopter, barrels, pipes, lamps, columns.
- `client/geom.js` holds the smooth primitives (sphere, capsule, cylinder, cone, rounded box) used for characters, weapons, pickups and effects.
- `client/gl.js` renders with a baked sun shadow map, hemisphere lighting, specular on metal, fog and a cloudy sky. Characters get soft contact shadows. Low quality turns shadow filtering down.

Collision, hitboxes and bot navigation still use the simple box layout, so the visuals can change without touching gameplay.

The art style is a stylised, Team Fortress-like look: painterly softened textures, chamfered architecture, a soft-ramp sun with cool shadows and richer colour, rim light, and cartoon outlines on characters, pickups and projectiles. Characters have big heads with faces, chunky limbs, big boots and gloves, and one of six outfits per operator (balaclava assaulter, NVG helmet, boonie, cap and shades, watch cap, suited field agent). In team modes the shirt takes the team colour.

Set dressing lives in `client/clutter.js`: per-map debris, tyres, cones, pallets, papers, plants and puddles on the floor, plus posters, vents, lamps, banners and extinguishers on walls. It is deterministic, visual only, and never placed on pickups, spawns or inside solid objects. It also adds floor markings (manholes, drains, cracks, hazard stripes, parking lines, patches) and architectural trim (baseboards, cornices, pilasters). Weapon models (first person and third person) are defined once in `client/guns.js`, each shaped after its real-world counterpart (AK, M4, AUG, MP5, P90, Mossberg 500, SPAS-12, Desert Eagle, Python, RPG-7, bolt-action sniper...). Soldiers are drawn by `client/avatar.js`: lofted bodies with IK limbs, camo uniforms, plate carriers, helmets/headgear, gloves and boots, with team colour on the armband, chest strip and helmet band.



### Audio
`client/audio.js` synthesises everything (no asset files): layered gunshots (supersonic crack, blast body, sub thump, reverberant tail) through a soft-clip punch stage, metallic reload and bolt foley, convolution reverb, weighty footsteps/impacts/explosions, and a cinematic score (string pads, brass swells, timpani/taiko, low ostinato in matches). Sound volumes are in Settings.

### Movement, maps and recorded sounds
- Walking speed is 8 m/s; hold **Shift** (or click the left stick) to sprint at 10.4 m/s (+30%, forward only, not while crouched or aiming). Rebind in Settings.
- Every map is enclosed by a ceiling with light strips; almost all waist-high cover is now full-height partitions (a few low pieces remain). This is applied in `enclose()` in `shared/maps.js`.
- Guns are built from 100-260 parts each (rails, serrations, vents, sights, controls...) baked into merged meshes with a distant low-detail version.
- To use recorded sound effects, see `client/sounds/README.md` (only audio you have rights to use).

## Lighting, detail and HUD (latest round)
- **Dynamic lighting** (`client/lights.js`, shader in `client/gl.js`): every map gets ceiling lamps hung from the roof strips, floor uplights along the walls
  (some flicker) and eight sweeping flood lights. The renderer lights surfaces with the 8 most relevant lights per frame, plus transient
  muzzle-flash and explosion lights. Fixtures and soft light beams are drawn in the world.
- **Gun detail**: every gun now has at least 5000 parts (`PARTS_PER_GUN` in `client/guns.js`): the hand-built silhouette and detail kits plus
  deterministic surface micro-detail (screw heads, bolts, grooves, weld beads). Guns are baked once into a few meshes, with three levels of detail
  (silhouette / detail kit / full) chosen by distance.
- **Item icons** (`client/items.js`): weapon pickups show the real gun model; medkit, armour, ammo crate, laser mine, knives and proximity mine are
  detailed 5000-part models too.
- **Crosshair**: a cross that opens up when you move, jump, sprint or fire, closes when you crouch or aim. Ring and chevron styles remain in Settings.
- **Hands** in the first-person view are 20% larger and lighter, with knuckle and glove-plate detail.

## Killstreaks
Kills in a row without dying earn a pick-one reward at **3, 5 and 7**. A menu appears above your HUD; press **1 / 2 / 3** to choose (12 s, then the first option that fits is picked for you). Rewards queue if you earn another before choosing. Kills made by your own units do not count toward the next streak.

| Streak | Choices |
|---|---|
| 3 | **UAV** (enemies on your minimap, 30 s, shared with your team) · **Metal helmet** (absorbs one headshot) · **Wall boots** (hold forward into a wall to run up it; lasts until you die) |
| 5 | **Attack dog** (75 hp, hunts the nearest enemy) · **Sentry gun** (immobile, 100 rounds, auto-targets enemies in line of sight, 150 hp) · **Barrier** (spans the hallway ahead wall to wall, 300 hp, blocks movement and bullets) |
| 7 | **Radar** (60 s, every player and the way they face) · **Rat swarm** (10 rats, 1000 shared life, 80 dps) · **Clone** (50 hp, stays within ~0.8 m of you, copies your weapon and shoots enemies) |

Units are server-side (`server/streaks.js`, tuned in `shared/weapons.js` → `STREAK_UNITS`), show health bars, can be shot, blasted or knifed, and are listed in the kill feed. `node test/streaks.js` covers all nine rewards.

## Character and killstreak detail

Soldiers, clones, dogs, sentries, rats and barriers carry far more than 3000 triangles each (roughly 15-20k per soldier/dog/sentry/barrier, ~37k for the 10-rat swarm), so this round added *visible* detail instead of raw count:
laced and treaded boots, cargo pockets, plate-carrier pouches and webbing, fingers, watch, headset and NVG mount on soldiers; fur, jaw and teeth, harness and claws on dogs;
gimbal, sensor head, radar dish, ammo belt and tripod joints on sentries; legs, whiskers and teeth on rats; bolts, chevrons, beacons and conduit on barriers.
Tiny parts use low-poly spheres and scaled cubes to keep the cost down.

## Reloads, iron sights, deaths and natural scenery

- **Reload animations** (`client/reload.js`): every gun has a scripted 1-2 s reload (reload times were trimmed to 1.0-2.0 s). Magazine guns drop the old mag, bring a fresh one from a pouch and charge
  (each gun has its own well position, cant, charging style: AK rock-in, MP5 slap, M4 tactical, bullpup side charge, top-fed P90); the revolver dumps spent cases and uses a speed loader;
  shotguns feed shells one by one then pump (Ranger pumps twice); the Longshot cycles its bolt around a mag swap; the launcher takes a rocket down the tube. Sound cues fire at each action.
- **Iron sights**: every gun gets a rear notch and front post standing clear of the receiver/optic/handguard; aiming lines the sight picture up with the eye per gun (`gun.ads`).
- **Death animations** (`drawDead` in `client/avatar.js`): crumple forward, knocked backwards (headshots, shotguns), drop to the knees (blades), or thrown tumbling by blasts; the weapon is dropped, a blood pool spreads, other players' deaths have a grunt and a thud.
- **Scenery**: boulders, hedges, canopies and dunes are lumpy noise-carved solids that stay inside their collision boxes; trees have root flare, surface roots, limbs and multi-lobed canopies; stone columns have plinths, rings and capitals;
  all walls get mottling, floor dirt splash and moss on outdoor stone.
- **Sounds**: freesound.org cannot be pulled automatically (no automated downloads, login required). Drop clips into `client/sounds/` and run `node tools/make-sound-manifest.mjs` - see `client/sounds/README.md`.

## Sculpted scenery and micro-detail

Trees, rocks, hedges, bushes, logs and grass are built from smooth sculpted lattices (`client/organic.js`): ridged multifractal rock with cleave planes, lumpy foliage clumps, tapered bark trunks with flare and lichen, curved grass blades. Surfaces get vertex-baked weathering (mottle, dirt splash, moss). In the shader (`client/gl.js`) a world-space gradient-noise micro-relief bends normals and mottles albedo near the camera (`MICRO` table), and organic textures bake at 512 px, unblurred, on High quality. Wildwood is roughly 520k triangles and takes a few seconds to build; lower `DETAIL.v` in `client/organic.js` if a device struggles.

## Look, light and music pass

- **Lighting:** sun intensity, shadow contrast and dynamic lights are each about 30% stronger on every map (`client/gl.js`), with a filmic (ACES-style) tone-map, Schlick-fresnel sky reflections and sun-glint on glossy materials (`SPEC` table), warm forward-scattering haze toward the sun, and a soft vignette in matches.
- **Architecture cleanup:** wall trim (baseboards, cornices, pilasters) was rotated 90 degrees on east/west-facing walls and stuck out as beams; fixed. `enclose()` in `shared/maps.js` now only lifts real partition walls to ceiling height, so crates, sandbags, hedges and barriers stay waist-high instead of becoming 3 m pillars. Floor cables, a floating glow block on the helicopter and the solid-cyan rails and canopy were removed or re-skinned as metal.
- **Music:** the score is now a cyberpunk synthwave / dark-electro track: 170 bpm in matches (130 bpm in menus), four-on-the-floor kick, claps, rolling 16th bass, arps, detuned lead hooks and snare-roll risers into every 8th bar.

## Fluorescent lighting and security cameras

- **Ceiling lights:** the cone lamps and sweeping flood lights (and their beams) are gone. Each ceiling strip position now holds a two-tube fluorescent fixture that lights the room with a cool white point light; a few flicker (`client/lights.js`, `enclose()` in `shared/maps.js`).
- **Security cameras:** every match places 2 or 3 cameras at random wall mounts (`shared/cameras.js`, seeded by the server and sent to clients). Each swivels 80 degrees in total (±40°) with a 9 s period, with a red translucent vision cone you can see in the world and as a wedge on the minimap. Anyone inside a cone with a clear line of sight is exposed to everyone on the map for 5 seconds (refreshed while they stay in view): a red EXPOSED marker, a minimap blip, an alarm beep and a toast. Detection is server-authoritative (`tickCameras` in `server/room.js`); spawn-protected players are ignored and dying clears exposure. Tune `CAM` in `shared/cameras.js` (range, cone angle, sweep speed, exposure time). Tests: `test/cameras.js`.

## Lofted gun models

Gun bodies are no longer stacks of rounded boxes. A new primitive, `L(...)` / `genPath` (`client/geom.js`), sweeps a superellipse cross-section along a path with smooth normals and metre-scaled texture coordinates, and `zl` / `vl` / `bl` helpers in `client/guns.js` build tapered receivers, round handguards, contoured pistol grips, curved magazines (AK, MP5, STANAG), shaped wooden stocks and barrel sleeves from real-world proportions (Glock, Colt Python, Desert Eagle, Uzi, MP5, P90, AK-47, M4A1, AUG, Benelli M4, Mossberg 500, SPAS-12, Arctic Warfare, RPG-7, 1911). Rails, serrations, sights, controls and the micro-detail still sit on top. Steel, polymer and walnut textures were re-authored (fine matte stipple, straight grain), and metal reflections are toned down. Handgun slides now extend back over the grip like the real pistols, and the default iron sights have proper bases.

## Hands, floodlights and a darker look

- **Hands:** `client/hands.js` replaces the box-and-sphere hands (first person and soldiers) with sculpted half-finger tactical gloves: a curved dorsal plate, knuckle bumps, three-segment tapering fingers with bare skin from the middle joint, a thumb and fingernails. Two baked poses: a wrapped pistol grip (the off hand of a pistol grips from the other side) and a cupped hand under the handguard of long guns, positioned from the lowest point of the gun body (`foreBottom`). The reload animation offsets still apply. Forearms start at the wrist and use a slimmer sleeve with a glove cuff.
- **Held-gun finish:** the gun in your hands uses smooth satin textures (`gunmetalS`, `polymerS`, `gunwoodS`) with a finish computed in the main shader (`uFinish`: dark steel with worn edges, fine scratches and reflections, grained polymer, oiled wood) and skips the scattered speckle parts. The soldiers' guns keep the detailed finish.
- **Tracers:** your own tracer starts where the muzzle is drawn on screen (its viewmodel position is unprojected onto the world camera), and other players' tracers start at their gun's muzzle (`pl.mz`, set when the soldier is drawn) instead of at their eyes.
- **Floodlights:** four wall-mounted floodlights per map in a pinwheel (one per wall, `client/lights.js`), each a real spot light with a visible plate, yoke, finned housing and glowing lens. They slide along the wall if a mount is blocked.
- **Darker maps:** ambient plus sun is scaled to 80% on every map, cast shadows are deeper (`mix(0.2, 1, shadow)`), dynamic lights are about 12% stronger, and fog is 12% darker. The gun in your hands is lit slightly brighter so it still reads.
- **Music:** menu music is 130 bpm (matches stay at 170).
- Test hooks: `window.__vmOff` (nudge the viewmodel), `window.__showHands` / `__showRot` (hands on the showcase gun), `window.__tracerLife`, `__nb.testFire()`.

## Bots, characters, teams and open-air maps

- **Bot personalities:** each bot gets 1 of 10 personalities (Rusher, Sniper, Camper, Flanker, Guardian, Scavenger, Survivor, Berserker, Tactician, Hunter) in `PERSONALITIES` in `server/bots.js`. They change goals, preferred weapons and range, strafing, burst length, retreat health, memory, aim and turn speed. All bots react 0.5 s slower than before (`REACTION_PENALTY`). The scoreboard shows `BOT · <personality>`.
- **Characters:** six ordinary people: Lawyer, Teacher, Bouncer, Fireman, Lumberjack and Drifter. See `OPERATORS` in `client/settings.js` and `agentKit` in `client/avatar.js`.
- **Team names:** the host can set custom names for both teams in the lobby (team modes). They are sanitised on the server (`cleanTeamName`) and shown everywhere team names appear.
- **Open-air maps:** Courtyard, Crosswire, Wildwood and Wreckage have no roof, ceiling lights or ceiling tubes (`OPEN_AIR` in `shared/maps.js`); the other three stay indoor halls.
- **Iron sights:** only the rear sight is drawn now; every front sight at the muzzle end is removed (default front post, AK tower, M4 post, shotgun bead).
- **Smoother characters:** the body lofts (torso, vest, head, helmet, limb, hair) are Catmull-Rom subdivided with doubled segment counts, every box on a soldier gets roughly 2.4x rounder corners (`drawSoldier` wrapper in `client/avatar.js`), and the cartoon outline is about a third as thick (0.0045).
- **No waist-high cover:** `raiseCover` in `shared/maps.js` raises every low solid prop (crates, walls, sandbags, rocks, planters) to `COVER_H` = 2.0 m and removes oil drums. Vehicles (which have a roof box) and model-based props are left alone; fuel pumps are raised.
- **Less primitive shapes:** `client/mapmesh.js` adds a hand-built detail pass on top of the collision boxes: braced timber crates (corner posts, rails, diagonal braces, steel brackets), corrugated metal with ribs, frame rails and corner castings, masonry skirting, cornice and panel joints, plank gaps and fence posts on wood, brick-bonded sandbag stacks (`sandbags`), and more detailed cars, tractors and barrels. Soldiers get lofted boots, a rounded assault pack, ballistic plates, magazine pouches and a trapezius slope in place of boxes.

## Performance pass

- **Load time:** texture baking is about 2.4x faster (separable blurs, no per-pixel allocations; only grass, rock and stone stay 512 px on High) and map baking is about 2x faster (ambient occlusion only tests boxes in ray range and is memoised, integer noise hash instead of `sin`). The baked map is built into typed arrays instead of plain number arrays (far less memory and GC), organic lattice detail defaults to 0.8 (`nb.detail` in localStorage overrides), and re-entering the same arena reuses the baked mesh and shadow map. The server compresses static files once (brotli/gzip) and answers repeat loads with ETag 304s; `index.html` preloads the whole module graph in parallel.
- **Frame rate:** soldiers behind the camera are skipped, soldiers beyond 11 m drop their small gear and face detail (`lod`), per-draw GL uniforms are cached (about 40% fewer draw calls and 63% fewer uniform calls in a 7-player test), and the fragment shader's micro-relief noise fades sooner and drops its finest octave beyond 12 m.
- **Dynamic resolution:** if the frame rate stays under 42 fps the 3D view renders at a lower resolution (down to 55%) and returns toward full size once it holds above 57 fps. Turn it off with `gfx.dynRes: false` in the saved settings.
