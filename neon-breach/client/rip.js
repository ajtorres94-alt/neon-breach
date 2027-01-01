/** How often a Lurker rips at somebody it has pinned (both claws in turn, rounds a second): its arms (client/models.js), the sound and the blood (client/outbreak.js) and the victim's flinch (client/pinned.js) all keep time by it. */
export const RIP = 1.7;
/** The same for the Tether, clawing at whoever its tongue has brought in. */
export const RAKE = 1.15;
/** A Rammer's fists, `age` seconds after they last came down (every two seconds, INF.rammer.every): -1 in the ground, 1 over its head. The server says when they land ('pound'). */
export const fists = (age) => { const e = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }; return age < 1.82 ? -1 + 2 * e((age - 0.18) / 1.25) : 1 - 2 * e((age - 1.82) / 0.18); };
