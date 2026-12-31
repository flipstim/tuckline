/* Allège les modèles après pack.py : moins de triangles pour la vue proche, plus un second niveau pour les ombres et le lointain.
   Usage : node lod.mjs models_full.json models.json (npm i meshoptimizer) */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MeshoptSimplifier as S } from 'meshoptimizer';

const [, , IN, OUT, RIDERS] = process.argv;
/* skateurs fabriqués par riders/asm.py : tableaux bruts, quantifiés ici */
const RD = RIDERS ? JSON.parse(fs.readFileSync(RIDERS)) : {}, raw = (s, T) => { const b = Buffer.from(s, 'base64'); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const want = { hugo: [56000, 9000], lena: [54000, 9000], board: [20000, 1800], hair: [6000, 1500], head_hugo: [15000, 2600], head_lena: [14000, 2600], mane_hugo: [18200, 5600], mane_lena: [15200, 4600], tail: [9700, 2600], cap_hugo: [11000, 1800], cap_lena: [11000, 1800],
  sheep0: [7000, 1500], sheep1: [7000, 1500], hatch: [14000, 3500], suv: [14000, 3500], van: [14000, 3500], wheel: [2400, 500],
  rock0: [1000, 160], rock1: [1000, 160], rock2: [1000, 160], t_bush0_b: [1500], t_aspen0_b: [1900], t_olive0_b: [2200], t_oak0_b: [1700] };
await S.ready;
const md = JSON.parse(fs.readFileSync(IN)), D = zlib.inflateSync(Buffer.from(md.z, 'base64')), H = {}, P = [];
let at = 0;
const take = (n) => D.subarray(at, (at += n));
/* écarts entre voisins, zigzag, octets séparés : même format que pack.py */
const planes = (a, n, by) => {
  const nv = a.length / n, M = 2 ** (8 * by);
  for (let c = 0; c < n; c++) {
    const z = new Uint32Array(nv);
    for (let i = 0, p = 0; i < nv; i++) { const v = a[i * n + c]; const d = ((((v - p + M / 2) % M) + M) % M) - M / 2; p = v; z[i] = d >= 0 ? 2 * d : -2 * d - 1; }
    for (let b = 0; b < by; b++) P.push(Uint8Array.from(z, (v) => (v >> (8 * b)) & 255));
  }
};
const bytes = (I) => { for (let c = 0; c < 3; c++) for (let b = 0; b < 2; b++) { const o = new Uint8Array(I.length / 3); for (let t = 0; t < o.length; t++) o[t] = (I[t * 3 + c] >> (8 * b)) & 255; P.push(o); } };
/* les têtes remplacent les casques */
for (const k in RD) if (!md.h[k]) md.h[k] = { nv: 0, nt: 0, a: [], sc: 1 };
for (const k in md.h) {
  if (/^((helmet|visor)_|hair$)/.test(k)) { const m = md.h[k]; take(m.nt * 6); for (const [, n, by] of m.a) take(m.nv * n * by); continue; }
  let m = md.h[k];
  if (k.startsWith('j_') || typeof m === 'number') { H[k] = m; continue; }
  const I = [0, 1, 2, 3, 4, 5].map(() => take(m.nt)), A = {};
  let ix = new Uint32Array(m.nt * 3);
  let hw = 0;
  for (let t = 0; t < m.nt; t++) for (let c = 0; c < 3; c++) { const v = hw - (I[c * 2][t] | (I[c * 2 + 1][t] << 8)); ix[t * 3 + c] = v; if (v === hw) hw++; }
  for (const [q, n, by] of m.a) {
    const o = new Float32Array(m.nv * n), M = by > 1 ? 65536 : 256;
    for (let c = 0; c < n; c++) {
      const a = take(m.nv), b = by > 1 ? take(m.nv) : null;
      let v = 0;
      for (let i = 0; i < m.nv; i++) { const z = a[i] | (b ? b[i] << 8 : 0); v = (((v + (z & 1 ? -(z + 1) / 2 : z / 2)) % M) + M) % M; o[i * n + c] = (q === 'n' || q === 'zn') && v > 127 ? v - 256 : v; }
    }
    A[q] = [o, n, by];
  }
  if (RD[k]) {
    const q = RD[k], f = (n) => raw(q[n], Float32Array), p = f('p'), o = q.o ? f('o') : null, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    const sc = Math.max(...hi.map((v, i) => v - lo[i])) / 16383;
    ix = raw(q.i, Uint32Array);
    m = { lo, sc, nv: q.nv, nt: ix.length / 3, a: q.a ?? [['p', 3, 2], ['n', 3, 1], ['c', 3, 1], ['r', 1, 1], ['si', 4, 1], ['sw', 4, 1], ['d', 3, 2], ['z', 3, 2], ['zn', 3, 1]] };
    for (const [n, w, by] of m.a) A[n] = [n === 'p' ? p.map((v, i) => Math.round((v - lo[i % 3]) / sc)) : n === 'n' || n === 'zn' ? f(n).map((v) => Math.round(v * 127)) : n === 'z' ? f('z').map((v, i) => Math.round((v - p[i]) / 0.0005) + 1000) : n === 'd' ? o.map((v, i) => Math.round((v - p[i]) / 0.0005) + 1000) : f(n), w, by];
  }
  const pos = A.p[0].map((v) => v * m.sc), at2 = [], w = [];
  for (const [q, g] of [['c', 1.2 / 255], ['uv', 0.4 / 8191], ...(RD[k]?.n ? [['n', 0.05 / 127], ['z', 0.0003]] : [])]) if (A[q]) at2.push([...A[q], g]);
  const st = at2.reduce((s, a) => s + a[1], 0), attr = new Float32Array(m.nv * Math.max(1, st));
  let off = 0;
  for (const [o, n, , g] of at2) { for (let i = 0; i < m.nv; i++) for (let c = 0; c < n; c++) attr[i * st + off + c] = o[i * n + c] * g; for (let c = 0; c < n; c++) w.push(0.5); off += n; }
  const L = [ix];
  (want[k] ?? []).forEach((T, i) => {
    const target = Math.min(T, m.nt) * 3, src = L[i];
    let [r] = st ? S.simplifyWithAttributes(src, pos, 3, attr, st, w, null, target, i ? 0.2 : 0.05) : S.simplify(src, pos, 3, target, 0.2);
    if (r.length > target * 1.3) [r] = S.simplify(src, pos, 3, target, 0.3);
    L.push(Uint32Array.from(r));
  });
  const T = L.length > 1 ? L[1] : ix, lo = L[2], map = new Int32Array(m.nv).fill(-1), ord = [];
  for (const v of T) if (map[v] < 0) { map[v] = ord.length; ord.push(v); }
  let h2 = 0;
  const E = Uint32Array.from(T, (v) => { const e = h2 - map[v]; if (!e) h2++; return e; });
  if (E.some((e) => e > 65535)) throw Error(k);
  bytes(E);
  const h = { ...m, nv: ord.length, nt: T.length / 3 };
  if (lo) h.l = lo.length / 3;
  for (const [q, n, by] of m.a) { const s = A[q][0], o = new Float32Array(ord.length * n); ord.forEach((v, i) => { for (let c = 0; c < n; c++) o[i * n + c] = s[v * n + c]; }); planes(o, n, by); }
  if (lo) bytes(Uint32Array.from(lo, (v) => map[v]));
  if (want[k]) console.log(k, m.nt, '->', h.nt, h.l ?? '');
  H[k] = h;
}
fs.writeFileSync(OUT, JSON.stringify({ v: 3, h: H, z: zlib.deflateSync(Buffer.concat(P), { level: 9 }).toString('base64') }) + '\n');
console.log((fs.statSync(OUT).size / 1e6).toFixed(2), 'Mo');
