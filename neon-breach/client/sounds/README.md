# Sounds

Mixed by `art/sounds.py` (the screams in the horde by `art/screech.py`, then its roar by `art/roar.py`, from the takes in this folder) from CC0 (public domain) recordings. No credit is required, but thank you to:

- Kenney (kenney.nl): impacts, footsteps, cloth, metal, explosions
- the authors of the OpenGameArt and Freesound (FSD50K) CC0 clips collected in the npm package `game-sound-effects`: gunshots, voices, weather, fire
- Versilian Studios, Versilian Community Sample Library (github.com/sgossner/VCSL): every instrument in the score

`manifest.json` maps a sound name to a file, to a list of files (takes, picked at random) or to `{ "f": file, "loop": [start, end] }` for a seamless loop. A name without an entry falls back to the synthesised version in `client/audio.js`, so you can swap any of these for your own recording.
