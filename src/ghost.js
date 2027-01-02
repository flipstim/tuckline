/* Fantôme, temps intermédiaires et médailles : tout ce qui se compare à une descente passée */
import {clamp,mix,smooth} from './track.js';
import {inTun} from './places.js';

/* ---- enregistrement : dix relevés par seconde, sept octets chacun ---- */
const HZ=10,SZ=7,F={tuck:1,slide:2,brake:4,push:8,fall:16};
const i8=(x,k)=>clamp(Math.round(x*k),-127,127);
export class Recorder{
 constructor(){this.n=0;this.b=new DataView(new ArrayBuffer(SZ*HZ*60*12))}
 tick(t,o){while(this.n<=t*HZ&&(this.n+1)*SZ<=this.b.byteLength){const p=this.n++*SZ,b=this.b;b.setUint16(p,clamp(Math.round(o.s*16),0,65535));b.setInt8(p+2,i8(o.d,16));b.setInt8(p+3,i8(o.psi,100));b.setInt8(p+4,i8(o.beta,40));b.setInt8(p+5,i8(o.lean,100));let f=0;for(const k in F)if(o[k])f|=F[k];b.setUint8(p+6,f)}}
 text(){const a=new Uint8Array(this.b.buffer,0,this.n*SZ);let s='';for(let i=0;i<a.length;i+=4096)s+=String.fromCharCode(...a.subarray(i,i+4096));return btoa(s)}
}
export class Replay{
 /* un enregistrement illisible compte comme absent */
 static from(x){try{const s=atob(x.d),n=s.length/SZ;if(n<2||n%1)return null;const a=new Uint8Array(s.length);for(let i=0;i<a.length;i++)a[i]=s.charCodeAt(i);return Object.assign(new Replay,{n,w:x.w?1:0,t:x.t,b:new DataView(a.buffer)})}catch{return null}}
 row(i){const p=i*SZ,b=this.b,f=b.getUint8(p+6);return{s:b.getUint16(p)/16,d:b.getInt8(p+2)/16,psi:b.getInt8(p+3)/100,beta:b.getInt8(p+4)/40,lean:b.getInt8(p+5)/100,f}}
 /* position à l'instant t, entre deux relevés ; rien une fois arrivé */
 at(t){const q=t*HZ,i=Math.floor(q);if(i<0||i>=this.n-1)return null;const A=this.row(i),B=this.row(i+1),u=q-i,o={v:(B.s-A.s)*HZ};for(const k of['s','d','psi','beta','lean'])o[k]=mix(A[k],B[k],u);for(const k in F)o[k]=!!(A.f&F[k]);return o}
}

/* ---- trois points de passage, au quart, à la moitié et aux trois quarts, sur le bout le plus droit des environs ---- */
export const gates=trk=>[.25,.5,.75].map(f=>{let bs=Math.round(trk.len*f),bk=9;for(let q=-90;q<=90;q+=6){const s=Math.round(trk.len*f)+q;if(inTun(trk,s,20))continue;let k=Math.abs(q)*1e-5;for(let w=-15;w<=30;w+=5)k=Math.max(k,Math.abs(trk.at(trk.k,s+w)));if(k<bk){bk=k;bs=s}}return bs});

/* ---- médailles : R.or est le temps de l'or en Normale ---- */
export const MEDALS=['','bronze','argent','or'];
const LEVEL=[1.03,1,.975],STEP=[0,1.17,1.06,1];
export const target=(R,diff,m)=>Math.round(R.or*LEVEL[diff]*STEP[m]*10)/10;
export const medal=(R,diff,t)=>{for(let m=3;m;m--)if(t<=target(R,diff,m))return m;return 0};
/* la forme suffit à les distinguer : un, deux ou trois sommets */
export const medalIcon=(m,label)=>`<svg class="md" data-m="${m}" viewBox="0 0 28 28" role="img" aria-label="${label}"><circle cx="14" cy="14" r="13"/><path d="${['','M6.5 19.5L14 8L21.5 19.5Z','M4.5 19L10 10.5L14 16.5L18 10.5L23.5 19Z','M3.8 19L8.4 12.5L10.6 15.4L14 7L17.4 15.4L19.6 12.5L24.2 19Z'][m]}"/></svg>`;

/* opacité du fantôme : il s'efface quand il est sur toi, pour ne pas gêner */
export const veil=(ds,dd)=>.62*smooth(.9,3.2,Math.hypot(ds,dd*1.4))*(1-smooth(200,255,Math.abs(ds)));
