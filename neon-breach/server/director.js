// The AI Director. Modelled on Valve's description of Left 4 Dead's director (Michael Booth, GDC 2009):
//  * every survivor has an emotional intensity that rises when they are hurt, knocked down, pinned or when infected
//    die near them, and decays when nothing is attacking them; the director watches the highest of the four;
//  * adaptive pacing cycles Build Up (full threat population) -> Sustain Peak (3-5 s more) -> Peak Fade (minimal
//    population until intensity drops and the fighting lulls) -> Relax (30-45 s, or until the team has moved on);
//  * pacing changes how OFTEN threats appear, not how strong they are; bosses ignore pacing;
//  * threats spawn in the Active Area Set around the team, out of every survivor's sight: mobs mostly from behind
//    (75%), the slow Bloater ahead, wanderers along the route, bosses at shuffled points along the escape route;
//  * the director also decides which of the designer's item spots actually hold items this run.
import { inEnd } from '../shared/maps.js';
import { findPath } from '../shared/nav.js';
import { DIRECTOR, INF, SPECIALS, DIFFICULTY, VARIANTS, TIER1, TIER2, SIDE2 } from '../shared/outbreak.js';
import { raycast } from '../shared/physics.js';
import { VERSUS_SQUAD, MELEE_IDS } from '../shared/weapons.js';
import { PART_KINDS } from '../shared/gunsmith.js';
import { nearestNode } from '../shared/nav.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Director {
  constructor(ob) {
    this.ob = ob;
    this.phase = 'relax'; this.phaseEnd = 0; this.relaxFlow = 0;
    this.started = false; this.startedAt = 0;
    this.mobAt = 0; this.specAt = {};
    this.panics = [];                  // crescendo / finale waves: { until, next, size, way }. One for each group that is on its own
    this.hordes = [];                  // what is pouring in just now, likewise
    this.finale = null;                // { stage, until }
    this.boss = null;                  // { kind, flow, done }
    this.log = [];                     // phase history (tests + debug)
    this.peakAt = 0;
  }
  /** Special infected at once: by the size of the team. */
  get maxSpecials() { const M = DIRECTOR.maxSpecials; return M[Math.max(4, Math.min(6, this.ob.survivors().length))]; }
  /** While the team is split up: the group that can take another special (always fewer than it has people, so somebody is free to help). undefined: none can. */
  groupFor() { const ob = this.ob; if (ob.groups.size < 2) return null; const open = [...ob.groups].filter(([w, g]) => ob.ents.filter(e => INF[e.k].kind === 'special' && e.hw === w && !e.dead).length < g.n - 1); return open.length ? pick(open)[0] : undefined; }
  get panic() { return this.panics[0] || null; } set panic(v) { this.panics = v ? [v] : []; }
  get horde() { return this.hordes[0] || null; } set horde(v) { this.hordes = v ? [v] : []; }
  /** How much of a horde made for four comes for this many: a pair on its own gets a third of it, five and six people together a little more. */
  scale(way) { const ob = this.ob, G = ob.groups, n = G.size > 1 && way != null ? (G.get(way) || { n: 1 }).n : 0; return n ? Math.max(0.2, Math.min(1.1, (n / 4) ** 1.6)) : 1 + 0.15 * Math.max(0, ob.survivors().length - 4); }
  get diff() { return DIFFICULTY[this.ob.room.settings.difficulty] || DIFFICULTY.normal; }

  // -------------------------------------------------------------- chapter set-up
  /** Choose this run's boss event: Brute, Spider, Weeper or nothing, never the same as the last chapter's (shuffled, no back-to-back repeats). */
  setup(lastBoss) {
    const ob = this.ob, map = ob.map, opts = ['brute', 'spider', 'weeper', 'none'].filter(k => k !== lastBoss);
    const kind = map.finale ? 'weeper' : pick(opts);
    const flow = map.routeLen * rnd(0.35, 0.72);
    this.boss = { kind, flow, done: false };
    if (kind === 'weeper') {                                             // she sits somewhere on the route, waiting
      const n = this.nodeNearFlow(flow, 4);
      if (n) ob.spawnInfected('weeper', n, { sit: true }); else this.boss.done = true;
    }
    for (const c of SPECIALS) this.specAt[c] = 0;
    this.log.push({ t: 0, ev: 'boss', kind, flow: Math.round(flow) });
    return kind;
  }

  /** Wandering infected along the route (Valve: N per area from the escape-route length and the desired density). */
  /** Now and then a common is one of the specialists. */
  variant(chance) { return Math.random() < chance ? pick(VARIANTS) : null; }
  /** Keep about DIRECTOR.ambient infected around the team while there is no horde: idle, out of sight, mostly ahead. */
  tickAmbient(t) {
    if (t < (this.ambientAt || 0)) return; this.ambientAt = t + 0.8;
    const ob = this.ob, near = ob.commonsNear(50); if (this.horde || near >= DIRECTOR.ambient) return;
    const node = this.pickSpawn(Math.random() < 0.7 ? 'ahead' : 'any', { min: 16, max: 48 }); if (!node) return;
    const n = Math.min(DIRECTOR.ambient - near, 1 + ((Math.random() * 4) | 0)); for (let i = 0; i < n; i++) ob.spawnInfected('common', node, { idle: true, jitter: 1.6, v: i === 0 ? this.variant(0.12) : null });
  }
  populateWanderers() {
    const ob = this.ob, map = ob.map, want = Math.min(48, Math.round(map.routeLen * DIRECTOR.wanderDensity * 1.4 / Math.max(0.7, this.diff.mob))) + 8 * (map.starts.length - 1);
    const nodes = map.nav.nodes.filter(n => map.flow[n.i] > 24 && map.flow[n.i] < map.routeLen - 8 && !(n.dyn) && !(map.side && map.side[n.i]));
    let placed = 0;
    for (let k = 0; k < want * 3 && placed < want; k++) {
      const n = pick(nodes); if (!n) break;
      const clump = 1 + ((Math.random() * 3) | 0);
      for (let c = 0; c < clump && placed < want; c++) { ob.spawnInfected('common', n, { idle: true, jitter: 1.4, v: c === 0 ? this.variant(0.1) : null }); placed++; }
    }
  }

  /** Item spots: the director picks which ones hold something, and what (more medkits when the team arrives hurt). */
  chooseItems(teamHp) {
    const out = []; let turn = 0, nth = 0, mt = 0, mn = 0;
    for (const p of this.ob.map.pickups) {
      if (p.spot === 'melee') { if (mn % 3 === 0) mt = (Math.random() * 3) | 0; out.push(mn++ % 3 === mt); continue; }
      if (p.spot === 'part') { if (nth % 4 === 0) turn = (Math.random() * 4) | 0; out.push(nth++ % 4 === turn); continue; }      // one of every four places, so they are spread along the whole way
      if (p.spot === 'air') { out.push(false); continue; }                                        // filled by the helicopter (Outbreak.tickHeli)
      if (p.spot === 'weapon') { out.push(true); continue; }
      if (p.kinds.length === 1 && (p.kinds[0] === 'ammo' || p.kinds[0] === 'medkit')) { out.push(true); continue; }   // ammo piles and safe-room kits are always there
      out.push(Math.random() < 0.62 + 0.06 * Math.max(0, this.ob.survivors().length - 4));
    }
    const arms = shuffle(MELEE_IDS); let deck = []; const part = () => { if (!deck.length) { const by = [0, 1, 2, 3, 4, 5].map(s => shuffle(PART_KINDS.filter(k => k[4] === String(s)))); for (let n = 0; n < 8; n++) deck.push(...shuffle(by.map(b => b[n]))); deck.reverse(); } return deck.pop(); };      // all six slots come round before any comes again, and no part twice until all are out
    const kinds = this.ob.map.pickups.map((p, i) => {
      if (p.spot === 'melee') return arms[p.id % 5];
      if (p.spot === 'part') return out[i] ? part() : 'part01';
      if (p.spot === 'weapon') return p.fixed || pick(p.side ? SIDE2 : p.tier === 2 ? TIER2 : TIER1);
      let k = pick(p.kinds);
      if (p.kinds.includes('medkit') && teamHp < 55 && Math.random() < 0.5) k = 'medkit';
      return k;
    });
    // every bench has three parts lying on it, for three different slots
    const stock = (this.ob.map.benches || []).map(() => shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3).map(s => `part${s}${1 + ((Math.random() * 8) | 0)}`));
    return { active: out, kinds, stock };
  }

  // -------------------------------------------------------------- spawn selection (the Active Area Set)
  nodeNearFlow(flow, tol) {
    const m = this.ob.map; let best = null, bd = Infinity;
    for (const n of m.nav.nodes) { const f = m.flow[n.i]; if (!isFinite(f) || n.dyn || m.side && m.side[n.i]) continue; const d = Math.abs(f - flow) + Math.random() * tol; if (d < bd) { bd = d; best = n; } }
    return best;
  }
  /** pref: 'behind' | 'ahead' | 'any' | {near: survivor}. Nodes must be reachable, out of sight, 14-42 m (walking) from the team. */
  pickSpawn(pref, opts = {}) {
    const ob = this.ob, map = ob.map, field = ob.field, G = ob.groups; if (!field || !ob.teamFlow) return null;
    let way = null; if (G.size > 1 && !(pref && pref.near)) { way = opts.way; if (way == null || !G.has(way)) { let k = Math.random() * [...G.values()].reduce((a, g) => a + g.n, 0); for (const [w, g] of G) if ((k -= g.n) <= 0) { way = w; break; } way ??= -1; } }      // several groups: this one is for one of them
    const tf = way == null ? ob.teamFlow : G.get(way) || ob.teamFlow;
    const lo = opts.min ?? DIRECTOR.spawnMin, hi = opts.max ?? DIRECTOR.spawnMax;
    const cands = [];
    for (const n of map.nav.nodes) {
      const d = field[n.i]; if (!(d >= lo && d <= hi)) continue;
      if (n.dyn && ob.closed.has(n.dyn)) continue;
      if (map.side && map.side[n.perch ? n.base : n.i]) continue; if (way != null && map.way[n.perch ? n.base : n.i] !== way) continue;
      const f = map.flow[n.perch ? n.base : n.i];
      if (ob.inStartRoom(n) && !ob.director.started) continue;
      if (inEnd(map, n.x, n.z)) continue;   // never inside the safe room
      if (pref === 'behind' && !(f < tf.min - 4)) continue;
      if (pref === 'ahead' && !(f > tf.max + 4)) continue;
      if (pref && pref.near) { const v = pref.near; if (Math.hypot(n.x - v.x, n.z - v.z) > 26) continue; }
      if (opts.high && n.y < 0.9 || opts.low && n.perch) continue;
      cands.push(n);
    }
    for (let k = cands.length - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [cands[k], cands[j]] = [cands[j], cands[k]]; }
    for (let k = 0; k < Math.min(cands.length, 40); k++) if (!ob.visibleToSurvivors(cands[k].x, cands[k].y, cands[k].z)) return cands[k];
    return null;
  }
  spawnAnywhere(pref, opts) { return this.pickSpawn(pref, opts) || (pref !== 'any' && this.pickSpawn('any', opts)) || this.pickSpawn('any', { ...opts, min: 9, max: 60 }); }

  /** A Vanguard never comes alone: top up the infected round him until his column is full. */
  escort(v, node) {
    const ob = this.ob, [lo, hi] = INF.vanguard.pack; v.pack = Math.round(rnd(lo, hi)); const about = ob.ents.filter(e => e.k === 'common' && Math.hypot(e.x - v.x, e.z - v.z) < 14).length, n = Math.min(v.pack - about, DIRECTOR.maxCommons - ob.countCommons());
    for (let i = 0; i < n; i++) ob.spawnInfected('common', node, { jitter: 1.6, delay: i * 0.09, v: i === 0 ? this.variant(0.25) : null });
  }

  /** Where a Crawler lies down: right on the way the team has to walk, a little ahead and out of sight. */
  ambushSpot() {
    const ob = this.ob, m = ob.base, nav = ob.map.nav, lead = ob.survivorsUp().sort((a, b) => (ob.flowOf(b.x, b.y, b.z) || 0) - (ob.flowOf(a.x, a.y, a.z) || 0))[0]; if (!lead) return null;
    const a = ob.node(lead.x, lead.y, lead.z), g = ob.node((ob.goal.x0 + ob.goal.x1) / 2, ob.goal.y || 0, (ob.goal.z0 + ob.goal.z1) / 2), path = a && g ? findPath(nav, a.i, g.i) : null; if (!path) return null;
    let d = 0; const c = [];
    for (let i = 1; i < path.length; i++) {
      const n = nav.nodes[path[i]], q = nav.nodes[path[i - 1]]; d += Math.hypot(n.x - q.x, n.z - q.z); if (d > 48) break;
      if (ob.field && !(ob.field[n.i] < 60)) break;                                                  // behind a gate that is still shut
      if (d < 15 || n.y > 0.4 && n.links.length < 3 || inEnd(m, n.x, n.z)) continue;
      if (!ob.visibleToSurvivors(n.x, n.y, n.z)) c.push(n);
    }
    return c.length ? pick(c) : null;
  }

  // -------------------------------------------------------------- intensity
  /** Valve: intensity rises with damage taken (in proportion), being incapacitated, pinned or pushed off a ledge, and with infected dying nearby. */
  bump(p, amt) { if (!p) return; p.int = Math.min(1, (p.int || 0) + amt); }
  onHurt(p, dmg) { this.bump(p, dmg / 80); p.engagedAt = this.ob.now; }
  onDown(p) { this.bump(p, 0.6); }
  onPinned(p) { this.bump(p, 0.35); }
  onInfectedDied(x, z) {
    for (const p of this.ob.survivorsUp()) { const d = Math.hypot(p.x - x, p.z - z); if (d < 16) this.bump(p, 0.06 / (1 + d / 4)); }
  }
  teamIntensity() { let m = 0; for (const p of this.ob.survivors()) m = Math.max(m, p.int || 0); return m; }

  setPhase(ph, t, dur) {
    this.phase = ph; this.phaseEnd = dur ? t + dur : 0;
    if (ph === 'relax') this.relaxFlow = this.ob.teamFlow ? this.ob.teamFlow.max : 0;
    this.log.push({ t: Math.round(t - this.startedAt), ev: ph, int: +this.teamIntensity().toFixed(2) });
    if (this.log.length > 200) this.log.shift();
  }
  get fullPopulation() { return this.phase === 'build' || this.phase === 'sustain' || !!this.panic; }

  // -------------------------------------------------------------- per tick
  tick(dt, t) {
    const ob = this.ob, D = DIRECTOR, diff = this.diff;
    if (!this.started) {
      if (ob.anyoneLeftStart()) { this.started = true; this.startedAt = t; this.setPhase('build', t); this.mobAt = t + (ob.split ? rnd(50, 70) : rnd(30, 45)); this.mobStart = t; for (const c of SPECIALS) this.specAt[c] = t + (c === 'vanguard' ? rnd(45, 90) : rnd(12, 30)) * diff.spec; }
      else return;
    }
    // intensity decay: not while infected are engaging that survivor
    for (const p of ob.survivors()) {
      if (t - (p.engagedAt || 0) > 2.5) p.int = Math.max(0, (p.int || 0) - D.decay * dt);
    }
    const I = this.teamIntensity(), engaged = ob.infectedEngaging();
    // adaptive pacing
    if (!this.panic) {
      if (this.phase === 'build' && I >= D.peak) { this.setPhase('sustain', t, rnd(D.sustain[0], D.sustain[1])); this.peakAt = t; }
      else if (this.phase === 'sustain' && t >= this.phaseEnd) this.setPhase('fade', t);
      else if (this.phase === 'fade' && I < D.calmBelow && engaged === 0) this.setPhase('relax', t, rnd(D.relax[0], D.relax[1]));
      else if (this.phase === 'relax' && (t >= this.phaseEnd || (ob.teamFlow && ob.teamFlow.max - this.relaxFlow > D.relaxFlow))) this.setPhase('build', t);
    }
    if (!this.finale) this.tickAmbient(t);
    this.tickHorde(t);
    // mobs (medium frequency): a timer; the size grows the longer it has run
    if (t >= this.mobAt) {
      if (this.fullPopulation && !this.finale && !this.panic) {
        const span = D.mobEvery[1] * diff.mob, run = Math.min(1, (t - (this.mobStart || t - span)) / span);
        for (const w of ob.groups.size > 1 ? ob.groups.keys() : [null]) this.startHorde(run, Math.random() < D.mobBehind ? 'behind' : 'ahead', 0, false, 1, w);
        this.mobAt = t + rnd(D.mobEvery[0], D.mobEvery[1]) * diff.mob; this.mobStart = t;
      } else this.mobAt = t + 4;                                           // minimal population: hold the mob
    }
    // special infected: individual randomised timers, class-appropriate spots, never in sight
    const humansInf = ob.infectedHumans().length;
    const maxSp = Math.max(0, ob.versus ? VERSUS_SQUAD - humansInf : this.maxSpecials), quick = !ob.versus && maxSp > 4 ? (maxSp > 6 ? 0.5 : 0.7) : 1;
    // against six they come as a pack: whoever is ready waits a few seconds for the rest, and then they all go in together
    let hold = false; if (quick < 0.7 && ob.groups.size < 2) { const L = SPECIALS.filter(c => !ob.classTaken(c)), ready = L.filter(c => t >= this.specAt[c]).length; if (!ready) this.packT = 0; else { this.packT ||= t + 9; hold = ready < L.length && t < this.packT; } }
    if (this.fullPopulation && !hold) {
      for (const c of [...SPECIALS].sort((a, b) => this.specAt[a] - this.specAt[b])) {                  // whoever has waited longest goes first
        if (t < this.specAt[c]) continue;
        if (ob.specialsAlive() >= maxSp || ob.classTaken(c)) { this.specAt[c] = t + 3; continue; }
        const way = this.groupFor(); if (way === undefined) { this.specAt[c] = t + 3; continue; } const near = way == null ? {} : { way };
        const lie = c === 'crawler' && way == null && !this.finale ? this.ambushSpot() : null;
        if (c === 'crawler' && !lie && !this.finale) { this.specAt[c] = t + 5; continue; }                          // no good spot to play dead right now
        const node = lie || (c === 'bloater' || c === 'rammer' || c === 'vanguard') ? lie || this.spawnAnywhere('ahead', near) : ['tether', 'spitter', 'lurker'].includes(c) && Math.random() < 0.6 ? (this.pickSpawn('any', { high: true, min: 12, max: 60, ...near }) || this.spawnAnywhere('any', near)) : this.spawnAnywhere(Math.random() < 0.5 ? 'ahead' : 'any', near);
        if (node) { const e = ob.spawnInfected(c, node, { lie: !!lie }); if (way != null) e.hw = way; if (node.perch) e.holdUntil = t + 25; if (c === 'vanguard') { this.escort(e, node); this.mobAt = Math.max(this.mobAt, t + 40); for (const o of SPECIALS) if (o !== c) this.specAt[o] = Math.max(this.specAt[o] || 0, t + rnd(12, 26) * quick * quick); } }        // his column is that stretch's horde
        this.specAt[c] = t + (c === 'vanguard' ? 3 : 1) * rnd(D.specialEvery[0], D.specialEvery[1]) * diff.spec * quick;
      }
    }
    // boss on the escape route (low frequency; not affected by pacing)
    const b = this.boss;
    if (b && !b.done && (b.kind === 'brute' || b.kind === 'spider') && ob.teamFlow && ob.teamFlow.max >= b.flow) {
      b.done = true; this.spawnBrute(b.kind);
    }
    // crescendo / finale waves
    for (const P of [...this.panics]) {
      if (t >= P.next && t < P.until && !P.sent) { P.sent = true; this.startHorde(P.size, Math.random() < 0.6 ? 'behind' : 'any', P.until - t, true, P.mob, P.way); }      // one great horde, kept topped up while it lasts
      if (t >= P.until && ob.commonsChasing(P.way) < 4) { this.panics = this.panics.filter(q => q !== P); if (!this.panics.length) this.setPhase('fade', t); }
    }
    if (this.finale) this.tickFinale(t);
  }

  /** A horde: at least 100 alive at once, up to 200 (by difficulty and by how long the team has been left alone). It pours in from several places over a few seconds, and part of it
   *  arrives later to replace the fallen. During a crescendo or the finale (hold = seconds) the numbers are kept up until the time runs out. */
  startHorde(run, pref, hold = 0, panic = false, mob = 1, way = null) {
    const [lo, hi] = DIRECTOR.horde[this.ob.versus ? 'normal' : this.ob.room.settings.difficulty] || DIRECTOR.horde.normal, target = Math.min(DIRECTOR.maxCommons, Math.round((lo + (hi - lo) * run) * mob * this.scale(way) * this.ob.tn('hordeSize')));
    const h = { way, target, pref, pool: Math.round(target * (1 + DIRECTOR.hordeRefill) * (panic ? 1.1 : 1)), until: this.ob.now + Math.max(20, hold), next: 0, first: true, panic, n: 0 }; this.hordes = [...this.hordes.filter(q => q.way !== way), h];
    this.ob.cullCommons(Math.max(0, this.ob.countCommons() + target - DIRECTOR.maxCommons)); this.tickHorde(this.ob.now); return h;
  }
  tickHorde(t) {
    const ob = this.ob; for (const h of [...this.hordes]) {
    const alive = h.way == null || ob.groups.size < 2 ? ob.countCommons() : ob.ents.filter(e => e.k === 'common' && e.hw === h.way).length;
    if (h.pool <= 0 || t >= h.until) { this.hordes = this.hordes.filter(q => q !== h); continue; }
    if (t < h.next || alive >= h.target) continue;
    h.next = t + 0.9; const n = this.spawnMob(Math.min(h.pool, h.target - alive, DIRECTOR.clump), h.pref === 'any' || Math.random() < 0.35 ? 'any' : h.pref, h); h.pool -= n; h.n += n;
    if (h.first && n) { h.first = false; this.log.push({ t: Math.round(ob.now - this.startedAt), ev: h.panic ? 'wave' : 'mob', n: h.target, from: h.pref }); }
    }
  }
  /** One clump of runners from a spot out of sight. `h`: the horde it belongs to (its first clump announces it). */
  spawnMob(size, pref, h) {
    const ob = this.ob, n = Math.min(size, Math.max(0, DIRECTOR.maxCommons - ob.countCommons())); if (n <= 0) return 0;
    const way = h && h.way != null ? h.way : undefined, node = this.spawnAnywhere(pref, { min: 16, max: 52, way }); if (!node) return 0;
    for (let i = 0; i < n; i++) (ob.spawnInfected('common', node, { rush: true, jitter: 2.6, delay: i * (node.perch ? 0.22 : 0.05), v: i === 0 && h && h.first && Math.random() < 0.6 ? 'clown' : this.variant(0.05) }) || {}).hw = way;
    if (!h || h.first) ob.tell(way, { e: 'horde', big: h ? 1 : 0, x: Math.round(node.x), z: Math.round(node.z) });
    return n;
  }
  /** Mob at a bile victim: "Near Boomer Vomit victim" spawn set. */
  mobAtVictim(victim) {
    if (this.ob.now < (this.packAt || 0)) return; this.packAt = this.ob.now + 6;                // one vomit calls one pack, however many it hits
    const node = this.pickSpawn({ near: victim }, { min: 8, max: 34 }) || this.spawnAnywhere('any');
    if (!node) return;
    const n = Math.min(Math.round(DIRECTOR.pack / Math.max(0.8, this.diff.mob)), Math.max(0, DIRECTOR.maxCommons - this.ob.countCommons()));
    for (let i = 0; i < n; i++) this.ob.spawnInfected('common', node, { rush: true, jitter: 2, delay: i * 0.05 });
    this.ob.room.emit({ e: 'horde', big: 0, x: Math.round(node.x), z: Math.round(node.z) });
  }
  /** One of the two that hunt: the Brute or the Spider. */
  spawnBrute(kind = 'brute') {
    const ob = this.ob, node = this.spawnAnywhere(Math.random() < 0.6 ? 'ahead' : 'behind', { min: 20, max: 50 });
    if (!node) return false;
    if (kind !== 'brute' || !(ob.versus && ob.offerBrute(node))) ob.spawnInfected(kind, node);
    ob.room.emit({ e: 'brute', k: kind });
    this.log.push({ t: Math.round(ob.now - this.startedAt), ev: kind });
    return true;
  }

  // -------------------------------------------------------------- crescendo + finale
  /** mob: how much of a full horde comes (maps with many alarms build up to it). */
  startPanic(secs, size, mob = 1, way = -1) { this.panics = [...this.panics.filter(q => q.way !== way), { way, mob, until: this.ob.now + secs, next: this.ob.now + 4, size: Math.min(1, size) }]; this.mobAt = this.ob.now + secs + rnd(35, 50); this.mobStart = this.ob.now + secs; this.log.push({ t: Math.round(this.ob.now - this.startedAt), ev: 'panic', secs }); }
  get hardFinale() { return ['hard', 'expert'].includes(this.ob.difficulty || (this.ob.room.settings || {}).difficulty); }
  startFinale() {
    this.finale = { stage: -1, until: 0 };
    this.nextStage();
  }
  static STAGES = [
    { k: 'panic', secs: 40, size: 0, msg: 'HOLD OUT! THE BOAT IS ON ITS WAY' },
    { k: 'quiet', secs: 12 },
    { k: 'brute', msg: 'BRUTE INCOMING' },
    { k: 'panic', secs: 40, size: 0.4 },
    { k: 'quiet', secs: 10 },
    { k: 'panic', secs: 32, size: 1, brute: true, msg: 'ONE LAST PUSH' },
    { k: 'escape', secs: 50, msg: 'THE BOAT IS HERE! GET TO THE PIER!' },
  ];
  nextStage() {
    const f = this.finale, ob = this.ob; f.stage++;
    const st = Director.STAGES[f.stage];
    if (!st) { this.finale = null; return; }
    f.k = st.k; f.until = st.secs ? ob.now + st.secs * (st.k === 'panic' && !this.hardFinale ? 0.8 : 1) : 0;
    if (st.k === 'panic') this.startPanic(st.secs * (this.hardFinale ? 1 : 0.8), st.size, (ob.finale || {}).mob || 1);
    if (st.k === 'brute' || st.brute && this.hardFinale) {      // on easy and normal the last push is the horde alone
       f.boss = st.k === 'brute' ? 'brute' : 'spider'; this.spawnBrute(f.boss); f.bruteUntil = ob.now + 75; }
    if (st.k === 'escape') { this.startPanic(st.secs, 0.6, (ob.finale || {}).mob || 1); ob.onRescueArrived(); }
    const fi = ob.finale || {}, msg = f.stage === 0 && fi.coming || st.k === 'escape' && fi.here || st.msg; if (msg) ob.room.emit({ e: 'banner', msg });
    this.log.push({ t: Math.round(ob.now - this.startedAt), ev: 'finale', stage: f.stage, k: st.k });
  }
  tickFinale(t) {
    const f = this.finale;
    if (f.k === 'brute') { if (!this.ob.bossAlive(f.boss || 'brute') || t > f.bruteUntil) this.nextStage(); return; }
    if (f.k === 'escape') { if (t >= f.until) this.ob.rescueLeaves(); return; }
    if (f.until && t >= f.until && (f.k !== 'panic' || !this.panic)) this.nextStage();
  }
}

export { nearestNode, raycast, INF };
