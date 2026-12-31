# Asset checklist

Metres everywhere, y up, characters and vehicles face +z, gun muzzles point to -z. Everything marked Done is built by a script in `art/` and shipped in `client/models/` or `client/textures/`. Sizes and triangle counts are read from the shipped files (closest level of detail).

## Characters

| # | Asset | Size W x H x L (m) | Pivot | Triangles | Status |
|---|---|---|---|---|---|
| 1 | bloater | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 21.5k | Done |
| 2 | brute | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 16.0k | Done |
| 3 | common_a | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 11.5k | Done |
| 4 | common_b | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 12.2k | Done |
| 5 | common_c | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 11.5k | Done |
| 6 | common_d | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 10.5k | Done |
| 7 | crawler | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 18.8k | Done |
| 8 | lurker | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 15.6k | Done |
| 9 | op_lawyer | about 1.7 high; `art/specs.py` scales each | ground, between the feet | 21.5k | Done |
| 10 | op_teacher | about 1.7 high; `art/specs.py` scales each | ground, between the feet | 21.7k | Done |
| 11 | op_bouncer | about 1.9 high; `art/specs.py` scales each | ground, between the feet | 19.9k | Done |
| 12 | op_fireman | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 24.9k | Done |
| 13 | op_lumberjack | about 1.9 high; `art/specs.py` scales each | ground, between the feet | 22.5k | Done |
| 14 | op_drifter | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 27.0k | Done |
| 15 | rammer | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 18.4k | Done |
| 16 | spitter | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 19.0k | Done |
| 17 | tether | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 16.7k | Done |
| 18 | weeper | about 1.8 high; `art/specs.py` scales each | ground, between the feet | 15.2k | Done |
| 18b | vanguard | about 2.0 high, shields 0.94 wide each | ground, between the feet | 19.8k | Done |
| 18a | clown | about 1.8 high; horde variant | ground, between the feet | 14.6k | Done |
| 18b | cop | about 1.8 high; horde variant | ground, between the feet | 14.0k | Done |
| 18c | coach | about 1.8 high; horde variant | ground, between the feet | 14.1k | Done |

## Guns (origin = trigger hand)

| # | Asset | Size W x H x L (m) | Pivot | Triangles | Status |
|---|---|---|---|---|---|
| 19 | pistol | 0.03 x 0.18 x 0.27 | trigger hand | 23.1k | Done |
| 20 | revolver | 0.05 x 0.20 x 0.38 | trigger hand | 24.0k | Done |
| 21 | deagle | 0.04 x 0.20 x 0.38 | trigger hand | 23.8k | Done |
| 22 | smg | 0.05 x 0.24 x 0.59 | trigger hand | 24.0k | Done |
| 23 | mp5 | 0.06 x 0.30 x 0.80 | trigger hand | 24.0k | Done |
| 24 | p90 | 0.05 x 0.24 x 0.52 | trigger hand | 24.0k | Done |
| 25 | rifle | 0.06 x 0.34 x 1.08 | trigger hand | 24.0k | Done |
| 26 | m4 | 0.07 x 0.31 x 0.99 | trigger hand | 24.0k | Done |
| 27 | aug | 0.05 x 0.30 x 0.74 | trigger hand | 24.0k | Done |
| 28 | shotgun | 0.07 x 0.19 x 1.02 | trigger hand | 24.0k | Done |
| 29 | mossberg | 0.05 x 0.15 x 1.14 | trigger hand | 24.0k | Done |
| 30 | spas | 0.08 x 0.20 x 1.02 | trigger hand | 24.0k | Done |
| 31 | sniper | 0.10 x 0.24 x 1.38 | trigger hand | 24.0k | Done |
| 32 | launcher | 0.13 x 0.21 x 1.32 | trigger hand | 24.0k | Done |
| 33 | golden | 0.03 x 0.18 x 0.27 | trigger hand | 23.1k | Done |
| 34 | First-person hands (grip, cup, support) | life size | centre of the held grip | 14k each | Done |
| 34a | Gunsmith parts (50 meshes, `art/attach.py`) | fitted per gun in `client/kits.js` | mounting point | 1.1k to 4.2k | Done |

## Set pieces

| # | Asset | Size W x H x L (m) | Pivot | Triangles | Status |
|---|---|---|---|---|---|
| 35 | container | 2.50 x 2.60 x 5.40 | ground, centre | 4.6k | Done |
| 36 | dumpster | 2.10 x 1.40 x 3.00 | ground, centre | 2.2k | Done |
| 37 | bus | 2.94 x 3.06 x 9.00 | ground, centre | 16.7k | Done |
| 38 | truck | 2.70 x 2.98 x 5.40 | ground, centre | 11.1k | Done |
| 39 | train | 3.44 x 3.32 x 15.00 | ground, centre | 25.9k | Done |
| 40 | generator | 2.50 x 1.95 x 2.90 | ground, centre | 4.0k | Done |
| 41 | boat | 1.66 x 1.00 x 6.10 | ground, centre | 2.7k | Done |

## Props

| # | Asset | Size W x H x L (m) | Pivot | Triangles | Status |
|---|---|---|---|---|---|
| 42 | barrel | 0.66 x 0.96 x 0.66 | ground, centre | 5.1k | Done |
| 43 | lamp | 1.28 x 5.06 x 0.34 | ground, centre | 1.4k | Done |
| 44 | trashbag | 0.58 x 0.48 x 0.52 | ground, centre | 2.0k | Done |
| 45 | cone | 0.36 x 0.69 x 0.36 | ground, centre | 1.3k | Done |
| 46 | tire | 0.66 x 0.19 x 0.66 | ground, centre | 1.6k | Done |
| 47 | pallet | 1.11 x 0.14 x 1.02 | ground, centre | 1.0k | Done |
| 48 | carton | 0.63 x 0.48 x 0.52 | ground, centre | 0.4k | Done |
| 49 | bucket | 0.31 x 0.29 x 0.33 | ground, centre | 1.0k | Done |
| 50 | rubble | 1.16 x 0.21 x 1.19 | ground, centre | 4.0k | Done |
| 51 | toolbox | 0.47 x 0.27 x 0.22 | ground, centre | 0.5k | Done |

## Surfaces (tiling)

| # | Surface | Resolution | Maps | Status |
|---|---|---|---|---|
| 52 | brick | 2048 | colour, slope + gloss | Done |
| 53 | asphalt | 2048 | colour, slope + gloss | Done |
| 54 | concrete | 2048 | colour, slope + gloss | Done |
| 55 | floor | 2048 | colour, slope + gloss | Done |
| 56 | stone | 1024 | colour, slope + gloss | Done |
| 57 | wood | 1024 | colour, slope + gloss | Done |
| 58 | crate | 1024 | colour, slope + gloss | Done |
| 59 | metal | 1024 | colour, slope + gloss | Done |
| 60 | rust | 1024 | colour, slope + gloss | Done |
| 61 | olive | 1024 | colour, slope + gloss | Done |
| 62 | blue | 1024 | colour, slope + gloss | Done |
| 63 | red | 1024 | colour, slope + gloss | Done |
| 64 | wall | 1024 | colour, slope + gloss | Done |

## Still wanted, in this order

| # | Asset | Size (m) | Pivot | Budget | Why |
|---|---|---|---|---|---|
| 65 | Storefront kit: shutter, door, awning, sign frame | 3 wide modules, 3.2 high | ground, left edge | 3k a module | Blackout walls are long runs of plain brick |
| 66 | Window kit: broken, boarded, lit | 1.2 x 1.5 | centre of the sill | 1.5k | Same walls; lit windows also add practical light |
| 67 | Paper and rubbish, crumpled | 0.05 - 0.3 | ground | 200 | Litter is flat rectangles today |
| 68 | Overhead cables and pipes | spans of 6 - 12 | one end | 500 | Breaks up the empty night sky |
| 69 | Medkit, pills, ammo pile | 0.3 - 0.6 | ground, centre | 2k | Pickups still use the old generated shapes |
| 70 | Pipe bomb, molotov, bile jar | 0.25 | centre of grip | 2k | Held in the hand, next to detailed guns |
| 71 | Harbour crane, distant | 20 high | ground, centre | 4k | Harbor has no landmark on its horizon |

## Supply scenes and usable props (`art/scenes.py`)

| Asset | Size W x H x L (m) | Pivot | Triangles | Status |
|---|---|---|---|---|
| police | 2.1 x 1.8 x 4.1 | ground, centre | 32.3k | Done |
| ambulance | 2.6 x 2.9 x 6.1 | ground, centre | 10.8k | Done |
| stretcher | 0.7 x 1.1 x 1.9 | ground, centre | 3.3k | Done |
| medbag | 0.9 x 0.4 x 0.4 | ground, centre | 0.7k | Done |
| medcab | 0.9 x 0.9 x 0.5 | back, on the wall | 0.7k | Done |
| biocase | 0.8 x 0.6 x 0.5 | ground, centre | 1.4k | Done |
| jerry | 1.0 x 0.5 x 0.6 | ground, centre | 2.0k | Done |
| ammobox | 1.1 x 0.7 x 0.6 | ground, centre | 1.3k | Done |
| locker | 2.3 x 2.0 x 1.1 | ground, centre | 1.5k | Done |
| bench | 1.9 x 1.8 x 0.7 | ground, centre | 1.7k | Done |
| tools | 1.3 x 0.4 x 0.5 | ground, centre | 1.1k | Done |
| oil | 0.7 x 1.0 x 0.7 | ground, centre | 6.2k | Done |
| ext | 0.2 x 0.7 x 0.2 | back, on the wall | 1.1k | Done |
| table | 3.2 x 0.9 x 0.9 | ground, centre | 0.7k | Done |
| goods | 3.0 x 0.2 x 0.7 | ground, centre | 1.1k | Done |
| sandbag_a to sandbag_c | 1 x 1 x 1, scaled to each bag | centre | 0.3k | Done |
| molotov, pipe, bile (guns/throw) | 0.07 x 0.29, 0.06 x 0.23, 0.09 x 0.15 | where the hand closes | 34k, 16k, 23k; 1.6k at a distance | Done |
| horse_a to horse_e | 0.4 x 3.0 x 1.6 | under the platform, at the pole | 11.8k | Done |
