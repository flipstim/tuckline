import * as T from 'three';
import * as gfx from './gfx.js';
import * as snd from './sound.js';
import {Fall} from './fall.js';
import {tr,setLang,getLang} from './text.js';
import {clamp,mix,smooth,rng,makeTrack,ST,PRE} from './track.js';
const {scene,cam}=gfx;
const $=i=>document.getElementById(i);
const store={get(k,d){try{return JSON.parse(localStorage.getItem('devale.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('devale.'+k,JSON.stringify(v))}catch{}}};
setLang(store.get('lang',/^fr/i.test(navigator.language||'fr')?'fr':'en'));
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,HALF=5.2,EDGE=6.1,tv=new T.Vector3;

/* ---- Les trois routes. look : couleurs en lumière linéaire (1 = blanc diffus) ---- */
const ROADS=[
 {id:'melezes',name:'Col des Mélèzes',sub:'Automne, virages larges',no:'D 117',seed:11,len:2600,rad:[62,125],slope:.1,peak:900,sun:[-.62,.42,-.62],houses:['chalet','chalet','grange'],trees:['larch','larch','larch','larch','fir','aspen'],step:1.05,gap:-.32,tufts:['t_dry','t_dry','t_grass'],tuftC:[[1.05,.88,.62],[1,1,1]],
  look:{zen:[.10,.23,.50],hor:[.62,.70,.80],sun:[3.4,2.3,1.25],light:[7.6,5.7,3.7],cloud:[1.25,1.12,.98],shade:[.36,.40,.48],bounce:[.16,.13,.08],cov:.53,fog:[.50,.56,.64],fogS:[1.25,.92,.60],dens:.00046,ex:1.2,gA:[.235,.170,.062],gB:[.150,.140,.048],gD:[.20,.145,.095],gR:[.92,.90,.88],gF:[.30,.165,.040],snow:260}},
 {id:'lavandes',name:'Côte des Lavandes',sub:'Plein été, rapide',no:'D 943',seed:29,len:3000,rad:[80,160],slope:.115,peak:560,sun:[.55,.62,-.45],houses:['mas','mas','grange'],trees:['olive','olive','oak','cypress'],step:3.2,gap:-.15,lav:true,tufts:['t_dry','t_grass'],tuftC:[[1.2,1.08,.8],[1.15,1.05,1.25]],
  look:{zen:[.07,.21,.56],hor:[.55,.70,.88],sun:[3,2.6,2.0],light:[7.6,6.8,5.5],cloud:[1.35,1.33,1.28],shade:[.48,.53,.62],bounce:[.24,.21,.15],cov:.60,fog:[.52,.64,.78],fogS:[1.05,.98,.86],dens:.00036,ex:1.12,gA:[.31,.250,.125],gB:[.190,.185,.080],gD:[.40,.31,.205],gR:[1.25,1.20,1.10],gF:[.075,.095,.040],snow:9e4}},
 {id:'lune',name:'Lacets de la Lune',sub:'De nuit, épingles serrées',no:'D 1000',seed:52,len:2400,rad:[44,85],slope:.095,night:true,peak:1000,sun:[.34,.46,-.80],houses:['chalet','grange'],trees:['fir'],step:1.0,gap:-.35,tufts:['t_grass','t_dry'],tuftC:[[.75,.85,.85],[1,1,1]],
  look:{zen:[.016,.032,.078],hor:[.075,.120,.210],sun:[.24,.30,.42],light:[1.5,1.9,2.7],cloud:[.085,.105,.150],shade:[.016,.022,.038],bounce:[.030,.038,.052],cov:.55,fog:[.040,.064,.115],fogS:[.095,.125,.185],dens:.00075,ex:2.0,gA:[.100,.130,.060],gB:[.070,.100,.050],gD:[.15,.125,.10],gR:[.85,.85,.88],gF:[.030,.050,.035],snow:140}}];
const WHO=[{name:'Hugo',kind:'hugo',past:'Hugo doublé'},{name:'Léna',kind:'lena',past:'Léna doublée'}];let pers=store.get('perso',0)?1:0,duo=[];
/* tu prends l'un, l'autre devient ton adversaire */
const cast=()=>{me=duo[pers];foe=duo[1-pers];me.dye(false);foe.dye(true);for(const b of document.querySelectorAll('#who button'))b.setAttribute('aria-pressed',+b.dataset.w===pers);$('rival').textContent=WHO[1-pers].name};
let trk,R,sheep=[],me,foe,cars=[],tier=store.get('tier',matchMedia('(pointer:coarse)').matches||innerWidth<700?'legere':'haute');
function build(r){R=r;trk=gfx.build(r);for(const q of sheep)scene.remove(q.o);sheep=[];const g=rng(R.seed+70);
 for(let s=430;s<R.len-150;s+=mix(420,650,g())){const sg=g()<.5?-1:1;for(let j=0;j<4;j++){const o=gfx.makeSheep(sheep.length),q={s:s+g()*7,d:sg*mix(.9,5.6,(j+g()*.6)/3.6),o,ph:g()*9};trk.pos(q.s,q.d,o.position);o.position.y+=.03;o.rotation.y=g()*6;o.scale.setScalar(mix(.9,1.08,g()));scene.add(o);sheep.push(q)}}}
/* laisse le navigateur afficher le message avant le calcul du relief */
function load(r){$('wait').hidden=false;requestAnimationFrame(()=>setTimeout(()=>{build(r);reset();$('wait').hidden=true},30))}

/* ---- Difficulté : adversaire, circulation, aide en virage, tolérance aux chocs ---- */
const DIFF=[{rival:.74,cars:3,every:1.8,hold:.85,wall:6.2,box:.98},{rival:.90,cars:5,every:1,hold:.55,wall:4.5,box:1.15},{rival:1.04,cars:7,every:.62,hold:.40,wall:3.6,box:1.2}];
let diff=clamp(store.get('diff',1),0,2),mute=store.get('mute',false),music=store.get('music',true);
const best=id=>'best.'+id+(diff===1?'':'.'+diff);snd.setMute(mute);snd.setMusic(music);const beep=snd.beep;

/* ---- Partie ---- */
let mode='load',view=store.get('view',0),traffic=store.get('traffic',true),sel=clamp(store.get('road',0),0,2),G,shake=0,near=0;
const K={},held=c=>!!K[c],inp=()=>({x:(held('ArrowRight')||held('KeyD')?1:0)-(held('ArrowLeft')||held('KeyA')?1:0),tuck:held('ArrowUp')||held('KeyW'),brake:held('ArrowDown')||held('KeyS'),slide:held('Space')});
function reset(){G={s:1.4,d:1.7,v:0,vd:0,psi:0,lean:0,lv:0,beta:0,bv:0,st:0,push:0,t:0,cd:2.4,pts:0,mult:1,mt:0,fall:0,safe:0,slide:0,sp:0,sdir:1,crashes:0,top:0,near:0,ahead:null,done:false,ft:0,up:0,fo:null,f:{s:3,d:-1.1,v:0,sl:0,t:0,vd:0,psi:0,lean:0,lv:0,beta:0,bv:0,push:0}};cars.forEach(c=>{c.on=false;c.o.visible=false});gfx.clearFx();camS=null}
function pop(a,b){const p=$('pop');p.textContent=a;if(b){const s=document.createElement('small');s.textContent=b;p.append(s)}p.classList.remove('on');void p.offsetWidth;p.classList.add('on')}
function gain(n,a){const g=Math.round(n*G.mult);G.pts+=g;G.mult=Math.min(8,G.mult+1);G.mt=7;pop(a,'+'+g);snd.bonus(G.mult)}
/* chute : k décrit le choc (vitesse gardée, élan vertical, bascule, écart) */
function crash(w,kind,k){if(G.fall||G.safe>0)return;G.crashes++;G.mult=1;G.sp=0;G.slide=0;G.push=0;shake=calm?0:.7;pop(w);snd.crash(kind);G.fall=1;G.ft=0;
 if(!me.seg)me.pose(.016,{crouch:.25,lean:0,speed:G.v});
 G.fo=new Fall(me,{vs:G.v*Math.cos(G.psi),vx:G.vd,side:0,up:2,pitch:2,stop:.5,yaw:-G.beta,psi:G.psi,...k,onHit(t,f,p){snd.hit(t,f,clamp(p.x*.3,-1,1));if(f>.25){trk.pos(G.s-p.z,G.d+p.x,tv);tv.y+=.15;gfx.puff(tv)}}});G.psi=G.lean=G.lv=G.beta=G.bv=G.st=0}
function spawn(){const L=cars.filter(c=>c.on),c=cars.find(c=>!c.on);if(!c||L.length>=DIFF[diff].cars)return;const up=Math.random()<.6,s=G.s+mix(170,330,Math.random());if(s>trk.len-60||L.some(o=>Math.abs(o.s-s)<55))return;Object.assign(c,{on:true,s,d:up?-2.7:2.7,v:up?-mix(9,13,Math.random()):mix(6,9,Math.random()),up,passed:false,hit:false,v0:null});c.o.visible=true;c.r=0}
const GE=14; /* pesanteur un peu forcée : les virages restent tenables au clavier */
/* ressort amorti : w = vivacité, z = amorti (moins de 1 : léger dépassement, comme un corps) */
const spring=(o,p,q,to,w,z,dt)=>{o[q]+=(w*w*(to-o[p])-2*z*w*o[q])*dt;o[p]+=o[q]*dt};
function step(dt){
 const I=inp(),k=trk.at(trk.k,G.s),gr=trk.at(trk.g,G.s);
 if(G.cd>0){const a=Math.ceil(G.cd/.8);G.cd-=dt;const b=Math.ceil(G.cd/.8);if(b<a){b>0?(pop(String(b)),beep(330,.12)):(pop(tr('Dévale !')),beep(660,.3))}if(G.cd>0)return;G.v=1.6;G.push=.82*3;G.f.v=1.9;G.f.push=.82*3+.3}
 if(!G.done)G.t+=dt;G.safe-=dt;
 if(G.fall>0){G.ft+=dt;
  if(G.fall===1){const r=G.fo.step(dt,[-6.55-G.d,6.55-G.d]);G.d+=r[0];G.s+=r[1];G.v=Math.max(0,r[3]);G.vd=r[2];if((G.fo.still>.3&&G.ft>1)||G.ft>3.4){me.rag(G.fo);me.snap();G.fall=.5;G.up=1.15}}
  else{/* il se relève et reprend sa planche */G.v*=Math.exp(-6*dt);G.up-=dt;G.d+=(clamp(G.d,-3.4,3.4)-G.d)*(1-Math.exp(-3*dt));if(G.up<=0){G.fall=0;G.fo=null;G.v=2.5;G.push=.82*2;G.vd=0;G.safe=2.6;snd.land()}}}
 else{
  /* Le corps s'incline, l'inclinaison braque les trucks, la planche tourne. Rien ne pousse la planche de côté.
     psi : cap par rapport à la route ; lean : inclinaison ; beta : angle de dérapage de la planche. */
  const off=Math.abs(G.d)>HALF,sl=I.slide&&G.v>6&&!G.done;if(sl&&!G.slide)G.sdir=I.x||Math.sign(k)||1;G.slide=sl?1:0;
  G.st+=clamp(I.x-G.st,-7.5*dt,7.5*dt);
  spring(G,'beta','bv',sl?G.sdir*1.25:0,sl?11:8.5,sl?.8:.62,dt);const sb=Math.abs(Math.sin(G.beta));
  const top=mix(I.tuck?.43:.63,.76,sb),hold=Math.atan(k*G.v*G.v/GE)*DIFF[diff].hold,back=-G.psi*clamp(G.v/9,.5,2.2)*(1-.75*Math.abs(G.st));
  const wob=G.v>27&&I.tuck?Math.sin(G.t*21)*(G.v-27)*.006:0;
  spring(G,'lean','lv',clamp(G.st*top+hold+back,-top,top)+wob,I.tuck?8.5:11,.8,dt);
  /* rayon : équilibre de l'inclinaison à haute vitesse, butée des trucks à basse vitesse */
  const turn=clamp(Math.tan(G.lean)*GE/Math.max(G.v*G.v,1),-Math.abs(Math.sin(G.lean))*.24,Math.abs(Math.sin(G.lean))*.24),vs=G.v*Math.cos(G.psi)/Math.max(.5,1-k*G.d);
  G.psi=clamp(G.psi+(G.v*turn-k*vs)*dt,-.9,.9);G.s+=vs*dt;G.vd=G.v*Math.sin(G.psi);G.d+=G.vd*dt;
  /* poussée au pied au départ et quand la planche s'essouffle */
  if(G.push>0){const u=1-(G.push/.82)%1;G.push-=dt;if(u>.15&&u<.6){if(!G.pu)snd.push();G.pu=1;G.v+=5.4*dt}else G.pu=0}else if(G.v<4.6&&!G.done&&!I.brake&&!sl)G.push=.82;
  let a=9.81*gr*2.3-(I.tuck?.0031:.0075)*G.v*G.v-.12-6.6*sb-Math.abs(turn)*G.v*G.v*.022;if(I.brake)a-=4.6;if(off)a-=7;if(G.done)a-=6;G.v=Math.max(G.done?0:1.2,G.v+a*dt);
  if(Math.abs(G.d)>EDGE){const q=Math.sign(G.d);if(Math.abs(G.vd)>DIFF[diff].wall&&G.v>12)crash(tr('Dans le décor !'),'wall',{vs:G.v*.82,vx:-q*Math.min(2.4,Math.abs(G.vd)*.4),side:q*2.6,up:.9,pitch:1.6,stop:.45});else if(G.vd*q>0){G.v*=.94;G.psi=-q*.05;G.lean*=.3;G.lv=0;shake=calm?0:.15}G.d=q*EDGE}
  if(!G.done){G.pts+=G.v*dt*(I.tuck?1.6:.6)*(G.v>16?1:0);
   if(sl){G.sp+=dt*G.v*(Math.abs(k)>.006?6:2)}else if(G.sp>90){gain(G.sp,tr(G.sp>260?'Énorme glisse !':'Belle glisse'));G.sp=0}else G.sp=0}
  if(sl){if((G.sm=(G.sm||0)+dt)>.028){G.sm=0;trk.pos(G.s,G.d,tv);tv.x+=Math.random()*.7-.35;tv.z+=Math.random()*.7-.35;tv.y+=.12;gfx.puff(tv)}
   if((G.mk=(G.mk||0)+G.v*dt)>.3){const c=Math.cos(G.beta),z=Math.sin(G.beta);if(Math.abs(z)>.3)for(const q of[-.325,.325])for(const e of[-.1,.1])gfx.mark(G.s+q*c-e*z,G.d+q*z+e*c,G.mk*1.12,G.psi);G.mk=0}}
 }
 G.top=Math.max(G.top,G.v);if((G.mt-=dt)<0&&G.mult>1){G.mult--;G.mt=2}
 /* l'adversaire freine pour les virages et reste à portée */
 const f=G.f;let kk=0;for(let q=0;q<40;q+=8)kk=Math.max(kk,Math.abs(trk.at(trk.k,f.s+q)));const gap=f.s-G.s,want=Math.min(25.5,Math.sqrt(5.9/Math.max(kk,.004)))*clamp(.90-gap/150,.58,1.04)*DIFF[diff].rival,fk=trk.at(trk.k,f.s);
 f.sl=f.v>want+1.2&&Math.abs(fk)>.007?1:0;f.v+=clamp(want-f.v,-6,1.75)*dt;if(f.s>trk.len+45)f.v=Math.max(0,f.v-9*dt);f.s+=f.v*dt;let fd=clamp(fk*170,-3.2,3.2);
 for(const o of[...cars.filter(c=>c.on),...sheep])if(o.s>f.s-3&&o.s<f.s+30&&Math.abs(o.d-fd)<2.3)fd=clamp(o.d+(o.d>0?-3.2:3.2),-4.6,4.6);spring(f,'d','vd',fd,1.7,1,dt);{const q=clamp(Math.atan2(f.vd,Math.max(f.v,6)),-.3,.3),w=(q-f.psi)/dt;f.psi+=(q-f.psi)*Math.min(1,dt*9);f.pw=(f.pw||0)+(clamp(w,-2,2)*.02-(f.pw||0))*Math.min(1,dt*6);spring(f,'lean','lv',clamp(Math.atan(fk*f.v*f.v/GE)+f.pw*3,-.62,.62),7,.8,dt);spring(f,'beta','bv',f.sl?Math.sign(fk||1)*1.2:0,f.sl?10:8,.7,dt)}if(f.push>0){const u=1-(f.push/.82)%1;f.push-=dt;if(u>.15&&u<.6)f.v+=4.2*dt}if(!f.t&&f.s>=trk.len)f.t=G.t;
 const ah=G.s>f.s;if(G.ahead!==null&&ah!==G.ahead&&!G.done&&G.t>3){if(ah)gain(400,tr(WHO[1-pers].past));else pop(tr('% te double',WHO[1-pers].name))}G.ahead=ah;
 /* voitures et moutons */
 if(traffic&&!G.done&&(near-=dt)<0){near=mix(.9,2.4,Math.random())*DIFF[diff].every;spawn()}
 for(const c of cars)if(c.on){const ds=c.s-G.s,dd=Math.abs(c.d-G.d);c.v0??=c.v;/* les voitures freinent devant un skateur au sol */const stop=G.fall&&Math.abs(ds)<42&&dd<2.6&&(c.up?ds>1.5:ds<-1.5)&&!c.hit;c.v+=clamp((stop?0:c.v0)-c.v,-(stop?11:3)*dt,(stop?11:3)*dt);c.s+=c.v*dt;if(stop||(c.up&&ds>0&&ds<34&&dd<1.7&&!G.fall&&!G.done))snd.horn(clamp((c.d-G.d)*.2,-1,1),.9,stop?.3:.6);
  if(Math.abs(ds)<2.5&&dd<DIFF[diff].box&&!G.fall&&G.safe<=0){c.hit=true;crash(tr(c.up?'Klaxon !':'Pare-chocs !'),'car',c.up?{vs:G.v*.12-1.5,up:2.3,pitch:-2.4,side:Math.sign(G.d-c.d||1)*3,stop:.2}:{vs:Math.abs(c.v)+1.2,up:1.9,pitch:3.8,side:Math.sign(G.d-c.d||1)*1.6,stop:.55})}if(!c.passed&&ds<-.5){c.passed=true;if(dd<2.3&&!G.fall&&!G.done&&G.safe<=0){G.near++;gain(150,tr('Ras la portière'))}}if(ds<-40||c.s>trk.len+300){c.on=false;c.o.visible=false}}
 for(const q of sheep)if(Math.abs(q.s-G.s)<.9&&Math.abs(q.d-G.d)<.72&&!G.fall&&G.safe<=0){snd.baa(0,1.2,430);crash(tr('Bêêê !'),'sheep',{vs:G.v*.86,up:1.1,pitch:3.8,stop:.7})}
 if((G.bt=(G.bt??1)-dt)<0){G.bt=.7+Math.random()*1.6;const q=sheep.filter(q=>q.s-G.s>-12&&q.s-G.s<65);if(q.length){const o=q[Math.random()*q.length|0];snd.baa(clamp((o.d-G.d)*.15,-1,1),.8/(1+Math.abs(o.s-G.s)*.045),330+o.ph*16)}}
 if(!G.done&&G.s>=trk.len){G.done=true;G.win=!f.t;finish()}
}
function finish(){const b=store.get(best(R.id),null),rec=!b||G.t<b.t;store.set(best(R.id),{t:rec?G.t:b.t,p:Math.max(b?.p||0,Math.round(G.pts))});const id=G;snd.end(G.win);
 setTimeout(()=>{if(G!==id||mode!=='play')return;setMode('end');$('eh').textContent=tr(G.win?'Tu as battu % !':'% gagne',WHO[1-pers].name);
 $('stats').replaceChildren(...[[fmt(G.t),rec?tr('nouveau record'):tr('record %',fmt(b.t))],[Math.round(G.pts).toLocaleString(getLang()),tr('points')],[Math.round(G.top*3.6)+' km/h',tr('vitesse max')],[G.near,tr('voitures frôlées')],[G.crashes,tr(G.crashes===1?'chute':'chutes')]].map(([x,y])=>{const d=document.createElement('div'),e=document.createElement('b');e.textContent=x;d.append(e,y);return d}));$('e1').focus()},1800)}
const fmt=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');

/* ---- Image ---- */
let camS=null,camP=0,camV=0,camF=0,menuT=0;const cp=new T.Vector3,look=new T.Vector3,look2=new T.Vector3;
function draw(dt){
 const I=mode==='play'?inp():{x:0},still=mode==='menu'||mode==='load',wait=still||G.cd>0,k=trk.at(trk.k,G.s);
 me.pose(dt,{crouch:wait?.12:G.done?0:I.tuck?1:.25,beta:G.beta,lean:G.lean,speed:G.v,look:clamp(G.psi*-.6+trk.at(trk.k,G.s+14)*22,-.7,.7),push:G.push,brake:I.brake&&G.v>1.5&&!G.done?1:0,rough:Math.abs(G.d)>HALF?1:0,air:G.done&&G.win?1:0});if(G.fall===1)me.rag(G.fo);else if(G.fall)me.rise(1-G.up/1.15);still?me.place(trk,G.f.s,G.f.d,0):me.place(trk,G.s,G.d,G.psi);me.g.visible=!(view===1&&!still&&!G.fall)&&!(G.safe>0&&G.t*9%1<.3);
 const f=G.f,fk=trk.at(trk.k,f.s);foe.pose(dt,{crouch:wait?.05:f.sl?.3:.9,beta:f.beta,lean:wait?0:f.lean,speed:f.v,look:clamp(trk.at(trk.k,f.s+14)*22,-.7,.7),push:f.push,fall:0});still?foe.place(trk,G.s,G.d,0):foe.place(trk,f.s,f.d,f.psi);foe.g.visible=Math.abs(f.s-G.s)<260;for(const c of cars)if(c.on)for(const w of c.o.userData.w)w.visible=Math.abs(c.s-G.s)<70;
 for(const c of cars)if(c.on){trk.pos(c.s,c.d,c.o.position);c.o.position.y+=.01;c.o.rotation.y=-trk.at(trk.th,c.s)+(c.up?Math.PI:0);c.o.rotation.x=Math.atan(trk.at(trk.g,c.s))*(c.up?1:-1);c.r=(c.r||0)-Math.abs(c.v)*dt/c.o.userData.R;for(const w of c.o.userData.w)w.rotation.x=c.r}
 for(const q of sheep){const x=Math.abs(q.s-G.s);q.o.visible=x<300;if(x<60){q.o.rotation.z=Math.sin(menuT*.9+q.ph)*.012;gfx.dispDist(q.o,x)}else gfx.dispDist(q.o,99)}
 menuT+=dt;const e=1-Math.exp(-dt*7);let fov=55;if(!still&&cam.view?.enabled)cam.clearViewOffset();
 if(still){const a=calm?0:Math.sin(menuT*.16)*.5;trk.pos(7.6,-.1+a,cp);cp.y+=.95;trk.pos(2,.35,look);look.y+=1.12;cam.position.copy(cp);cam.lookAt(look);const w=innerWidth,h=innerHeight;fov=w<h?68:42;w>720?cam.setViewOffset(w,h,-w*.13,0,w,h):cam.setViewOffset(w,h,0,h*.13,w,h)}
 else if(view===1&&!G.fall){trk.pos(G.s+.1,G.d,cp);cp.y+=I.tuck?1.05:1.5;trk.pos(G.s+14,G.d+Math.tan(G.psi)*9,look);look.y+=.9;cam.position.copy(cp);look2.lerp(look,Math.min(1,e*1.6));cam.lookAt(look2);cam.rotateZ(-G.lean*.30);fov=66+G.v*.45}
 else{if(camS===null){camS=G.d;camP=0;camV=G.v}/* la caméra a de la masse : elle traîne derrière le cap et l'accélération */camS+=(G.d-camS)*(1-Math.exp(-dt*5));camP+=(G.psi-camP)*(1-Math.exp(-dt*3.2));camV+=(G.v-camV)*(1-Math.exp(-dt*1.6));camF+=((G.fall?1.1:0)-camF)*(1-Math.exp(-dt*2.5));const back=clamp(3.9+G.v*.03+(G.v-camV)*.22,3.1,5.6)+camF;trk.pos(G.s-back,clamp(camS-Math.sin(camP)*back*.75,-6,6),cp);cp.y+=1.62-(I.tuck?.30:0);trk.pos(G.s+8,camS*.86+Math.sin(camP)*5.5,look);look.y+=.75;cam.position.copy(cp);cam.position.y=Math.max(cp.y,0-1e9);look2.copy(look);cam.lookAt(look);cam.rotateZ(calm?0:-G.lean*.13);fov=calm?56:50+G.v*.62;
  if(!calm&&G.v>14){const q=(G.v-14)*.00035;cam.rotateX(Math.sin(menuT*41)*q);cam.rotateY(Math.sin(menuT*33)*q)}}
 if(shake>0){shake-=dt*1.4;cam.position.x+=(Math.random()-.5)*shake*.4;cam.position.y+=(Math.random()-.5)*shake*.4}
 if(innerWidth<innerHeight&&!still)fov+=16;if(Math.abs(cam.fov-fov)>.05){cam.fov+=(fov-cam.fov)*(still?1:e);cam.updateProjectionMatrix()}
 snd.frame(dt,{on:mode==='play'||mode==='end',t:menuT,v:G.v,tuck:I.tuck,slide:Math.sin(G.beta),off:Math.abs(G.d)>HALF,brake:I.brake&&G.v>1.5,air:G.fall===1,scrape:G.fo&&G.fo.p.pel.y<.35?G.fo.speed:0,road:R.id,cars:cars.filter(c=>c.on).map(c=>{const ds=c.s-G.s,dist=Math.hypot(ds,c.d-G.d);return{dist,pan:(c.d-G.d)/(dist*.35+1.5),vr:Math.sign(ds)*(c.v-G.v),v:Math.abs(c.v),van:c.o.userData.van}})});
 gfx.render(dt,G.s,G.d,calm||still?0:G.v)}
const mapc=$('map').getContext('2d');let hudN=0;
function hud(){if(hudN++%3)return;$('kmh').textContent=Math.round(G.v*3.6);$('pts').textContent=Math.round(G.pts).toLocaleString(getLang());$('mult').textContent=G.mult>1?'×'+G.mult:'';$('clk').textContent=fmt(G.t);const q=G.s-G.f.s;$('gap').textContent=G.done?'':`${WHO[1-pers].name} ${tr(q>0?'% m derrière':'% m devant',Math.round(Math.abs(q)))}`;$('km').textContent=G.s<trk.len?((trk.len-G.s)/1000).toLocaleString(getLang(),{minimumFractionDigits:1,maximumFractionDigits:1})+' km':R.no;
 const x=mapc;x.clearRect(0,0,240,320);x.save();x.translate(120,262);const th=trk.at(trk.th,G.s+20);x.rotate(-th);const X=trk.at(trk.x,G.s),Z=trk.at(trk.z,G.s),z=.92,pt=(s,d=0)=>{trk.pos(s,d,tv);return[(tv.x-X)*z,(tv.z-Z)*z]};
 for(const[w,c]of[[17,'#12202a99'],[9,'#fffaf0']]){x.beginPath();for(let s=G.s-40;s<G.s+270;s+=8)x.lineTo(...pt(Math.min(s,trk.len)));x.lineWidth=w;x.strokeStyle=c;x.lineCap=x.lineJoin='round';x.stroke()}
 const dot=(s,d,c,r)=>{if(s<G.s-45||s>G.s+270)return;x.beginPath();x.arc(...pt(s,d*2),r,0,7);x.fillStyle=c;x.fill();x.lineWidth=2;x.strokeStyle='#12202a';x.stroke()};
 for(const c of cars)if(c.on)dot(c.s,c.d,'#d8342b',7);for(const q of sheep)dot(q.s,q.d,'#fff',4);dot(G.f.s,G.f.d,'#2f7fb0',9);dot(G.s,G.d,'#ffc928',11);x.restore()}
let last=0,slow=0,acc=0;
function loop(t){requestAnimationFrame(loop);const real=(t-last)/1000||0;last=t;if(mode==='pause'||mode==='load'||window.devaleTest)return;const dt=Math.min(real,.1);
 if(mode==='play'||mode==='end'){/* bref ralenti au moment du choc */acc+=dt*(G.fall===1&&G.ft<.32&&!calm?.38:1);while(acc>=1/120){step(1/120);acc-=1/120}hud()}draw(dt);
 /* si la machine peine : d'abord la définition, puis la qualité */
 slow=real>.027&&real<.4?slow+1:Math.max(0,slow-1);if(slow>45){slow=-60;if(!gfx.lower()&&tier==='haute'&&mode!=='play'){tier='legere';gfx.init(tier);labels()}}}

/* ---- Menus et commandes ---- */
function setMode(m){mode=m;document.body.classList.toggle('play',m==='play');for(const i of['menu','pause','end'])$(i).hidden=i!==m;for(const q in K)delete K[q]}
const start=()=>{snd.init();snd.song();reset();near=1.5;setMode('play');pop('3');document.activeElement?.blur()},toMenu=()=>{reset();setMode('menu');roads()};
function roads(){$('roads').innerHTML=ROADS.map((r,i)=>{const t=r.t??=makeTrack(r);let p='',a=1e9,b=-1e9;const n=(r.len+PRE)/ST|0;for(let j=PRE/ST;j<n;j+=10){a=Math.min(a,t.x[j]);b=Math.max(b,t.x[j])}const h=t.z[PRE/ST]-t.z[n-1];for(let j=PRE/ST;j<n;j+=10)p+=((t.x[j]-a)/(b-a)*28+3).toFixed(1)+','+((t.z[PRE/ST]-t.z[j])/h*52+3).toFixed(1)+' ';const B=store.get(best(r.id),null);
 return`<button data-i="${i}" aria-pressed="${i===sel}"><svg viewBox="0 0 34 58" aria-hidden="true"><polyline points="${p}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg><span>${tr(r.name)}<small>${B?tr('Record %',fmt(+B.t)):tr(r.sub)}</small></span></button>`}).join('')}
const labels=()=>{$('mus').textContent=tr('Musique : '+(music?'oui':'non'));for(const b of document.querySelectorAll('#diff button'))b.setAttribute('aria-pressed',+b.dataset.v===diff);$('qual').textContent=tr('Qualité : '+(tier==='haute'?'haute':'légère'));$('traf').textContent=tr('Voitures : '+(traffic?'oui':'non'));$('snd').textContent=tr('Son : '+(mute?'non':'oui'))+'';$('lang').textContent=getLang()==='fr'?'English':'Français'};
$('roads').onclick=e=>{const b=e.target.closest('button');if(!b||+b.dataset.i===sel)return;sel=+b.dataset.i;store.set('road',sel);roads();load(ROADS[sel]);document.querySelector(`[data-i="${sel}"]`).focus()};
$('go').onclick=$('again').onclick=$('e1').onclick=start;$('quit').onclick=$('e2').onclick=toMenu;$('res').onclick=()=>setMode('play');
$('traf').onclick=()=>{traffic=!traffic;store.set('traffic',traffic);labels()};const togMute=()=>{mute=!mute;store.set('mute',mute);snd.setMute(mute);labels()};$('snd').onclick=togMute;
$('mus').onclick=()=>{music=!music;store.set('music',music);snd.setMusic(music);labels()};
$('diff').onclick=e=>{const b=e.target.closest('button');if(!b)return;diff=+b.dataset.v;store.set('diff',diff);labels();roads()};
$('who').onclick=e=>{const b=e.target.closest('button');if(!b)return;pers=+b.dataset.w;store.set('perso',pers);cast()};
$('lang').onclick=()=>{const l=getLang()==='fr'?'en':'fr';store.set('lang',l);setLang(l);labels();roads();load(R)};
$('qual').onclick=()=>{tier=tier==='haute'?'legere':'haute';store.set('tier',tier);gfx.init(tier);build(R);labels()};
$('full').onclick=()=>{const p=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();p?.catch?.(()=>{})};
const pause=()=>{if(mode==='play'&&!G.done){setMode('pause');$('res').focus();snd.suspend()}};for(const i of['res','again','quit'])$(i).addEventListener('click',()=>snd.resume());
addEventListener('keydown',e=>{if(mode==='play'){if(/^(Arrow|Space)/.test(e.code))e.preventDefault();K[e.code]=true;if(e.repeat)return;if(e.code==='KeyP'||e.code==='Escape')pause();if(e.key.toLowerCase()==='v'){view^=1;store.set('view',view)}if(e.key.toLowerCase()==='m'||e.code==='KeyM')togMute();if(e.code==='KeyR')start()}
 else if(mode==='pause'&&!e.repeat&&(e.code==='KeyP'||e.code==='Escape'))$('res').click()});
addEventListener('keyup',e=>{delete K[e.code]});addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>document.hidden&&pause());
if(matchMedia('(pointer:coarse)').matches)document.body.classList.add('touch');addEventListener('touchstart',()=>document.body.classList.add('touch'),{once:true,passive:true});
for(const[i,c]of[['tl','ArrowLeft'],['tr','ArrowRight'],['tu','ArrowUp'],['ts','Space']]){const b=$(i);b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);K[c]=true;b.classList.add('on')};b.onpointerup=b.onpointercancel=()=>{delete K[c];b.classList.remove('on')}}$('tp').onclick=pause;
$('c').addEventListener('webglcontextlost',e=>{e.preventDefault();$('load').hidden=false;$('load').textContent=tr('L’affichage 3D s’est interrompu. Recharge la page.')});


window.devale={crash,snd,get riders(){return[me,foe]},step,draw,hud,K,get G(){return G},get trk(){return trk},get cars(){return cars},get sheep(){return sheep},cam,gfx};
(async()=>{const say=t=>$('load').lastChild.textContent=t;
 try{await gfx.load(p=>say(tr('On monte au col…')+' '+Math.round(p*100)+' %'));gfx.init(tier);
  duo=WHO.map(w=>new gfx.Rider(w.kind));cast();gfx.init(tier);cars=Array.from({length:7},(_,i)=>({o:gfx.makeCar(i),s:0,d:0,v:0,on:false}));cars.forEach(c=>c.o.visible=false);
  build(ROADS[sel]);reset();labels();roads();setMode('menu');draw(.016);$('load').hidden=true;requestAnimationFrame(loop)
 }catch(e){console.error(e);say(tr('Le jeu n’a pas pu démarrer. Il a besoin de WebGL 2 et d’une connexion pour charger ses décors. Recharge la page pour réessayer.'))}})();
