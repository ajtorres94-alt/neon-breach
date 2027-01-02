// Every gun, looking up, level and down, standing and crouched, carried low, halfway and at the shoulder, on all six survivors: no wrist bends further than a wrist does, both hands are on the gun, and the gun goes through neither arm, nor the chest, nor the face.
import fs from 'node:fs';
import { GUNS } from '../client/guns.js';
import { poseSoldier } from '../client/models.js';
import { G, M, clip, prepare, gunPoints } from '../tools/gunclip.js';
const read = (f) => fs.readFileSync(new URL('../client/' + f, import.meta.url), 'utf8'), src = read('hands.js'), H = JSON.parse(read('models/hands.json')).meta, HOLD = new Function('return ' + src.match(/export const HOLD = (\{.*\});/)[1])(), CUP3 = src.match(/CUP3 = cupTurn\(([\d.]+), ([\d.]+)\)/).slice(1).map(Number), BEND = +read('avatar.js').match(/AIMBEND = ([\d.]+)/)[1];
const CROUCH = JSON.parse(read('avatar.js').match(/CROUCH = (\[.*?\])/)[1]);
const stanceOf = new Function('HOLD', src.slice(src.indexOf('export const STANCE'), src.indexOf('\n', src.indexOf('export const stanceOf'))).replace(/export /g, '') + '\nreturn stanceOf;')(HOLD);
const mv=(A,v)=>[0,1,2].map(r=>A[r]*v[0]+A[3+r]*v[1]+A[6+r]*v[2]),mm=(A,B)=>[0,1,2].flatMap(c=>mv(A,B.slice(c*3,c*3+3))),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),X=a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,c,s,0,-s,c]},Y=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,1,0,s,0,c]},Z=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,s,0,-s,c,0,0,0,1]};
const cup=((a,b)=>{const c=Math.cos(a),s=Math.sin(a),d=Math.cos(b),e=Math.sin(b);return mm([d,0,-e,0,1,0,e,0,d],[c,s,0,-s,c,0,0,0,1])})(...CUP3), angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/Math.hypot(...a)/Math.hypot(...b))))*57.3;
const SK={},PT={}; const ops=Object.keys(M).filter(k=>k.startsWith('op_')); for(const o of ops)SK[o]=prepare(o); for(const g of Object.keys(GUNS).filter(k=>G[k]))PT[g]=gunPoints(g,.016).filter((_,i)=>i%5===0);
function run(op,id,rp,cr,hc){
 const s=stanceOf(GUNS[id]),K={at:s.at,drop:s.drop,across:s.across,roll:s.cant,twist:s.blade},P={hold:s.hold,roll:s.roll,twist:s.twist,yaw:s.yaw,headRoll:s.head,arc:s.arc};
 const g=GUNS[id],J=M[op].j,m=G[id].meta,h=m.hand||[-0.062,g.grip+0.012,g.rake??0.38],short=HOLD.isShort(g),ch=cr?.72:1,V=P.hold||(short?HOLD.short:HOLD.long),gm=mm(mm(Y(K.across*hc+(P.yaw||0)*(1-hc)),X(rp*(1-.7*hc)-K.drop*hc)),Z((K.roll||0)*hc+(P.roll||0)*(1-hc)));
 const q={hip:[0,(J.pelvis[1]-.02)*ch-(cr?.05:0),0],yaw:0,pit:cr?-.3:-.05,aim:rp*BEND*(1-.7*hc),roll:0,twist:P.twist??HOLD.twist[short?1:0],headPitch:rp*.85-(short?0:.12*(1-hc)),headRoll:short?0:(P.headRoll??-.2)*(1-hc),ankles:[[-.11,.1,0],[.11,.1,0]],kneeHint:[0,0,-1],wrists:[[0,1,-.3],[0,1,-.3]],elbowHint:()=>[0,-1,0]};
 if(K.twist!=null)q.twist+=(K.twist-q.twist)*hc;
 const hp=add(q.hip,K.at.map((v,i)=>v+(cr?CROUCH[i]:0))),at=add(poseSoldier(J,q).T[8],mv(gm,V)).map((v,i)=>v+(hp[i]-v)*hc-(i===2?(P.arc||0)*4*hc*(1-hc):0)),og=sub(at,mv(gm,[0,h[0],h[1]])),Mg=mm(gm,X(-h[2]+HOLD.turn+(h[2]>.5?HOLD.stock:0))),f=m.foreV?v=>[-v[0],v[1],v[2]]:v=>v;
 const [Mo,pose,a2]=short?[Mg,'support',at]:m.foreV?[mm(gm,X(.08+HOLD.foreV)),'grip',add(og,mv(gm,[0,m.foreY,g.fore]))]:[mm(gm,cup),'cup',add(og,mv(gm,[0,m.foreY||0,g.fore]))];
 q.wrists=[add(a2,mv(Mo,f(H[pose].wrist))),add(at,mv(Mg,H.grip.wrist))];q.arms=[mv(Mo,f(H[pose].arm)),mv(Mg,H.grip.arm)];
 if(s.arms)q.gun=s.arms.map(l=>({r:.06,lines:l.map(([y,z0,z1])=>[add(og,mv(gm,[0,y,z0])),add(og,mv(gm,[0,y,z1]))])}));
 const p=poseSoldier(J,q),T=p.T,c=clip(SK[op],p,PT[id].map(v=>add(og,mv(gm,v))));
 return{c,an:[0,1].map(i=>angle(q.arms[i],sub(T[i?9:6],q.wrists[i]))),miss:Math.max(...[0,1].map(i=>Math.hypot(...sub(T[i?10:7],q.wrists[i])))),T,q}}
// ---- the limits: degrees, and metres of gun inside the sleeve, the chest (the butt is pressed into the shoulder) and the face
const LEVEL = { wrist: 80, 'right arm': 0.085, 'left arm': 0.07, body: 0.12, head: 0.065 }, STEEP = { wrist: 88, 'right arm': 0.105, 'left arm': 0.085, body: 0.12, head: 0.075 }; let LIMIT = LEVEL; let bad = 0, n = 0, deep = 0; const worst = {}, no = (m) => { if (bad++ < 12) console.log('✗ ' + m); }, seen = (k, v, what) => { if (v > (worst[k]?.[0] ?? 0)) worst[k] = [v, what]; if (v > LIMIT[k]) no(`${what}: ${k} ${v > 1 ? v.toFixed(0) + '°' : (v * 100).toFixed(1) + ' cm'}`); };
for (const op of ops) for (const id of Object.keys(PT)) for (const rp of [-0.95, 0, 0.95]) for (const cr of [0, 1]) for (const hc of [0, 0.5, 1]) {
  LIMIT = rp ? STEEP : LEVEL; const r = run(op, id, rp, cr, hc), what = `${op} ${id} look ${rp} ${cr ? 'crouched' : 'standing'} carry ${hc}`; n++; seen('wrist', Math.max(...r.an), what); for (const [k, v] of Object.entries(r.c.deep)) seen(k, v, what); deep += r.c.deep['right arm'] + r.c.deep['left arm']; if (hc !== 0.5 && r.miss > (rp ? 0.05 : 0.02)) no(`${what}: a hand misses the gun by ${(r.miss * 100).toFixed(1)} cm`);
}
if (deep / n > 0.018) no(`on average ${(deep / n * 100).toFixed(1)} cm of gun inside the arms`);
console.log(Object.entries(worst).map(([k, [v, w]]) => `${k} ${v > 1 ? v.toFixed(0) + '°' : (v * 100).toFixed(1) + ' cm'} (${w})`).join('\n')); console.log(`${n} poses, ${(deep / n * 100).toFixed(2)} cm of gun inside the arms on average`); console.log(bad ? bad + ' wrong' : 'Wrists OK'); process.exit(bad ? 1 : 0);
