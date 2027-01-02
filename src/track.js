/* Géométrie de la route et du relief. s = distance le long de la route, d = écart latéral (droite > 0). */
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
export const rng=a=>()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
export const hash=(x,y)=>{let n=Math.imul(x,374761393)+Math.imul(y,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296};
export const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10);return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)*2-1};
const ridge=(x,z)=>{let a=1,s=0,w=1;for(let o=0;o<6;o++){let n=1-Math.abs(noise(x+o*17.3,z-o*9.1));n*=n;s+=n*a*w;w=clamp(n*1.5,0,1);a*=.5;const t=x*.8*2.03-z*.6*2.03;z=x*.6*2.03+z*.8*2.03;x=t}return s/1.6};
export const ST=2,PRE=120,POST=420;
/* virages d'une route : début, fin, sens (1 à droite), angle en degrés, vitesse conseillée. Mêmes règles que les panneaux */
export function bends(t){const B=[];for(let s=20;s<t.len-30;s+=2){const k=t.at(t.k,s);if(Math.abs(k)<1/90)continue;const l=B[B.length-1],q=Math.sign(k);if(l&&l.q===q&&s-l.b<=8){l.b=s;l.k=Math.max(l.k,Math.abs(k));l.a+=Math.abs(k)*2}else B.push({a0:s,b:s,q,k:Math.abs(k),a:Math.abs(k)*2})}
 return B.filter(b=>b.k>1/62&&b.a>.35).map(b=>({...b,deg:Math.min(180,Math.round(b.a*57.3/5)*5),pin:b.a>1.9&&b.k>1/45,vc:clamp(Math.floor(Math.sqrt(8.6/b.k)*.36)*10,30,70)}))}
export function makeTrack(R){
 const r=rng(R.seed),n=Math.ceil((R.len+PRE+POST)/ST),raw=new Float32Array(n);let h=0,i=0,sg=1;
 const put=(k,m)=>{for(let j=0;j<m&&i<n;j++,i++){h+=k*ST;raw[i]=h}};
 put(0,(PRE+70)/ST);
 /* suite de figures : courbe rapide, épingle serrée ou chicane ; la route se durcit en descendant.
    Le cap reste sous 74°, limite du relief. */
 const lm=new Float32Array(n);/* 1 dans les séries de lacets */const bend=(goal,rad)=>{const w=Math.abs(goal-h);put(Math.sign(goal-h)/rad,w*rad/ST)};if(R.plan)for(const[w,q]of R.plan){if(w)bend(h+w,q);else put(0,q/ST)}let prev='',L=[...(R.lac||[])];
 while(i<n){
  /* lacets : demi-tours enchaînés, reliés par de courtes lignes droites, l'un au-dessus de l'autre sur le versant */
  if(L.length&&(i*ST-PRE)/R.len>=L[0][0]){const[,N,r0,r1,l0,l1]=L.shift();put(0,8);const i0=i;for(let c=0;c<=N;c++){bend(sg*mix(1.44,1.56,r()),c?mix(r0,r1,r()):r1*1.8);put(0,mix(l0,l1,r())/ST);sg=-sg}lm.fill(1,Math.max(0,i0-4),Math.min(n,i));prev='pin';continue}
  const pr=clamp((i*ST-PRE)/R.len,0,1),q=r(),pin=R.pins*(.75+.5*pr);let k=q<pin?'pin':q<pin+R.chic?'chic':'sweep';if(k===prev&&k==='chic')k='sweep';prev=k;
  if(k==='pin'){put(0,mix(10,34,r())/ST);bend(sg*mix(1.12,1.28,r()),mix(R.rad[0],R.rad[0]*1.3,r()));put(0,mix(6,26,r())/ST);sg=-sg;if(r()<.6){bend(sg*mix(1.05,1.25,r()),mix(R.rad[0],R.rad[0]*1.35,r()));put(0,mix(6,20,r())/ST);sg=-sg}}
  else if(k==='chic'){for(let c=0,N=3+(r()*2|0);c<N;c++){bend(sg*mix(.42,.62,r()),mix(R.rad[0]*1.05,R.rad[0]*1.4,r()));put(0,mix(2,8,r())/ST);sg=-sg}}
  else{bend(sg*mix(.55,1.05,r()),mix(R.rad[0]*1.6,R.rad[1],r()));put(0,mix(8,60,r()*r())/ST);sg=-sg}}
 let th=raw;for(let p=0;p<2;p++){const o=new Float32Array(n);for(let a=0;a<n;a++){let q=0;for(let b=-2;b<=2;b++)q+=th[clamp(a+b,0,n-1)];o[a]=q/5}th=o}
 const mono=!R.lac,lac=lm.slice();if(!mono)for(let p=0;p<2;p++){const o=lac.slice();for(let a=0;a<n;a++){let q=0;for(let b=-8;b<=8;b++)q+=o[clamp(a+b,0,n-1)];lac[a]=q/17}}
 const x=new Float32Array(n),y=new Float32Array(n),z=new Float32Array(n),k=new Float32Array(n),g=new Float32Array(n),xm=new Float32Array(n),zm=new Float32Array(n),ya=new Float32Array(n);
 for(let a=0;a<n;a++){const s=a*ST-PRE;k[a]=(th[Math.min(a+1,n-1)]-th[Math.max(a-1,0)])/(2*ST);
  g[a]=R.slope*(1+.45*Math.sin(s/97+R.seed)+.2*Math.sin(s/41))*(1-.75*smooth(R.len,R.len+90,s))*(1-.24*lac[a]);
  if(a){const m=(th[a]+th[a-1])/2;x[a]=x[a-1]+Math.sin(m)*ST;z[a]=z[a-1]-Math.cos(m)*ST;y[a]=y[a-1]-g[a]*ST}}
 if(mono)for(let a=0;a<n;a++){let q=0,c=0;for(let b=-160;b<=160;b+=8){q+=x[clamp(a+b,0,n-1)];c++}xm[a]=q/c}
 /* axe général de la descente : la route lissée sur plusieurs lacets, qui avance toujours vers l'aval */
 else for(let a=0;a<n;a++){const w=Math.min(150,a,n-1-a);let q=0,u=0,h=0,c=0;for(let b=-w;b<=w;b+=Math.max(1,w/25)){const j=Math.round(a+b);q+=x[j];u+=z[j];h+=y[j];c++}xm[a]=q/c;zm[a]=a?Math.min(u/c,zm[a-1]-.02):u/c;ya[a]=h/c}
 const ZA=mono?z:zm;
 const at=(A,s)=>{const f=clamp((s+PRE)/ST,0,n-1.001),a=f|0;return A[a]+(A[a+1]-A[a])*(f-a)};
 const t={n,x,y,z,th,k,g,len:R.len,at,mono,ax:mono?x:xm,lacet:s=>at(lac,s),
  side0:s=>{if(R.side)return R.side;const q=Math.sin(s/260+R.seed);return Math.sign(q)*smooth(0,.35,Math.abs(q))},
  /* côté aval, celui du muret. Dans les lacets : le bas de chaque ligne droite, puis l'extérieur du demi-tour */
  side(s){const q=at(lac,s);if(q<.5)return t.side0(s)*(1-smooth(0,.5,q));const h=at(th,s),a=Math.abs(h);return a>1.2?-Math.sign(h)*smooth(1.2,1.36,a):-Math.sign(at(k,s))*smooth(1.2,1.0,a)},
  pos(s,d,v){const q=at(th,s);return v.set(at(x,s)+Math.cos(q)*d,at(y,s),at(z,s)+Math.sin(q)*d)},
  fromZ(w){let a=0,b=n-1;while(b-a>1){const m=a+b>>1;ZA[m]>w?a=m:b=m}return(a+clamp((ZA[a]-w)/(ZA[a]-ZA[b]),0,1))*ST-PRE},
  /* point de la route le plus proche : balayage grossier puis affinage. Rend aussi une hauteur lissée entre deux lacets voisins */
  foot(X,Z){const s0=t.fromZ(Z),i0=(s0+PRE)/ST|0,a0=mono?Math.max(0,i0-84):0,a1=mono?Math.min(n-1,i0+84):n-1;let b=i0,bd=1e18,W=0,Y=0;for(let i=a0;i<=a1;i+=3){const dx=x[i]-X,dz=z[i]-Z,q=dx*dx+dz*dz;if(q<bd){bd=q;b=i}const w=1/((q+30)*(q+30)*(q+30));W+=w;Y+=w*y[i]}
   let s=b*ST-PRE;for(let q=0;q<4;q++){const a=at(th,s);s+=clamp((X-at(x,s))*Math.sin(a)-(Z-at(z,s))*Math.cos(a),-4,4)*.9}
   const a=at(th,s),d=(X-at(x,s))*Math.cos(a)+(Z-at(z,s))*Math.sin(a);return[s,d,s0,(X-at(x,s0))*Math.cos(at(th,s0)),Y/W]},
  far(X,Z){const s=t.fromZ(Z);return X-at(xm,s)},
  ground(X,Z){let h=t.raw(X,Z);for(const p of t.pads){const r=Math.hypot(X-p.x,Z-p.z);if(r<p.r1)h=mix(h,p.y,(1-smooth(p.r0,p.r1,r))*smooth(8.2,11,Math.abs(t.foot(X,Z)[1])))}return h},
  pads:[],/* terrains aplanis sous les maisons */
  raw(X,Z){if(R.sea)return t.rawS(X,Z);const out=Math.max(0,Z-z[0],z[n-1]-Z),D1=t.far(X,Z);if(out>0)return t.beyond(X,Z,D1,out);if(!mono)return t.rawL(X,Z,D1);const[s,d,s0,d0,ym]=Math.abs(D1)>330?[t.fromZ(Z),D1,t.fromZ(Z),D1,at(y,t.fromZ(Z))]:t.foot(X,Z),w=smooth(26,75,Math.abs(d)),w2=smooth(70,190,Math.abs(d)),D=mix(mix(d,d0,w),D1,w2),S=mix(s,s0,w),e=Math.abs(D)-7;
   const base=mix(mix(at(y,s),ym,smooth(9,17,Math.abs(d))),at(y,s0),w);if(e<0)return base-.5;
   const up=-Math.sign(D)*t.side(S)*.55+.05,far=95*(1-Math.exp(-e/95)),m=smooth(170,1700,Math.abs(D1));
   return base-.5*(1-smooth(0,2.4,e))+far*up+noise(X/38,Z/38)*7*smooth(4,60,e)+noise(X/11,Z/11)*.9*smooth(1.5,14,e)+(R.crag||0)*smooth(.10,.50,noise(X/47+3,Z/47))*(4.6+3.4*noise(X/8,Z/8)+2*Math.abs(noise(X/19,Z/19)))*smooth(15,36,e)*(1-w2*.5)+noise(X/3.7,Z/3.7)*.22*smooth(1.5,8,e)*(1-w2)+(m>0?m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.22):0)}};
  /* corniche : falaise et mer d'un côté, montagne de l'autre. Le niveau de la mer est juste sous le bout de la route */
  t.sea=y[n-1]-7;t.rawS=(X,Z)=>{const D1=t.far(X,Z),S0=t.fromZ(Z);let D=D1,S=S0,base=at(y,S0),w2=1;const out=Math.max(0,Z-z[0],z[n-1]-Z);if(Math.abs(D1)<330&&!out){const[s,d,s0,d0,ym]=t.foot(X,Z),w=smooth(26,75,Math.abs(d));w2=smooth(70,190,Math.abs(d));D=mix(mix(d,d0,w),D1,w2);S=mix(s,s0,w);base=mix(mix(at(y,s),ym,smooth(9,17,Math.abs(d))),at(y,s0),w)}
   const e=Math.abs(D)-7;if(e<0)return base-.5;const lip=.5*(1-smooth(0,2.4,e)),fine=noise(X/11,Z/11)*.9*smooth(1.5,14,e)+noise(X/3.7,Z/3.7)*.22*smooth(1.5,8,e)*(1-w2);
   if(D*R.side>0){const H=Math.max(5,base-t.sea),W=34+H*.40,q=smooth(3,W,e+noise(X/42,Z/42)*Math.min(16,H*.12)*smooth(4,20,e));/* la falaise tombe par ressauts */const st=q+.045*Math.sin(q*19)*smooth(0,.15,q)*(1-q),far=Math.abs(D1);
    return base-lip-(H+9)*st-Math.min(34,Math.max(0,e-W)*.12)+(noise(X/27,Z/27)*.6+noise(X/9,Z/9)*.25)*Math.min(H*.16,13)*smooth(5,26,e)*(1-smooth(W*.75,W*1.25,e))+fine+Math.max(0,noise(X/760+R.seed,Z/760+2)-.22)*(260+330*ridge(X/420,Z/420))*smooth(900,1500,far)}
   const m=smooth(150,1500,Math.abs(D1));return base-lip+95*(1-Math.exp(-e/95))*.66+noise(X/38,Z/38)*7*smooth(4,60,e)+fine+R.crag*smooth(.02,.42,noise(X/47+3,Z/47))*(5.6+3.8*noise(X/8,Z/8)+2.4*Math.abs(noise(X/19,Z/19)))*smooth(12,30,e)*(1-w2*.4)+m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.16)};
  /* relief d'une route à lacets : talus entre deux tronçons voisins, versant régulier autour */
  t.rawL=(X,Z,D1)=>{const S0=t.fromZ(Z),fa=e=>95*(1-Math.exp(-Math.max(0,e)/95)),m=smooth(170,1700,Math.abs(D1)),hill=m>0?m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.22):0,q0=at(lac,S0),s0=t.side0(S0),A1=Math.abs(D1),f1=mix(fa(A1-7),fa(A1-85),q0)*(-Math.sign(D1)*s0*.55+.05);
   let a=1e3,b=at(ya,S0),f=f1;if(A1<330){const[s,d,,,ym]=t.foot(X,Z);a=Math.abs(d);const w=smooth(26,75,a),q=at(lac,s);b=mix(mix(at(y,s),ym,smooth(7.6,12.6,a)),b,w);if(a<7)return b-.5;f=mix(mix(fa(a-7)*(-Math.sign(d)*t.side0(s)*.55+.05),0,smooth(0,.6,q)),f1,w)}
   const e=a-7,w2=smooth(70,190,a);return b-.5*(1-smooth(0,2.4,e))+f+noise(X/38,Z/38)*7*smooth(8,60,e)+noise(X/11,Z/11)*.9*smooth(1.5,14,e)+(R.crag||0)*smooth(.10,.50,noise(X/47+3,Z/47))*(4.6+3.4*noise(X/8,Z/8)+2*Math.abs(noise(X/19,Z/19)))*smooth(15,36,e)*(1-w2*.5)+noise(X/3.7,Z/3.7)*.22*smooth(1.5,8,e)*(1-w2)+hill};
 /* au-delà des deux bouts de la route, le relief se referme sans tranchée */
  t.beyond=(X,Z,D,out)=>{const S=t.fromZ(Z),a=Math.abs(D),e=Math.hypot(a,out),up=-Math.tanh(D/70)*t.side0(S)*.55+.05,m=smooth(170,1700,Math.hypot(a,out*.8));return at(y,S)-.5+95*(1-Math.exp(-Math.max(0,a-7)/95))*up+out*(Z>z[0]?.09:-.05)*Math.exp(-out/900)+noise(X/38,Z/38)*7*smooth(4,60,e)+m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.22)};
 return t}
