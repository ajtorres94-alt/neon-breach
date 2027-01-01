// The tuning panel: sliders over the numbers in shared/tuning.js. Loaded only when the address has ?tune in it; F8 shows and hides it. Works for the host of a private game.
import { TUNING, DEFAULT, LIVE, toText } from '/shared/tuning.js';

const CSS = `#tune{position:fixed;z-index:9999;top:12px;right:12px;bottom:12px;width:310px;display:flex;flex-direction:column;background:rgba(12,12,14,.94);color:#e9e4da;border:1px solid #4b443a;border-radius:8px;font:13px/1.35 system-ui,sans-serif;pointer-events:auto}
#tune.hidden,body:not([data-view='match']) #tune{display:none}#tune header{padding:10px 12px 8px;border-bottom:1px solid #37322b}#tune header b{font-size:15px}#tune p{margin:4px 0 0;color:#b9b0a2}#tune .rows{overflow:auto;padding:4px 12px 10px;flex:1}
#tune h4{margin:12px 0 4px;font-size:13px;color:#e8c896}#tune label{display:grid;grid-template-columns:1fr 46px;gap:0 8px;padding:4px 0}#tune label input{grid-column:1/-1;width:100%;accent-color:#e8a24a;margin:2px 0 0}#tune output{text-align:right;font-variant-numeric:tabular-nums}
#tune label.on{color:#ffd79a}#tune footer{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #37322b}#tune button{flex:1;padding:8px;border-radius:6px;border:1px solid #5c5346;background:#26221d;color:inherit;font:inherit;cursor:pointer}#tune button.main{background:#b8701f;border-color:#b8701f;color:#fff}#tune textarea{margin:0 12px 10px;height:54px;background:#000;color:#ffd79a;border:1px solid #4b443a;border-radius:6px;padding:6px;font:12px ui-monospace,monospace;resize:none}#tune .rows[inert]{opacity:.4}`;

export function open(game, send) {
  const want = {}, st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const box = document.createElement('section'); box.id = 'tune'; box.className = 'hidden'; box.setAttribute('aria-label', 'Tuning');
  box.innerHTML = '<header><b>Tuning</b><p></p></header><div class="rows"></div><textarea readonly aria-label="Your changes" hidden></textarea><footer><button class="reset">Reset all</button><button class="main copy">Copy my numbers</button></footer>'; document.body.append(box);
  const note = box.querySelector('p'), rows = box.querySelector('.rows'), text = box.querySelector('textarea'), copy = box.querySelector('.copy'), ins = new Map(); let group = '', timer = 0;
  for (const [id, g, label, , lo, hi, step] of TUNING) {
    if (g !== group) { group = g; const h = document.createElement('h4'); h.textContent = g; rows.append(h); }
    const l = document.createElement('label'), s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input'); s.textContent = label; i.type = 'range'; i.min = lo; i.max = hi; i.step = step; i.dataset.id = id; l.append(s, o, i); rows.append(l); ins.set(id, { l, o, i });
    i.addEventListener('input', () => { want[id] = +i.value; LIVE[id] = want[id]; show(); if (!timer) timer = setTimeout(() => { timer = 0; send({ t: 'tune', v: { ...LIVE, ...want } }); }, 80); });
  }
  const mine = () => game.room && !game.room.public && game.room.host === game.myId && game.view !== 'menu';
  const show = () => {
    const ok = mine(); rows.inert = !ok; note.textContent = ok ? 'F8 hides this. Changes show at once, in this game only. Health counts for zombies that appear from now on.' : 'Create a private game first: the sliders only work in a game you host.';
    for (const [id, q] of ins) { if (document.activeElement !== q.i) q.i.value = LIVE[id]; q.o.textContent = (+LIVE[id]).toFixed(2); q.l.classList.toggle('on', Math.abs(LIVE[id] - DEFAULT[id]) > 1e-6); }
    const t = toText(LIVE); text.value = t; text.hidden = !t; copy.disabled = !t;
  };
  box.querySelector('.reset').onclick = () => { for (const k in want) delete want[k]; Object.assign(LIVE, DEFAULT); send({ t: 'tune', v: {} }); show(); };
  copy.onclick = async () => { const t = toText(LIVE); try { await navigator.clipboard.writeText(t); copy.textContent = 'Copied'; } catch { text.select(); copy.textContent = 'Press Ctrl+C'; } setTimeout(() => { copy.textContent = 'Copy my numbers'; }, 1500); };
  for (const ev of ['mousedown', 'mouseup', 'click', 'wheel', 'keydown', 'keyup', 'pointerdown']) box.addEventListener(ev, e => { if (e.code !== 'F8') e.stopPropagation(); });
  window.addEventListener('keydown', e => { if (e.code !== 'F8') return; e.preventDefault(); const off = box.classList.toggle('hidden'); if (!off) { if (document.pointerLockElement) document.exitPointerLock(); show(); } });
  let met = false; const meet = () => { const in_ = document.body.dataset.view === 'match'; if (in_ && !met) { box.classList.remove('hidden'); show(); } met = in_; };      // it opens by itself when a match begins, and never lies over the menus
  game.on('tune', show); setInterval(() => { meet(); if (!box.classList.contains('hidden')) show(); }, 600); show();
}
