/* Tout le son est synthétisé : aucun fichier audio. */
let ac=null,out,sfx,ev,mus,verb,N={},buf,run=[],eng=[],step16=0,nextT=0,last={};
const cl=(x,a,b)=>Math.min(b,Math.max(a,x));let mute=false,music=true;
const noiseBuf=(sec,fn)=>{const n=ac.sampleRate*sec|0,b=ac.createBuffer(1,n,ac.sampleRate),a=b.getChannelData(0);fn(a,n);/* raccord sans clic */const f=2000;for(let i=0;i<f;i++){const k=i/f;a[i]=a[i]*k+a[n-f+i]*(1-k)}return b.length>f?(()=>{const c=ac.createBuffer(1,n-f,ac.sampleRate);c.getChannelData(0).set(a.subarray(0,n-f));return c})():b};
const node=(t,p={})=>{const n=ac['create'+t]();for(const k in p){if(n[k]?.setValueAtTime)n[k].value=p[k];else n[k]=p[k]}return n};
const chain=(...L)=>{for(let i=0;i<L.length-1;i++)L[i].connect(L[i+1]);return L[0]};
const loopN=(b,rate=1)=>{const s=node('BufferSource',{buffer:b,loop:true});s.playbackRate.value=rate;s.start(0,Math.random()*b.duration*.5);return s};
export const ready=()=>!!ac;
export function init(ctx){if(ac){ac.resume?.();return}try{ac=ctx||new(window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'})}catch{ac=null;return}
 out=node('Gain',{gain:mute?0:.9});const comp=node('DynamicsCompressor',{threshold:-14,knee:12,ratio:5,attack:.004,release:.18});chain(out,comp,ac.destination);sfx=node('Gain',{gain:1});mus=node('Gain',{gain:music?.62:0});sfx.connect(out);ev=node('Gain',{gain:2});ev.connect(out);mus.connect(out);
 /* réverbération de montagne */const ir=ac.createBuffer(2,ac.sampleRate*1.9,ac.sampleRate);for(let c=0;c<2;c++){const a=ir.getChannelData(c);for(let i=0;i<a.length;i++){const t=i/ac.sampleRate;a[i]=(Math.random()*2-1)*Math.exp(-t*3.6)*(t<.02?t/.02:1)}}verb=node('Gain',{gain:.30});chain(verb,node('Convolver',{buffer:ir}),out);
 buf={w:noiseBuf(3,(a,n)=>{for(let i=0;i<n;i++)a[i]=Math.random()*2-1}),
  /* bitume : grondement brun ponctué du passage des gravillons */r:noiseBuf(3,(a,n)=>{let b=0,g=0;for(let i=0;i<n;i++){b=b*.985+(Math.random()*2-1)*.17;if(Math.random()<.004)g=(Math.random()*2-1)*.9;g*=.93;a[i]=b*.75+g*.5}}),
  g:noiseBuf(2.5,(a,n)=>{let g=0;for(let i=0;i<n;i++){if(Math.random()<.02)g=(Math.random()*2-1);g*=.80;a[i]=g}})};
 const src=(b,F,to=sfx)=>{const s=loopN(b),g=node('Gain',{gain:0});chain(s,...F,g,to);return{s,F,g}};
 N.roll=src(buf.r,[node('BiquadFilter',{type:'lowpass',frequency:700,Q:.6}),node('BiquadFilter',{type:'highpass',frequency:125})]);
 N.hum=src(buf.r,[node('BiquadFilter',{type:'bandpass',frequency:240,Q:3.5})]);
 N.windL=src(buf.w,[node('BiquadFilter',{type:'bandpass',frequency:500,Q:.7}),node('StereoPanner',{pan:-.65})]);N.windR=src(buf.w,[node('BiquadFilter',{type:'bandpass',frequency:560,Q:.7}),node('StereoPanner',{pan:.65})]);
 N.skid=src(buf.w,[node('BiquadFilter',{type:'bandpass',frequency:1250,Q:5}),node('BiquadFilter',{type:'peaking',frequency:2300,Q:6,gain:12})]);
 N.grav=src(buf.g,[node('BiquadFilter',{type:'bandpass',frequency:1900,Q:.8})]);N.shoe=src(buf.w,[node('BiquadFilter',{type:'bandpass',frequency:2600,Q:1.1})]);
 N.scr=src(buf.g,[node('BiquadFilter',{type:'bandpass',frequency:950,Q:1.2})]);
 {const o=node('Oscillator',{type:'sawtooth',frequency:900}),f=node('BiquadFilter',{type:'bandpass',frequency:1500,Q:4}),g=node('Gain',{gain:0});chain(o,f,g,sfx);o.start();N.sq={s:o,F:[f],g}}
 for(let i=0;i<4;i++){const o=node('Oscillator',{type:'sawtooth',frequency:70}),o2=node('Oscillator',{type:'square',frequency:35}),f=node('BiquadFilter',{type:'lowpass',frequency:420,Q:1}),t=loopN(buf.r),tf=node('BiquadFilter',{type:'bandpass',frequency:780,Q:.6}),tg=node('Gain',{gain:1.5}),og=node('Gain',{gain:.30}),g=node('Gain',{gain:0}),p=node('StereoPanner');o.connect(og);o2.connect(og);chain(og,f,g);chain(t,tf,tg,g);chain(g,p,sfx);g.connect(verb);o.start();o2.start();eng.push({o,o2,t,f,g,p})}
 nextT=ac.currentTime+.1}
const to=(p,v,k=.07)=>p.setTargetAtTime(v,ac.currentTime,k);
export function setMute(m){mute=m;if(ac)to(out.gain,m?0:.9,.03)}
export function setMusic(m){music=m;if(ac)to(mus.gain,m?.62:0,.2)}
export const suspend=()=>ac?.suspend?.(),resume=()=>ac?.resume?.();
/* sons brefs */
const env=(g,t,a,d,v)=>{g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(v,.0002),t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d)};
function burst({f=800,q=1,type='bandpass',d=.15,v=.3,a=.003,pan=0,b='w',wet=0,at=0,f2}){if(!ac)return;const t=ac.currentTime+at,s=node('BufferSource',{buffer:buf[b]}),F=node('BiquadFilter',{type,Q:q,frequency:f}),g=node('Gain',{gain:0}),p=node('StereoPanner',{pan:cl(pan,-1,1)});if(f2)F.frequency.exponentialRampToValueAtTime(f2,t+d);env(g,t,a,d,v);chain(s,F,g,p,ev);if(wet){const w=node('Gain',{gain:wet});g.connect(w);w.connect(verb)}s.start(t,Math.random()*1.5);s.stop(t+a+d+.05)}
function tone({f=440,f2,type='sine',d=.2,v=.2,a=.004,pan=0,wet=0,at=0,lp=0,dst=ev}){if(!ac)return;const t=ac.currentTime+at,o=node('Oscillator',{type,frequency:f}),g=node('Gain',{gain:0}),p=node('StereoPanner',{pan:cl(pan,-1,1)});o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);env(g,t,a,d,v);if(lp)chain(o,node('BiquadFilter',{type:'lowpass',frequency:lp}),g,p,dst);else chain(o,g,p,dst);if(wet){const w=node('Gain',{gain:wet});g.connect(w);w.connect(verb)}o.start(t);o.stop(t+a+d+.05)}
/* souffle d'air d'une voiture frôlée : passe d'une oreille à l'autre */
export function whoosh(from,k=1,d=.55){if(!ac)return;const t=ac.currentTime,s=node('BufferSource',{buffer:buf.w}),F=node('BiquadFilter',{type:'bandpass',Q:1.1,frequency:500}),g=node('Gain',{gain:0}),p=node('StereoPanner',{pan:cl(from,-1,1)});F.frequency.setValueAtTime(420,t);F.frequency.exponentialRampToValueAtTime(1900,t+d*.38);F.frequency.exponentialRampToValueAtTime(260,t+d);p.pan.setValueAtTime(cl(from*.35,-1,1),t);p.pan.linearRampToValueAtTime(cl(from,-1,1),t+d*.5);env(g,t,d*.36,d*.62,.95*k);chain(s,F,g,p,ev);s.start(t,Math.random());s.stop(t+d+.1)}
/* départ d'élan : l'air se comprime puis file, avec une note qui monte */
export const boost=()=>{whoosh(0,1.1,.9);tone({f:110,f2:330,d:.45,v:.20,type:'sawtooth',lp:900,wet:.3});tone({f:220,f2:660,d:.4,v:.10,type:'triangle',wet:.5})};
export const ready_=()=>{tone({f:660,d:.12,type:'triangle',v:.09,wet:.4});tone({f:990,d:.2,type:'triangle',v:.09,at:.09,wet:.5})};
export const beep=(f,d=.12,type='triangle',v=.12)=>tone({f,d,type,v,wet:.4});
export const bonus=m=>{[0,4,7].forEach((k,i)=>tone({f:523*2**((k+Math.min(m,8))/12),d:.22,type:'triangle',v:.10,at:i*.055,wet:.5}))};
/* la glisse monte d'un niveau, puis se relâche */
export const charge=n=>{const f=[0,440,587,880][n];tone({f,f2:f*1.12,d:.16,type:'triangle',v:.09,wet:.4});if(n>2)tone({f:f*1.5,d:.22,type:'triangle',v:.07,at:.07,wet:.5})};
export const slip=n=>{whoosh(0,.45+.25*n,.45+.12*n);tone({f:120+30*n,f2:260+90*n,d:.20+.08*n,v:.07+.03*n,type:'sawtooth',lp:900,wet:.3})};
export const push=()=>{burst({f:420,d:.05,v:.35,q:.8});burst({f:2400,f2:1200,d:.26,v:.16,q:.7,a:.03,at:.03})};
export const land=()=>burst({f:300,d:.07,v:.25,q:1.5});
export function hit(kind,k,pan=0){if(!ac)return;const n=ac.currentTime;if(n-(last[kind]||-1)<(kind==='corps'?.10:.06))return;last[kind]=n;
 if(kind==='planche'){[1,1.48,2.21].forEach((r,i)=>tone({f:(310+Math.random()*50)*r,f2:270*r,d:.09-.02*i,v:.26*k/(i+1),type:'triangle',pan,wet:.4}));burst({f:2300,d:.05,v:.22*k,pan});burst({f:900,d:.10,v:.15*k,b:'g',pan})}
 else{tone({f:115,f2:48,d:.17,v:.55*k,pan});burst({f:520,d:.11,v:.42*k,q:.7,pan,wet:.25});burst({f:2600,d:.16,v:.12*k,b:'g',pan})}}
export function crash(kind){if(!ac)return;if(kind==='car'){burst({f:260,d:.28,v:.9,q:.5,wet:.6});tone({f:150,f2:52,d:.28,v:.6});[523,811,1290].forEach((f,i)=>tone({f,f2:f*.86,d:.30-.06*i,v:.10,type:'square',lp:2600,wet:.5}))}else if(kind==='wall'){burst({f:420,d:.22,v:.8,q:.6,wet:.5});burst({f:1700,d:.38,v:.35,b:'g'});tone({f:130,f2:50,d:.22,v:.5})}else{tone({f:125,f2:60,d:.2,v:.5});burst({f:700,d:.15,v:.35})}}
export function horn(pan=0,k=1,long=.55){if(!ac)return;const n=ac.currentTime;if(n-(last.horn||-9)<1.3)return;last.horn=n;for(const at of long>.5?[0]:[0,.24])for(const f of[392,494])tone({f,d:long>.5?long:.16,a:.015,v:.15*k,type:'sawtooth',lp:1900,pan,wet:.8,at})}
export function baa(pan=0,k=1,base=390){if(!ac)return;const t=ac.currentTime,d=.65+Math.random()*.5,o=node('Oscillator',{type:'sawtooth'}),l=node('Oscillator',{type:'sine',frequency:7.5+Math.random()*2.5}),lg=node('Gain',{gain:base*.045}),am=node('Gain',{gain:.7}),ag=node('Gain',{gain:.28}),g=node('Gain',{gain:0}),p=node('StereoPanner',{pan:cl(pan,-1,1)});o.frequency.setValueAtTime(base*.86,t);o.frequency.linearRampToValueAtTime(base*1.08,t+.12);o.frequency.linearRampToValueAtTime(base*.80,t+d);chain(l,lg,o.frequency);chain(l,ag,am.gain);const m=node('Gain',{gain:.8});for(const[f,q,v]of[[720,6,1],[1250,8,.7],[2700,7,.28]]){const F=node('BiquadFilter',{type:'bandpass',frequency:f,Q:q}),G=node('Gain',{gain:v});chain(o,F,G,m)}chain(m,am,g,p,ev);g.connect(verb);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.42*k,t+.05);g.gain.setValueAtTime(.42*k,t+d*.7);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.start(t);l.start(t);o.stop(t+d+.05);l.stop(t+d+.05)}
const bell=(pan,k)=>{const f=560+Math.random()*260;[1,2.32,3.9,5.3].forEach((r,i)=>tone({f:f*r,d:.7/(i+1),v:.045*k/(i+1),pan,wet:.9}))};
/* ambiance : cloches et oiseaux au col, cigales dans les lavandes, grillons la nuit */
let amb=0;function ambience(id,dt,v){amb-=dt;if(amb>0)return;const p=Math.random()*1.6-.8,k=cl(1-v/40,.3,1);if(id==='melezes'){amb=.5+Math.random()*1.5;if(Math.random()<.55)bell(p,k*.8);else for(let i=0,n=2+Math.random()*4;i<n;i++)tone({f:2700+Math.random()*1300,f2:3300+Math.random()*900,d:.07,v:.022*k,at:i*.11,pan:p,wet:.7})}
 else if(id==='lavandes'){amb=.62;for(let i=0;i<9;i++)burst({f:5200+Math.sin(i)*300,q:14,d:.028,v:.13*k,at:i*.066,pan:p*.8})}else{amb=.55+Math.random()*.5;for(let i=0;i<4;i++)tone({f:4350+p*150,d:.035,v:.022*k,at:i*.055,pan:p,wet:.4})}}
/* appelé à chaque image. s : état du jeu */
export function frame(dt,s){if(!ac)return;const on=s.on?1:0,v=s.on?s.v:0,x=cl(v/30,0,1.1),gr=s.off&&!s.air?1:0,rl=on*(s.air?0:1);
 to(N.roll.g.gain,rl*(.03+.17*x**1.15)*cl(v,0,1)*(1-.5*gr));to(N.roll.F[0].frequency,240+1700*x);to(N.roll.s.playbackRate,.55+.95*x);to(N.hum.g.gain,rl*.16*x*(1-gr));to(N.hum.F[0].frequency,130+330*x);
 const w=on*(s.tuck?.86:1.05)*(1-.55*(s.draft||0))*(1+.5*(s.boost||0))*.20*cl(x-.08,0,1)**1.7,gust=1+.25*Math.sin(s.t*1.7)+.15*Math.sin(s.t*4.3);to(N.windL.g.gain,w*gust);to(N.windR.g.gain,w*(2.05-gust));to(N.windL.F[0].frequency,330+1050*x);to(N.windR.F[0].frequency,370+1150*x);
 const k=rl*cl(Math.abs(s.slide),0,1)*cl(v/12,0,1);to(N.skid.g.gain,k*.42,.03);to(N.skid.F[0].frequency,820+38*v+130*Math.sin(s.t*19));to(N.sq.g.gain,k*k*.075,.04);to(N.sq.s.frequency,560+17*v+45*Math.sin(s.t*31)+30*Math.sin(s.t*47));
 to(N.grav.g.gain,rl*gr*.45*cl(v/14,0,1));to(N.shoe.g.gain,rl*(s.brake?.30:0)*cl(v/8,0,1),.04);to(N.scr.g.gain,on*(s.air?cl(s.scrape/14,0,1)*.62:0),.04);
 /* voitures : moteur et pneus, hauteur décalée par la vitesse relative */
 const C=(s.on?s.cars:[]).sort((a,b)=>a.dist-b.dist);eng.forEach((e,i)=>{const c=C[i];if(!c||c.dist>120){to(e.g.gain,0,.1);return}const dp=340/(340+cl(c.vr,-60,60)),f=(c.van?44:58)*(1+c.v/16)*dp;to(e.g.gain,.80*cl(1-c.dist/120,0,1)/(1+c.dist*.16),.05);to(e.p.pan,cl(c.pan,-1,1),.05);to(e.o.frequency,f*2,.04);to(e.o2.frequency,f,.04);to(e.t.playbackRate,(.7+c.v/20)*dp,.05);to(e.f.frequency,260+900*cl(1-c.dist/40,0,1),.08)});
 if(s.on)ambience(s.road,dt,v);if(music&&s.on)sequence(s.road,x);else nextT=ac.currentTime+.05}
/* ---- musique : une boucle par route, plus dense quand la vitesse monte ---- */
const SONG={melezes:{bpm:106,ch:[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]],arp:[0,2,1,3,2,1,3,2]},lavandes:{bpm:120,ch:[[50,57,62,66],[57,61,64,69],[59,62,66,71],[55,59,62,67]],arp:[0,1,2,3,1,2,3,2]},lune:{bpm:92,ch:[[52,59,64,67],[48,55,60,64],[57,60,64,69],[59,63,66,71]],arp:[3,2,1,2,0,1,2,1]}};
const hz=m=>440*2**((m-69)/12);
function sequence(id,x){const S=SONG[id],d=60/S.bpm/4,now=ac.currentTime;while(nextT<now+.14){const at=nextT-now,i=step16%16,bar=(step16>>4),c=S.ch[bar%4],q=(o)=>({...o,at:Math.max(0,at),dst:mus});
  if(i===0)for(const n of c.slice(1))for(const e of[-4,4])tone(q({f:hz(n)*2**(e/1200),type:'sawtooth',d:d*17,a:.25,v:.035,lp:500+900*x,pan:e/6}));
  if(i%2===0&&(x>.2||i%4===0)){const n=c[S.arp[(i>>1)%8]]+12+((bar%8>3&&i>9)?12:0);tone(q({f:hz(n),type:'triangle',d:.34,v:.13,lp:2600,pan:(i%4?.3:-.3),wet:.25}))}
  if([0,6,10].includes(i)||(x>.7&&i===14))tone(q({f:hz(c[0]-12-(c[0]>55?12:0)),type:'triangle',d:d*2.6,v:.34,lp:520}));
  if(bar>0&&(i===0||i===8||(x>.75&&i===11)))tone(q({f:130,f2:42,d:.16,v:.55}));
  if(bar>1&&(i===4||i===12))burstM(at,1700,.13,.20);if(bar>1&&x>.3&&i%(x>.65?1:2)===0)burstM(at,8200,.03,i%4===2?.11:.05);
  step16++;nextT+=d}}
function burstM(at,f,d,v){const t=ac.currentTime+Math.max(0,at),s=node('BufferSource',{buffer:buf.w}),F=node('BiquadFilter',{type:f>5000?'highpass':'bandpass',frequency:f,Q:.7}),g=node('Gain',{gain:0});env(g,t,.002,d,v);chain(s,F,g,mus);s.start(t,Math.random());s.stop(t+d+.05)}
export function song(){step16=0;if(ac)nextT=ac.currentTime+.1}
export function end(win){if(!ac)return;(win?[0,4,7,12,16]:[7,3,0,-5]).forEach((k,i)=>tone({f:hz(60+k),d:.5,type:'triangle',v:.16,at:i*(win?.12:.2),wet:.6,lp:3000}))}
