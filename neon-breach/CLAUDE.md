# Neon Breach

Browser co-op zombie shooter: Node server (`server/`, authoritative), rules and maps (`shared/`), dependency-free WebGL client (`client/`), Blender build scripts (`art/`). No build step.

## Rules
- Read `docs/art_bible.md` before adding or changing anything visible, and `docs/asset_checklist.md` before making a model. Update both when they change.
- The server decides movement limits, hits and damage. Effects in the client are cosmetic and must not alter aim or hits.
- Shaders are GLSL 1.00 and must still run on WebGL 1; post effects are WebGL 2 only and optional. A missing model or texture falls back to the generated one.
- Units are metres, y up. Hits are instant traces: ranges are short and lag compensation depends on it.
- Respect settings: Low quality, impact particles off, reduced camera shake.
- `npm test` must exit 0 before a push. Work goes on `outbreak`; `main` deploys to Railway, so merge only when the owner says so.
- Look at the result: run the server, take screenshots, and compare them with the art bible.
- Gun parts: numbers in `shared/gunsmith.js`, meshes in `art/attach.py`, positions in `client/kits.js`. A set-up is a six-digit code; the server cleans whatever a client sends.
- Up to 200 infected are alive at once: anything done per infected per tick must be cheap (`around()` grid, flow fields), and drawing goes through the batches in `client/models.js`.
- Chapters are ten lanes (`LANES` in `shared/campaign.js`); lanes 2-7 come from `PLACES`. Path nodes sit on a 2 m grid: keep walls between grid lines and doors on them, and run `test/validate-campaign.js`.
- The map is drawn in blocks (`chunk`/`viewTest` in `client/gl.js`): blocks two lanes away are skipped, so nothing may be visible over a lane wall.
- Sounds: `art/sounds.py` mixes CC0 recordings into `client/sounds`; nothing with another licence goes in. Every name needs a synthesised stand-in in `client/audio.js`.
