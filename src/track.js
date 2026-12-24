/* Géométrie de la route et du relief. s = distance le long de la route, d = écart latéral (droite > 0). */
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
export const rng=a=>()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
export const hash=(x,y)=>{let n=Math.imul(x,374761393)+Math.imul(y,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296};
export const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10);return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)*2-1};
const ridge=(x,z)=>{let a=1,s=0,w=1;for(let o=0;o<6;o++){let n=1-Math.abs(noise(x+o*17.3,z-o*9.1));n*=n;s+=n*a*w;w=clamp(n*1.5,0,1);a*=.5;const t=x*.8*2.03-z*.6*2.03;z=x*.6*2.03+z*.8*2.03;x=t}return s/1.6};
export const ST=2,PRE=120,POST=420;
export function makeTrack(R){
 const r=rng(R.seed),n=Math.ceil((R.len+PRE+POST)/ST),raw=new Float32Array(n);let h=0,i=0,sg=1;
 const put=(k,m)=>{for(let j=0;j<m&&i<n;j++,i++){h+=k*ST;raw[i]=h}};
 put(0,(PRE+70)/ST);
 while(i<n){const rad=mix(R.rad[0],R.rad[1],r()**1.3),goal=sg*mix(.45,1.02,r());put(Math.sign(goal-h)/rad,Math.abs(goal-h)*rad/ST);put(0,mix(8,75,r()*r())/ST);sg=-sg}
 let th=raw;for(let p=0;p<2;p++){const o=new Float32Array(n);for(let a=0;a<n;a++){let q=0;for(let b=-4;b<=4;b++)q+=th[clamp(a+b,0,n-1)];o[a]=q/9}th=o}
 const x=new Float32Array(n),y=new Float32Array(n),z=new Float32Array(n),k=new Float32Array(n),g=new Float32Array(n),xm=new Float32Array(n);
 for(let a=0;a<n;a++){const s=a*ST-PRE;k[a]=(th[Math.min(a+1,n-1)]-th[Math.max(a-1,0)])/(2*ST);
  g[a]=R.slope*(1+.45*Math.sin(s/97+R.seed)+.2*Math.sin(s/41))*(1-.75*smooth(R.len,R.len+90,s));
  if(a){const m=(th[a]+th[a-1])/2;x[a]=x[a-1]+Math.sin(m)*ST;z[a]=z[a-1]-Math.cos(m)*ST;y[a]=y[a-1]-g[a]*ST}}
 for(let a=0;a<n;a++){let q=0,c=0;for(let b=-160;b<=160;b+=8){q+=x[clamp(a+b,0,n-1)];c++}xm[a]=q/c}
 const at=(A,s)=>{const f=clamp((s+PRE)/ST,0,n-1.001),a=f|0;return A[a]+(A[a+1]-A[a])*(f-a)};
 const t={n,x,y,z,th,k,g,len:R.len,at,side:s=>{const q=Math.sin(s/260+R.seed);return Math.sign(q)*smooth(0,.35,Math.abs(q))},
  pos(s,d,v){const q=at(th,s);return v.set(at(x,s)+Math.cos(q)*d,at(y,s),at(z,s)+Math.sin(q)*d)},
  fromZ(w){let a=0,b=n-1;while(b-a>1){const m=a+b>>1;z[m]>w?a=m:b=m}return(a+clamp((z[a]-w)/(z[a]-z[b]),0,1))*ST-PRE},
  foot(X,Z){const s0=t.fromZ(Z);let s=s0;for(let q=0;q<6;q++){const a=at(th,s);s+=.8*clamp((X-at(x,s))*Math.sin(a)-(Z-at(z,s))*Math.cos(a),-25,25)}
   const a=at(th,s),d=(X-at(x,s))*Math.cos(a)+(Z-at(z,s))*Math.sin(a);return[s,d,s0,(X-at(x,s0))*Math.cos(at(th,s0))]},
  far(X,Z){const s=t.fromZ(Z);return X-at(xm,s)},
  ground(X,Z){let h=t.raw(X,Z);for(const p of t.pads){const r=Math.hypot(X-p.x,Z-p.z);if(r<p.r1)h=mix(h,p.y,(1-smooth(p.r0,p.r1,r))*smooth(8.2,11,Math.abs(t.foot(X,Z)[1])))}return h},
  pads:[],/* terrains aplanis sous les maisons */
  raw(X,Z){const out=Math.max(0,Z-z[0],z[n-1]-Z),D1=t.far(X,Z);if(out>0)return t.beyond(X,Z,D1,out);const[s,d,s0,d0]=t.foot(X,Z),w=smooth(22,65,Math.abs(d0)),w2=smooth(70,190,Math.abs(d0)),D=mix(mix(d,d0,w),D1,w2),S=mix(s,s0,w),e=Math.abs(D)-7;
   const base=mix(at(y,s),at(y,s0),w);if(e<0)return base-.5;
   const up=-Math.sign(D)*t.side(S)*.55+.05,far=95*(1-Math.exp(-e/95)),m=smooth(170,1700,Math.abs(D1));
   return base-.5*(1-smooth(0,2.4,e))+far*up+noise(X/38,Z/38)*7*smooth(4,60,e)+noise(X/11,Z/11)*.9*smooth(1.5,14,e)+noise(X/3.7,Z/3.7)*.22*smooth(1.5,8,e)*(1-w2)+(m>0?m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.22):0)}};
  /* au-delà des deux bouts de la route, le relief se referme sans tranchée */
  t.beyond=(X,Z,D,out)=>{const S=t.fromZ(Z),a=Math.abs(D),e=Math.hypot(a,out),up=-Math.tanh(D/70)*t.side(S)*.55+.05,m=smooth(170,1700,Math.hypot(a,out*.8));return at(y,S)-.5+95*(1-Math.exp(-Math.max(0,a-7)/95))*up+out*(Z>z[0]?.09:-.05)*Math.exp(-out/900)+noise(X/38,Z/38)*7*smooth(4,60,e)+m*(ridge(X/1500+R.seed,Z/1500)*R.peak-R.peak*.22)};
 return t}
