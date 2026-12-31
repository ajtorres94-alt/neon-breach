// Scoreboard HTML, shared by the in-match scoreboard (Tab) and the end-of-match screen.
import { teamInfo, OPERATORS } from './settings.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function kd(p) { return p.d ? (p.k / p.d).toFixed(2) : p.k.toFixed(2); }

/**
 * players: [{id,name,team,bot,op,k,d,a,cp,rt,sc}]; mode: 'dm'|'tdm'|'ctf'|'koth'|'gg'|'kc'
 * teamScore: [n,n]; myId highlights the viewer; winner: optional {type,id} for the end screen.
 */
export function boardHTML({ players, teamMode, mode, myId, teamScore = [0, 0], winner = null, info = null }) {
  if (mode === 'campaign' || mode === 'versus') return outbreakBoard({ players, mode, myId, teamScore, winner, info });
  const col = (p) => {
    const trim = OPERATORS[p.op % OPERATORS.length].trim.map(c => Math.round(c * 255)).join(',');
    return `rgb(${trim})`;
  };
  const objHead = mode === 'ctf' ? '<th>Caps</th><th>Ret</th>' : mode === 'kc' ? '<th>Intel</th>' : mode === 'koth' ? '' : '';
  const objCells = (p) => mode === 'ctf' ? `<td>${p.cp}</td><td>${p.rt}</td>` : mode === 'kc' ? `<td>${p.sc}</td>` : '';

  const row = (p, i, shape) => `<tr class="${p.id === myId ? 'me' : ''}${p.alive === false ? ' dead' : ''}">
    <td class="rank">${i + 1}</td>
    <td class="who"><i class="dot" style="background:${col(p)}"></i>${shape ? `<b class="shape">${shape}</b>` : ''}${esc(p.name)}${p.bot ? ` <em>BOT${p.pn ? ' · ' + esc(p.pn) : ''}</em>` : ''}</td>
    ${teamMode ? '' : `<td>${p.sc}</td>`}<td>${p.k}</td>${teamMode ? `<td>${p.a}</td>` : ''}<td>${p.d}</td>${teamMode ? objCells(p) : `<td>${kd(p)}</td>`}</tr>`;

  if (!teamMode) {
    const list = [...players].sort((a, b) => b.sc - a.sc || b.k - a.k || a.d - b.d);
    return `<table class="board"><thead><tr><th></th><th>Operator</th><th>Score</th><th>K</th><th>D</th><th>K/D</th></tr></thead>
      <tbody>${list.map((p, i) => row(p, i)).join('')}</tbody></table>`;
  }
  const out = [];
  for (const t of [0, 1]) {
    const ti = teamInfo(t);
    const list = players.filter(p => p.team === t).sort((a, b) => b.k - a.k || a.d - b.d);
    const won = winner && winner.type === 'team' && winner.id === t;
    out.push(`<div class="teamtbl ${won ? 'won' : ''}" style="--tc:${ti.css}">
      <div class="teamhead"><span>${ti.shape} ${ti.name}</span><strong>${teamScore[t]}</strong>${won ? '<em>WINNER</em>' : ''}</div>
      <table class="board"><thead><tr><th></th><th>Operator</th><th>K</th><th>A</th><th>D</th>${objHead}</tr></thead>
      <tbody>${list.map((p, i) => row(p, i, '')).join('')}</tbody></table></div>`);
  }
  return `<div class="teams">${out.join('')}</div>`;
}

/** Campaign and Versus: where the team is, what it has to do, and every player. info: boardInfo() in outbreak.js (missing on the end screen). */
function outbreakBoard({ players, mode, myId, teamScore, winner, info }) {
  const vs = mode === 'versus', life = (info && info.life) || {}, pct = info ? Math.round(info.progress) : 0, places = !vs && Object.values(life).some(l => l.where);
  const icons = (it) => { if (!info || !it) return ''; const th = (it.match(/[pmb]$/) || [''])[0]; return `<span class="bi">${it.includes('k') ? info.icons.kit : ''}${it.includes('p') && !(th === 'p' && it.indexOf('p') === it.length - 1) ? info.icons.pills : ''}${th ? info.icons[th] || '' : ''}</span>`; };
  const row = (p, i) => { const l = life[p.id]; return `<tr class="${p.id === myId ? 'me' : ''}${p.alive === false ? ' dead' : ''}"><td class="rank">${i + 1}</td><td class="who">${esc(p.name)}${p.bot ? ' <em>BOT</em>' : ''}${l && l.role ? ` <small>${esc(l.role.toUpperCase())}</small>` : ''}${l ? icons(l.it) : ''}</td>${places ? `<td class="at">${esc((l && l.where) || '')}</td>` : ''}${info ? `<td class="${l && l.bad ? 'bad' : ''}">${l ? l.text : ''}</td>` : ''}<td>${p.ck ?? 0}</td><td>${p.sk ?? 0}</td><td>${p.d ?? 0}</td></tr>`; };
  const table = (title, list, score, won, css, note = '') => `<div class="teamtbl ${won ? 'won' : ''}" style="--tc:${css}"><div class="teamhead"><span>${title}${note ? ` <em>${note}</em>` : ''}</span>${score != null ? `<strong>${score}</strong>` : ''}${won ? '<em>WINNER</em>' : ''}</div>
    <table class="board"><thead><tr><th></th><th>Name</th>${places ? '<th>Where</th>' : ''}${info ? '<th>Health</th>' : ''}<th>Infected</th><th>Specials</th><th>Deaths</th></tr></thead><tbody>${[...list].sort((a, b) => (b.sk || 0) * 5 + (b.ck || 0) - (a.sk || 0) * 5 - (a.ck || 0) || a.id - b.id).map(row).join('') || `<tr><td></td><td class="who" colspan="${info ? 5 : 4}"><small>Nobody yet</small></td></tr>`}</tbody></table></div>`;
  const head = !info ? '' : `<div class="obhead"><div class="obfacts"><div><small>Map</small><b>${esc(info.map)}</b></div>${vs ? `<div><small>Half</small><b>${info.half} / 2</b></div><div><small>Surviving</small><b>Squad ${'AB'[info.surviving] || 'A'}</b></div>` : `<div><small>Difficulty</small><b class="d-${esc(info.difficulty)}">${esc(info.difficulty)}</b></div>`}<div><small>Progress</small><b>${pct}%</b></div></div>
    <div class="obprog"><i style="width:${pct}%"></i><s style="left:${pct}%"></s></div><p>${esc(info.objective)}</p></div>`;
  if (!vs) return `${head}<div class="teams one">${table('SURVIVORS', players.filter(p => p.team === 0), null, winner && winner.type === 'team', '#e8d9b0')}</div>`;
  const sq = (k) => players.filter(p => (p.sq ?? p.team) === k), score = info ? info.score : teamScore;
  return `${head}<div class="teams two">${[0, 1].map(k => table('SQUAD ' + 'AB'[k], sq(k), score[k], winner && winner.type === 'team' && winner.id === k, k ? '#ff7a5a' : '#7fe0ff', info ? (info.surviving === k ? 'SURVIVORS' : 'INFECTED') : '')).join('')}</div>`;
}
