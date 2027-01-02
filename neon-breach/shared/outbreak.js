// Outbreak: co-op survival against an AI Director (Campaign) and survivors vs. player-controlled infected (Versus).
// Everything that both the server and the client need to agree on lives here: survivor rules, infected classes, items, director tuning.

/** Survivor rules. Speeds are metres per second (the arena game ran at 8 m/s; survivors are slower so the horde can catch them). */
export const SURV = {
  hp: 100, run: 6.2, walkCrouch: 2.6, limp: 4.3, limpBelow: 40,
  downHp: 300, downBleed: 3,            // incapacitated: a second health pool that bleeds out
  downs: { easy: 3, normal: 2, hard: 1, expert: 0 },   // how often you can go down in a chapter; the next time you die ("black and white" once they are used up). A medkit gives them back
  closetWait: 18,                       // dead: this long until you wait for rescue in a closet further on
  reviveTime: 4, reviveHp: 30,          // revived with 30 temporary health
  healTime: 4.5, healFrac: 0.8,         // medkit heals 80% of missing health, removes black and white
  pillsTemp: 50, tempDecay: 1 / 3,      // temporary health from pills/revives bleeds away at 1 hp every 3 s
  shoveCd: 0.7, shoveRange: 2.2, shoveStun: 1.1,
  useRange: 2.1,
  sprint: 1.35, stamina: 5, staminaBack: 8, staminaWait: 1, staminaMin: 1,   // sprint: +35% speed for up to 5 s; empty to full in 8 s after a 1 s breather; once empty, 1 s worth is needed to start again
  maxAttackers: { easy: 2, normal: 2, hard: 3, expert: 4 },   // how many of the horde can claw one survivor at once (the rest press in behind them)
  ffScale: 0,                           // friendly fire (0 = off)
};

/** Infected classes. hp / speed / damage, and how the director treats them.
 *  kind: 'common' (horde), 'special' (playable in Versus), 'boss'. */
export const INF = {
  common:  { name: 'Infected', hp: 40,   speed: 6.9, walk: 1.2, dmg: 2,  hitEvery: 0.9, r: 0.32, h: 1.75, reach: 1.15,
             desc: 'One of the horde: run in and claw until your special is ready.' },
  // the horde's own specialists: they follow every rule of a common, and lift the plain ones around them
  clown:   { name: 'Clown',     base: 'common', hp: 40, speed: 6.9, walk: 1.2, dmg: 2, hitEvery: 0.9, r: 0.32, h: 1.75, reach: 1.15, aura: 16, color: '#ff6fa8',
             desc: 'Squeaking shoes: the infected around him follow wherever he goes and attack whoever he attacks.' },
  cop:     { name: 'Policeman', base: 'common', hp: 52, speed: 6.9, walk: 1.2, dmg: 2, hitEvery: 0.9, r: 0.32, h: 1.8, reach: 1.15, aura: 9, dmgBoost: 1.1, color: '#6fa8ff',
             desc: '30% more health. Infected near him hit 10% harder.' },
  coach:   { name: 'Coach',     base: 'common', hp: 40, speed: 6.9 * 1.15, walk: 1.4, dmg: 2, hitEvery: 0.9, r: 0.34, h: 1.8, reach: 1.15, aura: 9, speedBoost: 1.15, color: '#ffd25a',
             desc: '15% faster, and so are the infected near him.' },
  lurker:  { name: 'Lurker',   hp: 250,  speed: 7.6, dmg: 10, hitEvery: 1, r: 0.36, h: 1.2, reach: 1.3, kind: 'special',
             ability: 'pounce', cd: 1, pinDps: 10, leap: 17.8, range: 19, color: '#7fb7ff',
             desc: 'Crouch-stalks the team, then leaps on one survivor and pins them. Shove or shoot it off.' },
  tether:  { name: 'Tether',   hp: 250,  speed: 6.4, dmg: 2, hitEvery: 1, r: 0.36, h: 1.9, hit: { r: 0.36, h: 2.36 }, reach: 1.3, kind: 'special',
             ability: 'tongue', cd: 20, miss: 15, smoke: 10, smokeR: 4.6, pinDps: 10, drag: 3, range: 19, pull: 4.4, color: '#a9f07a',
             desc: 'Hooks a survivor from range with a long tongue and drags them away. Shoot the tongue-thrower to cut it. Dies in a cloud of smoke nobody can see through.' },
  bloater: { name: 'Bloater',  hp: 50,   speed: 4.6, dmg: 2, hitEvery: 1, r: 0.5, h: 1.8, hit: { r: 0.62, h: 1.88 }, reach: 1.3, kind: 'special',
             ability: 'bile', cd: 30, range: 7.6, splash: 5.1, blind: 20, gobs: 11, gobR: 0.9, color: '#d6c35a',
             desc: 'Slow and fragile. Spews bile that blinds survivors and calls the horde on them. Bursts when shot, and what bursts out of it flies: stay well back.' },
  spitter: { name: 'Spitter',  hp: 100,  speed: 6.4, dmg: 2, hitEvery: 1, r: 0.34, h: 1.85, hit: { r: 0.36, h: 2.04 }, reach: 1.3, kind: 'special',
             ability: 'spit', cd: 20, range: 23, pool: 5, poolR: 2.6, deathPool: 5, deathR: 2.2, color: '#8cff4a',
             desc: 'Lobs a glob of acid that leaves a burning pool. Breaks up a team holding a corner. Dying, she leaves a smaller one where she falls.' },
  rammer:  { name: 'Rammer',   hp: 600,  speed: 6.0, dmg: 10, hitEvery: 1, r: 0.42, h: 1.95, reach: 1.3, kind: 'special',
             ability: 'charge', cd: 12, pound: 15, every: 2, range: 20, charge: 12.7, brace: 0.5, run: 2.5, slam: 10, noShove: true, color: '#ffb074',
             desc: 'Braces, then charges in a straight line. Carries the first survivor it hits into a wall and pounds them. Too heavy to shove: shoot it.' },
  crawler: { name: 'Crawler',  hp: 200,  speed: 3.6, dmg: 5, hitEvery: 0.8, r: 0.4, h: 0.55, reach: 1.3, kind: 'special',
             ability: 'grab', cd: 7, pinDps: 6, range: 2.3, grab: 1.9, color: '#c9b48a',
             desc: 'Lies among the dead without moving. Grabs a survivor who walks past and holds them on the spot. Check the bodies.' },
  vanguard: { name: 'Vanguard', hp: 700, speed: 3.7, dmg: 9, hitEvery: 1.2, r: 0.55, h: 2.1, reach: 1.7, kind: 'special',
             ability: 'bash', cd: 6, range: 3, bash: 14, slam: 10, noShove: true, color: '#d8c08a',
             shield: { out: 0.78, w: 1.12, y: 1.12, h: 0.95, take: 0.1, turn: 1.7 },   // the oval his forearms make: how far in front of him, half its width, its middle, half its height; what a bullet into it still does; how fast he turns to face you (radians a second)
             pack: [20, 30], packR: 26,                                              // how many of the horde fall in behind him, and from how far
             desc: 'Holds two shields of bone in front of him and walks. Bullets stop in them, and 20 to 30 of the horde come on behind. Get too close and he throws you ten metres. Get round him, go for the head over the top, or burn them all.' },
  brute:   { name: 'Brute',    hp: 4000, speed: 6.6, dmg: 24, hitEvery: 1.5, r: 0.75, h: 3.0, hit: { r: 0.9, h: 3.0 }, reach: 2.2, kind: 'boss', low: 2.15,   // low: how tall it is down on its knuckles, which is how it runs
             ability: 'rock', cd: 5, range: 32, rockDmg: 24, color: '#ff7a5a', playable: true,
             desc: 'A wall of muscle that gallops on its knuckles; the ground shakes before you see it. Punches survivors across the room and hurls slabs of concrete.' },
  spider:  { name: 'Spider',   hp: 3200, speed: 8.4, dmg: 11, hitEvery: 0.75, r: 0.6, h: 1.3, hit: { r: 1.1, h: 1.4 }, reach: 2.1, kind: 'boss',
             ability: 'web', cd: 5.5, range: 24, pinDps: 9, web: 27, hold: 9, tear: 420, color: '#b7c59a',   // web: how fast the webbing flies; hold: seconds before it dries and tears by itself; tear: damage to her that makes her let go
             desc: 'Eight limbs, all of them fast. Spits webbing that glues a survivor to the spot, then comes to feed. Shove the victim free or hurt her until she lets go.' },
  weeper:  { name: 'Weeper',   hp: 1000, speed: 9.5, dmg: 100, hitEvery: 0.5, r: 0.38, h: 1.5, reach: 1.4, kind: 'boss',
             color: '#ffb3c7', desc: 'Sits sobbing in the dark. Startle her and she will tear one survivor down. Leave her alone.' },
};
/**
 * The ones with a counterpart in Left 4 Dead 2 (Lurker = Hunter, Tether = Smoker, Bloater = Boomer, Spitter, Rammer = Charger, Brute = Tank, Weeper = Witch) have its numbers: recharge, reach and timing in INF above
 * (one of its units is an inch), and here what changes with the difficulty: [easy, normal, hard, expert, versus]. DIFFICULTY's own damage and health factors do not touch these.
 * dmg: a swipe; pinDps: held, a second; slam: the end of the Rammer's charge, and anybody in its way; low: on somebody who is down; acid: all of a pool, stood in from start to finish.
 */
export const VALVE = {
  lurker:  { hp: [250, 250, 250, 250, 250], dmg: [10, 10, 20, 40, 6], pinDps: [10, 10, 20, 30, 10] },
  tether:  { hp: [250, 250, 250, 250, 250], dmg: [1, 2, 5, 20, 4], pinDps: [10, 10, 20, 30, 5], drag: [3, 3, 3, 3, 3] },
  bloater: { hp: [50, 50, 50, 50, 50], dmg: [1, 2, 5, 20, 4] },
  spitter: { hp: [100, 100, 100, 100, 100], dmg: [1, 2, 5, 20, 4], acid: [32, 68, 68, 68, 68] },
  rammer:  { hp: [600, 600, 600, 600, 600], dmg: [5, 10, 15, 20, 10], slam: [10, 10, 15, 20, 15], pound: [15, 15, 15, 15, 15] },
  brute:   { hp: [3000, 4000, 8000, 8000, 6000], dmg: [12, 24, 33, 200, 24], rockDmg: [12, 24, 33, 200, 24], low: [75, 75, 100, 150, 24] },
  weeper:  { hp: [1000, 1000, 1000, 1000, 1000], low: [12, 30, 68, 300, 30] },
};
/** How the acid comes on and dies away: its share of the whole in each of its five seconds. */
export const ACID = [0.11, 0.195, 0.28, 0.245, 0.17];
export const SPECIALS = ['lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard'];

/** Items a survivor carries: one primary, a pistol, one throwable, one medkit, one pills. */
export const ITEMS = {
  medkit: { name: 'MEDKIT',    slot: 'kit',   color: '#ff5d73' },
  pills:  { name: 'PILLS',     slot: 'pills', color: '#7dffb0' },
  pipe:   { name: 'PIPE BOMB', slot: 'throw', color: '#ffb35c', fuse: 6, radius: 6, dmg: 400, lure: 18 },
  molotov:{ name: 'MOLOTOV',   slot: 'throw', color: '#ff6b2a', burn: 12, radius: 3.4, dps: 60 },
  bile:   { name: 'BILE JAR',  slot: 'throw', color: '#c8d44a', lure: 20, time: 14 },
  ammo:   { name: 'AMMO',      slot: null,    color: '#ffe66d' },
};
/** What a bullet does to the body it hits. push: metres a second per point of damage; most: the hardest shove one volley gives; trip: how hard it has to be to break a stride; steady: seconds before the same one can be staggered again. */
export const HITS = { push: 0.045, most: 6, trip: 1.1, tripSpecial: 2.6, steady: 0.55, steadySpecial: 1.6, slow: 0.45, slowFor: 0.22, light: ['lurker', 'tether', 'bloater', 'spitter', 'crawler'] };
/** What the special infected and the bosses go over instead of round: things up to `high` metres, no more than `deep` metres across. */
export const VAULT = { high: 1.45, deep: 2.8, sight: 15 };
/** A throw: seconds from the key to the moment it leaves the hand, and to the end of the movement. */
/** Broken limbs (Expert campaign): every blow from a special infected has this chance to break an arm or a leg; being held counts as one blow every `grip` seconds.
 *  A leg: slower, no sprinting. An arm: the sights wander, the gun kicks and spreads more, and reloading, healing, reviving, throwing and swinging are slow. A medkit mends both. */
export const LIMB = { chance: 0.10, grip: 2, arm: 1, leg: 2, leg_speed: 0.68, aim: 2.2, kick: 1.6, hands: 1.5, swing: 1.45, blow: 0.6 };
/** Taking the bar off a rescue room: seconds. */
export const UNBAR = 1.9;
export const THROW = { release: 0.36, total: 0.78 };
export const THROWABLES = ['pipe', 'molotov', 'bile'];

/** Weapon tiers: the start safe room holds tier 1, weapon caches deeper in hold tier 2. */
export const TIER1 = ['smg', 'mp5', 'p90', 'mossberg', 'shotgun'];
export const TIER2 = ['rifle', 'm4', 'aug', 'spas', 'sniper'];
/** Better pistols: they replace the one everybody starts with. */
export const SIDE2 = ['revolver', 'deagle'];

/** AI Director tuning (after Valve's GDC 2009 talk on Left 4 Dead: intensity per survivor, build up / sustain peak / peak fade / relax). */
export const DIRECTOR = {
  peak: 0.85,                       // team intensity that ends Build Up
  sustain: [3, 5],                  // seconds the full population keeps coming after the peak
  relax: [30, 45],                  // seconds of minimal population
  relaxFlow: 45,                    // ...or until the team has moved this far along the route
  calmBelow: 0.35,                  // peak fade waits for intensity to drop under this with no infected engaging
  decay: 0.09,                      // intensity lost per second while nothing is attacking
  mobEvery: [80, 125],               // seconds between mobs (scaled by difficulty)
  horde: { easy: [100, 110], normal: [100, 130], hard: [125, 160], expert: [160, 200] },   // infected alive at once at the height of a horde (grows the longer the timer has run)
  hordeRefill: 0.35,                // share of the horde that arrives later, to replace the fallen
  pack: 28,                         // what a bile hit calls in
  ambient: 20,                      // infected around the team whenever there is no horde
  clump: 26,                        // how many come from one spot
  mobBehind: 0.75,                  // share of mobs that come from behind the team
  specialEvery: [26, 46],           // per-class respawn timer
  maxSpecials: { 4: 3, 5: 5, 6: 7 },    // special infected alive at once, by the number of survivors: with six of them, one of every kind
  maxCommons: 200,
  wanderDensity: 1 / 7,             // wandering infected per metre of route
  spawnMin: 14, spawnMax: 42,       // spawn distance from the nearest survivor (out of sight)
};

export const DIFFICULTY = {
  easy:   { name: 'Easy',   dmg: 0.5, hp: 0.8, mob: 1.35, spec: 1.3, ff: 0 },
  normal: { name: 'Normal', dmg: 1,   hp: 1,   mob: 1,    spec: 1,   ff: 0 },
  hard:   { name: 'Hard',   dmg: 1.6, hp: 1.15, mob: 0.8, spec: 0.8, ff: 0.1 },
  expert: { name: 'Expert', dmg: 2.4, hp: 1.3, mob: 0.65, spec: 0.65, ff: 0.2 },
};

/** The police helicopter: seconds until its first pass and between passes, how high and fast it flies, how far out it comes from, and what it may drop (kind, weight). */
export const HELI = { first: [40, 75], every: [80, 130], height: 21, speed: 15, reach: 105, fall: 1.9, drops: [['medkit', 24], ['pills', 20], ['pipe', 15], ['molotov', 14], ['bile', 9], ['rifle', 5], ['m4', 5], ['aug', 4], ['spas', 5], ['sniper', 3], ['launcher', 4], ['part', 12]] };

/** Survivor names for bots (players keep their codenames). */
export const SURVIVOR_NAMES = ['Rook', 'Dace', 'Marla', 'Juno', 'Tobin', 'Vee', 'Hollis', 'Price'];

/** Snapshot codes for a survivor's state. */
export const ST = { OK: 0, DOWN: 1, PINNED: 2, DEAD: 3, GHOST: 4, CLOSET: 5 };

/** Ids for the infected kinds in snapshots (compact). */
/** What a team can turn against the horde (server/usables.js). hurt: the most a survivor beside a drum takes; heat: seconds in a fire before one goes up. */
/** Being thrown: how far (metres), how long in the air, how long flat on the ground afterwards (seconds). Nothing you press counts until you are up. */
export const FLING = { vanguard: { far: 10, air: 0.72, lie: 0.9 }, brute: { far: 5.5, air: 0.5, lie: 0.75 }, car: { far: 4, air: 0.42, lie: 0.9 } };
/** The room it takes to hold somebody down on their back, in metres along the way the one on top faces: from (feet) to (the top of the head), where the victim's hips are, and how wide the one on top is. */
export const LAID = { rammer: { from: -0.3, to: 1.45, hips: 0.6, r: 0.42 }, lurker: { from: -0.75, to: 1.05, hips: 0, r: 0.34 } };
/** A car the Brute has hit: speed it leaves at, what it does to whoever it runs into, how it slows down; reach and sight are the Brute's. */
/** A car with its alarm still on. Shoot it, hit it or blow something up beside it and it howls for `secs`: a horde (mob: how much of a full one) comes to the noise. */
export const CARALARM = { secs: 24, mob: 0.7, every: 3, most: 4, clear: 18 };
export const CARHIT = { speed: 18, lift: 4.5, dmg: 100, drag: 9, reach: 2.6, seek: 8, sight: 26, every: 5 };
export const USABLES = {
  oil: { hp: 18, radius: 5.5, dmg: 420, hurt: 42, fireR: 2.8, burn: 9, heat: 1.4, chain: [0.12, 0.32] },
  ext: { hp: 1, radius: 4.6, stun: 2.4, time: 7, slow: 0.5 },
  table: { hp: 40 },                   // seconds one common needs to break through; ten need a tenth of that
};
export const KIND_IDS = ['common', 'lurker', 'tether', 'bloater', 'spitter', 'brute', 'weeper', 'rammer', 'crawler', 'clown', 'cop', 'coach', 'vanguard', 'spider'];
export const VARIANTS = ['clown', 'cop', 'coach'];
/** A plain common or one of its specialists. */
export const isCommon = (k) => k === 'common' || !!(INF[k] && INF[k].base);

/** Versus: a player waiting for their next special steers one of the horde in the meantime. */
export const BODY = { after: 2, minWait: 3, dmg: 4 };

/** Unpacks the horde from a snapshot (server/outbreak.js packEnts): [id, kind, x, y, z, yaw, state, health 0-9, victim, rage or boosts]. Ids keep only 24 bits, which is all the server ever uses. */
export function unpackEnts(b64) {
  const s = atob(b64), n = s.length / 14, b = new DataView(new ArrayBuffer(s.length)); for (let i = 0; i < s.length; i++) b.setUint8(i, s.charCodeAt(i));
  const out = new Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 14) { const ks = b.getUint8(o + 3), hr = b.getUint8(o + 11); out[i] = [b.getUint16(o, true) | b.getUint8(o + 2) << 16, ks >> 4, b.getInt16(o + 4, true) / 100, b.getInt16(o + 6, true) / 100, b.getInt16(o + 8, true) / 100, b.getUint8(o + 10) / 256 * Math.PI * 2, ks & 15, hr >> 4, b.getUint16(o + 12, true), hr & 15]; }
  return out;
}

/** What the campaign HUD gives up, by difficulty (each level also loses everything the level before it lost):
 *  1 = key reminders and weapon numbers, 2 = the minimap, 3 = teammates' health. */
export const HUD_CUT = { easy: 0, normal: 1, hard: 2, expert: 3 };
