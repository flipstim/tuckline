import * as T from 'three';
import * as gfx from './gfx.js';
import * as snd from './sound.js';
import {Fall} from './fall.js';
import {tr,setLang,getLang,LANGS,guess} from './text.js';
import {governor} from './quality.js';
import {rig,time,combo,vary,impact} from './feel.js';
import {clamp,mix,smooth,rng,makeTrack,bends,ST,PRE} from './track.js';
const {scene,cam}=gfx;
const $=i=>document.getElementById(i);
const store={get(k,d){try{return JSON.parse(localStorage.getItem('devale.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('devale.'+k,JSON.stringify(v))}catch{}}};
{const l=store.get('lang',null);setLang(LANGS.some(q=>q[0]===l)?l:guess())}
/* effets de caméra : 2 vifs, 1 doux, 0 fixes (choix par défaut si le système demande moins d'animations) */
let camL=store.get('cam',matchMedia('(prefers-reduced-motion:reduce)').matches?0:2),calm=camL===0;rig.k=[0,.5,1][camL];
const HALF=5.2,EDGE=6.1,tv=new T.Vector3,vel=new T.Vector3;

/* ---- Les trois routes. look : couleurs en lumière linéaire (1 = blanc diffus) ---- */
const ROADS=[
 {id:'melezes',ab:'Mélèzes',name:'Col des Mélèzes',sub:'Piste facile, épingles et chicanes',no:'D 117',seed:11,len:2700,rad:[33,105],pins:.30,chic:.26,slope:.1,peak:900,gh:1.30,sun:[-.34,.40,-.88],crag:1,wood:15000,woodAt:-.02,houses:['chalet','chalet','grange'],trees:['larch','larch','larch','larch','fir','aspen'],step:1.15,gap:-.10,tufts:['t_dry','t_dry','t_grass'],tuftC:[[.90,.86,.76],[1,1,1]],
  look:{zen:[.040,.135,.42],hor:[.52,.44,.42],sun:[2.6,1.85,1.1],light:[7.6,5.9,4.1],cloud:[1.55,1.05,.66],shade:[.20,.225,.265],bounce:[.30,.23,.13],cov:.60,fog:[.30,.37,.50],fogS:[.62,.46,.32],dens:.00046,ex:1.12,wet:.10,sky:['sky_dawn',.135,[.52,.52,.56],.0],gs:[-.012,.004,.017],gh:[.020,.006,-.012],gA:[.215,.172,.058],gB:[.100,.122,.034],gD:[.20,.145,.095],gR:[.92,.90,.88],gF:[.30,.165,.040],gH:[.165,.078,.034],snow:260,shaft:.05,mist:.62}},
 {id:'lavandes',ab:'Lavandes',name:'Côte des Lavandes',sub:'Piste moyenne, 7 lacets à 180°',no:'D 943',riv:.95,wall:.88,seed:29,len:3200,rad:[29,105],pins:.34,chic:.32,lac:[[.24,3,18,22,55,85],[.64,4,17,21,50,80]],slope:.115,peak:560,gh:.95,sun:[.36,.46,-.82],crag:.75,wood:7000,woodAt:.12,houses:['mas','mas','grange'],trees:['olive','olive','oak','cypress'],step:3.2,gap:-.15,lav:true,tufts:['t_dry','t_grass'],tuftC:[[.88,.84,.76],[1.15,1.05,1.25]],
  look:{zen:[.022,.115,.46],hor:[.34,.56,.86],sun:[2.3,2.0,1.6],light:[9.2,7.7,5.6],cloud:[1.60,1.50,1.36],shade:[.42,.50,.64],bounce:[.34,.28,.18],cov:.72,fog:[.34,.50,.74],fogS:[.66,.66,.66],dens:.00036,ex:1.02,wet:0,sky:['sky_clear',.60,[.44,.46,.50],.42],gs:[-.006,.004,.014],gh:[.020,.010,-.010],gA:[.285,.235,.110],gB:[.150,.168,.062],gD:[.40,.31,.205],gR:[1.25,1.20,1.10],gF:[.075,.095,.040],gH:[.105,.125,.055],snow:9e4,shaft:.05,mist:.34}},
 {id:'lune',ab:'Lune',name:'Lacets de la Lune',sub:'Piste très dure, 17 lacets à 180°',no:'D 1000',seed:29,riv:1.42,wall:.72,len:2700,rad:[20,48],pins:.52,chic:.30,lac:[[.07,5,14.5,17,45,72],[.38,6,13.5,16,42,68],[.71,7,13,15.5,38,62]],slope:.112,night:true,peak:1000,gh:1.1,sun:[.34,.46,-.80],crag:1.1,wood:15000,woodAt:-.08,houses:['chalet','grange'],trees:['fir'],step:1.0,gap:-.24,tufts:['t_grass','t_dry'],tuftC:[[.62,.74,.72],[1,1,1]],
  look:{zen:[.012,.030,.085],hor:[.085,.150,.270],sun:[.24,.30,.42],light:[2.1,2.7,3.9],cloud:[.085,.105,.150],shade:[.016,.022,.038],bounce:[.030,.038,.052],cov:.55,fog:[.045,.080,.150],fogS:[.095,.125,.185],dens:.00075,ex:2.0,wet:.50,gs:[-.006,.002,.018],gh:[.010,.006,.000],gA:[.100,.130,.060],gB:[.070,.100,.050],gD:[.15,.125,.10],gR:[.85,.85,.88],gF:[.030,.050,.035],gH:[.055,.060,.050],snow:140,shaft:.5,mist:.75}}];
const WHO=[{name:'Hugo',kind:'hugo',past:'Hugo doublé'},{name:'Léna',kind:'lena',past:'Léna doublée'}];let pers=store.get('perso',0)?1:0,duo=[];
/* tu prends l'un, l'autre devient ton adversaire */
const cast=()=>{me=duo[pers];foe=duo[1-pers];me.dye(false);foe.dye(true);for(const b of document.querySelectorAll('#who button'))b.setAttribute('aria-pressed',+b.dataset.w===pers);info()};
const gov=governor({lower(){if(gfx.lower())return true;if(tier==='haute'&&mode!=='play'){tier='legere';gfx.init(tier);labels();return true}return false},raise:()=>gfx.raise()});
let trk,R,sheep=[],herds=[],me,foe,cars=[],tier=store.get('tier',matchMedia('(pointer:coarse)').matches||innerWidth<700?'legere':'haute');
function build(r){R=r;trk=gfx.build(r);for(const q of sheep)scene.remove(q.o);sheep=[];herds=[];const g=rng(R.seed+70);
 /* peu de troupeaux, chacun d'un seul côté, sur le bout de route le plus droit des environs et loin des chantiers */
 for(let s0=mix(430,620,g());s0<R.len-220;s0+=mix(660,900,g())){const sg=herds.length%2?1:-1;let s=s0,bk=1e9;for(let c=s0;c<s0+190&&c<R.len-160;c+=6){if(gfx.hz.some(h=>h.t==='work'?c>h.s-60&&c<h.s+h.len+50:Math.abs(c+3-h.s)<h.len+14))continue;let k=0;for(let q=-30;q<18;q+=6)k=Math.max(k,Math.abs(trk.at(trk.k,c+q)));if(k<bk-.002){bk=k;s=c}}if(bk>1/24)continue;herds.push({a:s-1,b:s+8,sg});for(let j=0;j<3;j++){const o=gfx.makeSheep(sheep.length),q={s:s+g()*7,d:sg*mix(1.5,5.5,(j+g()*.6)/2.6),o,ph:g()*9};trk.pos(q.s,q.d,o.position);o.position.y+=.03;o.rotation.y=g()*6;o.scale.setScalar(mix(.9,1.08,g()));scene.add(o);sheep.push(q)}}gfx.warm();gov.settle()}
/* laisse le navigateur afficher le message avant le calcul du relief */
function load(r){$('wait').hidden=false;requestAnimationFrame(()=>setTimeout(()=>{build(r);reset();$('wait').hidden=true},30))}

/* ---- Difficulté : adversaire, circulation, aide en virage, tolérance aux chocs ---- */
const DIFF=[{rival:.82,pace:6.1,floor:.62,cars:3,every:1.8,hold:.85,wall:6.2,box:.98},{rival:.93,pace:6.9,floor:.66,cars:5,every:1,hold:.55,wall:4.5,box:1.15},{rival:1.03,pace:8.6,floor:.76,cars:7,every:.62,hold:.40,wall:3.6,box:1.2}];
let diff=clamp(store.get('diff',1),0,2),mute=store.get('mute',false),music=store.get('music',true);
/* depuis la 0.6.1 on ne tourne plus en schuss : les anciens records, plus rapides, ne comptent plus */
const best=id=>(id==='melezes'?'best5.':'best5.')+id+(diff===1?'':'.'+diff);snd.setMute(mute);snd.setMusic(music);const beep=snd.beep;

/* ---- Partie ---- */
let mode='load',view=clamp(store.get('view',0),0,2),calls=store.get('virages',null),traffic=store.get('traffic',true),sel=clamp(store.get('road',0),0,2),G,near=0;
const K={},fresh=new Set,late=new Set,held=c=>!!K[c],inp=()=>({x:clamp((held('ArrowRight')||held('KeyD')?1:0)-(held('ArrowLeft')||held('KeyA')?1:0)+pad.x,-1,1),tuck:held('ArrowUp')||held('KeyW')||pad.tuck,brake:held('ArrowDown')||held('KeyS')||pad.brake,slide:held('Space')||pad.slide});
/* manette : stick pour tourner, A schuss, B frein, X glisse, Y élan ; gâchettes : LT frein, RT schuss */
const pad={x:0,tuck:false,brake:false,slide:false,b:[]};
function readPad(){const p=[...(navigator.getGamepads?.()||[])].find(q=>q&&q.connected&&q.mapping==='standard');if(!p){if(pad.on)Object.assign(pad,{x:0,tuck:false,brake:false,slide:false,b:[],on:false});return}pad.on=true;const B=i=>p.buttons[i]?.pressed||p.buttons[i]?.value>.4,a=p.axes[0]||0,d=Math.max(0,Math.abs(a)-.14)/.86;
 pad.x=(B(15)?1:0)-(B(14)?1:0)||Math.sign(a)*d**1.35;pad.tuck=B(0)||B(7);pad.brake=B(1)||B(6);pad.slide=B(2)||B(5);
 const hit=i=>B(i)&&!pad.b[i],go=hit(0),st=hit(9),back=hit(1),y=hit(3)||hit(4);pad.b=p.buttons.map((q,i)=>B(i));
 if(mode==='play'){if(st)pause();if(y)boost()}else if(mode==='pause'){if(st||go)$('res').click();else if(back)$('quit').click()}else if(mode==='menu'){if($('about').open){if(go||back)$('about').close()}else if(go||st)start();else for(const[i,s]of[[14,-1],[15,1]])if(hit2(i,p))$('roads').children[clamp(sel+s,0,2)].click()}else if(mode==='end'){if(go||st)start();else if(back)toMenu()}}
let dir0={};const hit2=(i,p)=>{const q=!!p.buttons[i]?.pressed,r=q&&!dir0[i];dir0[i]=q;return r};
/* vibration : manette, ou téléphone pour les chocs */
const rumble=(ms,s,w)=>{if(calm)return;if(pad.on)for(const p of navigator.getGamepads())p?.vibrationActuator?.playEffect?.('dual-rumble',{duration:ms,strongMagnitude:s,weakMagnitude:w}).catch?.(()=>{});else if(s>.4&&document.body.classList.contains('touch'))navigator.vibrate?.(Math.min(90,ms*.35))};
function reset(){G={s:1.4,d:1.7,v:0,vd:0,psi:0,lean:0,lv:0,beta:0,bv:0,st:0,push:0,t:0,cd:2.4,pts:0,mult:1,mt:0,fall:0,safe:0,slide:0,sp:0,ch:0,cl:0,cw:0,sdir:1,crashes:0,top:0,near:0,el:.34,bo:0,dr:0,boosts:0,vs:0,ax:0,ay:0,av:0,cr:0,ms:0,bq:0,gust:0,cheer:0,shown:0,ahead:null,done:false,ft:0,up:0,fo:null,f:{s:3,d:-1.1,v:0,sl:0,t:0,vd:0,psi:0,lean:0,lv:0,beta:0,bv:0,push:0}};cars.forEach(c=>{c.on=false;c.o.visible=false});gfx.clearFx();camS=null;for(const h of gfx.hz)h.o.visible=h.on=h.lvl<=diff;G.grav=0;gfx.resetCones();rig.reset();time.reset();combo.reset()}
/* élan : une jauge de trois crans. Frôler, bien glisser, doubler et suivre dans l'aspiration la remplissent ; un cran = une poussée */
/* niveaux de glisse : durée à tenir, durée de la poussée, vitesse rendue d'un coup */
const SL=[0,[.40,.45,.8],[.80,1.05,2.2],[1.25,1.75,3.8]],lvl=c=>c>=SL[3][0]?3:c>=SL[2][0]?2:c>=SL[1][0]?1:0,SPK=['','jaune','orange','bleu'];
const EL=1/3,BT=1.7,addEl=k=>{const a=Math.floor(G.el*3+.001);G.el=Math.min(1,G.el+k);const b=Math.floor(G.el*3+.001);if(b>a){snd.ready_();if(!store.get('elan',0)&&!G.told&&G.t>4&&!G.fall){G.told=1;pop(tr('Élan prêt !'),tr(document.body.classList.contains('touch')?'touche Élan pour accélérer':pad.on?'bouton Y pour accélérer':'touche E pour accélérer'))}}};
/* départ : appuyer pile au signal. t = temps restant avant le signal (négatif : après) ; appuyer avant le « 1 » ne compte pas */
function launch(){const t=G.cd>0?G.cd:-G.t;if(G.la||t>.8||t<-.28)return;G.la=t>.32?'tot':t<=.12&&t>=-.17?'parfait':'bon';if(G.la==='tot'){pop(tr('Trop tôt !'));beep(165,.25)}else if(G.cd<=0)kick()}
function kick(){if(G.la==='tot'){/* parti avant le signal : il vacille et pousse mal */G.v=.8;G.push=.82*2;G.wb=1.5;return}
 const p=G.la==='parfait';G.v+=p?2.2:1.1;G.push=.82*4;if(p){addEl(.17);G.bo=Math.max(G.bo,.5);rig.zoom(6);gfx.flash(1,.75,.25,.5);store.set('depart',1);snd.boost();rumble(220,.25,.6)}else snd.push();pop(tr(p?'Départ parfait !':'Bon départ'));trk.pos(G.s-.4,G.d,tv);tv.y+=.1;for(let i=0;i<(p?3:1);i++){tv.x+=(Math.random()-.5)*.4;gfx.puff(tv,.3)}}
const hint=()=>store.get('depart',0)?'':tr(document.body.classList.contains('touch')?'touche Schuss pile au signal':pad.on?'bouton A pile au signal':'appuie sur ↑ pile au signal');
function boost(){if(mode==='play'&&(G.cd>0||G.t<.28)&&!G.la)return launch();if(mode!=='play'||G.done||G.cd>0)return;if(G.fall||G.bo>.25){/* appui un peu tôt : gardé en mémoire un instant */if(!G.fall||(G.fall<1&&G.up<.3))G.bq=.35;return}G.bq=0;if(G.el<EL-.002){const e=$('elan');e.classList.remove('no');void e.offsetWidth;e.classList.add('no');return}G.el=Math.max(0,G.el-EL);G.bo=BT;G.boosts++;rig.zoom(7);gfx.flash(1,.8,.35,.45);store.set('elan',1);snd.boost();rumble(260,.25,.7);trk.pos(G.s-.4,G.d,tv);tv.y+=.1;for(let i=0;i<3;i++){tv.x+=(Math.random()-.5)*.4;gfx.puff(tv,.3)}}
/* relance une animation sans forcer le navigateur à recalculer la page */
const replay=(e,c)=>{const a=e.classList.contains(c)&&e.getAnimations()[0];if(a){a.currentTime=0;a.play()}else e.classList.add(c)};
function pop(a,b){const p=$('pop');p.textContent=a;if(b){const s=document.createElement('small');s.textContent=b;p.append(s)}replay(p,'on')}
/* étiquettes des figures : elles partent du skateur et filent vers la cagnotte. Taille et couleur suivent la qualité et le combo */
const tags=Array.from({length:5},()=>{const e=document.createElement('div');e.className='tag';e.setAttribute('aria-hidden','true');document.body.append(e);return e});let tagI=0,tagT=0,tagK=0;
function tag(a,g,q,bad){if(document.hidden)return;const e=tags[tagI++%5],h=combo.heat;trk.pos(G.s,G.d,tv);tv.y+=1.5;tv.project(cam);const w=innerWidth,H=innerHeight,now=performance.now();/* deux figures coup sur coup : l'une au-dessus de l'autre */tagK=now-tagT<750?(tagK+1)%3:0;tagT=now;const x=clamp((tv.x*.5+.5)*w+vary('tx',-.13,.13)*w,90,w-90),y=clamp((.5-tv.y*.5)*H-vary('ty',.02,.10)*H,H*.30,H*.62)-tagK*62,r=$('score').getBoundingClientRect(),z=clamp(.72+.34*q+.22*h,.75,1.5),an=vary('ta',-7,7);
 e.textContent=a;if(g){const s=document.createElement('b');s.textContent=(bad?'−':'+')+g.toLocaleString(getLang());e.append(s)}e.style.setProperty('--c',bad?'#ff8f7d':h>.66?'#7fd0ff':h>.33?'#ffb057':'#ffd95a');e.getAnimations().forEach(q=>q.cancel());
 const T=(X,Y,S,A)=>`translate(${X.toFixed(0)}px,${Y.toFixed(0)}px) translate(-50%,-50%) scale(${S.toFixed(3)}) rotate(${A.toFixed(1)}deg)`;
 e.animate(calm?[{transform:T(x,y,z,0),opacity:0},{transform:T(x,y,z,0),opacity:1,offset:.1},{transform:T(x,y,z,0),opacity:1,offset:.75},{transform:T(x,y,z,0),opacity:0}]:bad?[{transform:T(x,y,z*.7,an),opacity:0},{transform:T(x,y,z,an),opacity:1,offset:.12},{transform:T(x,y+30,z,an*2),opacity:1,offset:.6},{transform:T(x,y+120,z*.8,an*4),opacity:0}]
  :[{transform:T(x,y,z*.45,an*2),opacity:0,easing:'cubic-bezier(.2,1.6,.4,1)'},{transform:T(x,y,z,an),opacity:1,offset:.16},{transform:T(x,y-14,z,an*.7),opacity:1,offset:.62,easing:'cubic-bezier(.6,0,.9,.4)'},{transform:T(r.right-60,r.top+16,z*.35,0),opacity:0}],{duration:950+260*q+vary('td',-70,70),fill:'both'})}
/* une figure réussie : k son genre, n sa valeur, q sa qualité mesurée */
function gain(k,n,q,a){const m=combo.mult,g=combo.add(k,n,q);tag(a,g,q);snd.bonus(combo.mult,q);rig.zoom((1.2+1.6*q)*(.6+.6*combo.heat));if(combo.mult!==m)punchHud($('cb'),.18+.35*combo.heat)}
const punchHud=(e,k)=>{if(!calm)e.animate([{transform:`scale(${1+k})`},{transform:`scale(${1-k*.22})`,offset:.45},{transform:'none'}],{duration:260+160*k,easing:'ease-out'})};
/* fin du combo sans tomber : la cagnotte est encaissée */
function bank(g){if(!g)return;G.pts+=g;const q=clamp(Math.log10(Math.max(g,100)/100)/2,0,1);snd.bank(q);punchHud($('pts'),.15+.45*q);if(g>1500)tag(tr('Encaissé !'),g,.6+.6*q)}
/* chute : k décrit le choc (vitesse gardée, élan vertical, bascule, écart) */
function crash(w,kind,k){if(G.fall||G.safe>0)return;G.crashes++;
 /* violence du choc : vitesse perdue d'un coup, plus la vitesse de la voiture d'en face */const dv=Math.hypot(G.v-(k.vs??0),G.vd-(k.vx||0))*(kind==='car'?1.25:1)+(k.cv||0)*.4,J=impact(dv+2),dx=Math.sign((k.vx||0)-G.vd)||1;
 const lost=combo.lose();if(lost>250)setTimeout(()=>tag(tr('Combo perdu'),lost,.9,true),520);
 if(!calm)time.stop(.03+.10*J,.30,.30+.55*J);rig.hit(.35+.65*J,dx*(1.5+3*J),-1.2-2*J);gfx.flash(.25,.02,0,.35+.5*J);snd.muffle(J);G.jolt=J;G.sp=0;G.ch=G.cl=0;G.slide=0;G.push=0;G.bo=0;G.dr=0;G.el=Math.max(0,G.el-.15);rumble(180+240*J,.5+.5*J,.6*J);{/* poussière et débris au point de choc */trk.pos(G.s+.4,G.d,tv);tv.y+=.5;const th=trk.at(trk.th,G.s),c=G.v*.45;vel.set(Math.sin(th)*c,1.2,-Math.cos(th)*c);gfx.burst(kind==='sheep'?'wool':'grit',tv,vel,Math.round(kind==='sheep'?10+14*J:8+28*J));if(kind!=='sheep')gfx.burst('spark',tv,vel,Math.round(16*J));for(let i=0;i<1+6*J;i++){const q=tv.clone();q.x+=(Math.random()-.5)*1.4;q.z+=(Math.random()-.5)*1.4;q.y-=.35;gfx.puff(q,.8,1)}}pop(w);snd.crash(kind,J);G.fall=1;G.ft=0;
 if(!me.seg)me.pose(.016,{crouch:.25,lean:0,speed:G.v});
 G.fo=new Fall(me,{vs:G.v*Math.cos(G.psi),vx:G.vd,up:1.2,rot:[4,0,0],yaw:-G.beta,psi:G.psi,...k,onHit(t,f,p){snd.hit(t,f,clamp(p.x*.3,-1,1));/* chaque rebond du corps secoue la caméra à la mesure de sa force */if(t==='corps'){rig.hit(.10+.34*f,vary('rb',-1,1)*f,-2.4*f);rumble(60+90*f,f*.7,f*.4)}if(f>.25){trk.pos(G.s-p.z,G.d+p.x,tv);tv.y+=.15;gfx.puff(tv)}}});G.psi=G.lean=G.lv=G.beta=G.bv=G.st=0}
function spawn(){const L=cars.filter(c=>c.on),c=cars.find(c=>!c.on);if(!c||L.length>=DIFF[diff].cars)return;const up=Math.random()<.6,s=G.s+mix(170,330,Math.random());if(s>trk.len-60||L.some(o=>Math.abs(o.s-s)<55)||herds.some(h=>s>h.a-90&&s<h.b+75))return;Object.assign(c,{on:true,s,d:up?-2.7:2.7,v:up?-mix(9,13,Math.random()):mix(6,9,Math.random()),up,passed:false,hit:false,v0:null,vd:0});c.o.visible=true;c.r=0}
const MS=[80,90,100,110,120,999];
/* la planche repart d'un coup sec : gravillons projetés vers l'arrière */
function kickOff(n){const th=trk.at(trk.th,G.s);trk.pos(G.s-.35,G.d,tv);tv.y+=.08;vel.set(-Math.sin(th)*G.v*.25,.6,Math.cos(th)*G.v*.25);gfx.burst(SPK[n],tv,vel,3+4*n);gfx.burst('grit',tv,vel,2*n);for(let i=0;i<n;i++)gfx.puff(tv,.1+.2*n,0,vel,.8)}
/* sillage : feuilles et poussière soulevées au bord de la route, eau projetée sur bitume mouillé. Débit en v², comme la pression de l'air */
function wake(dt,I){const p=(G.v/22)**2,L=R.look,th=trk.at(trk.th,G.s);if(!R.night&&(G.wk=(G.wk||0)+dt*p*(2.2+5*smooth(2.4,5,Math.abs(G.d))))>1){G.wk=vary('wk',-.4,.4);const q=Math.abs(G.d)>2.2?Math.sign(G.d):vary('wq')<.5?-1:1;trk.pos(G.s-.5-vary('wa',0,1.1),G.d+q*vary('wb',.45,1.1),tv);tv.y+=.06;vel.set(Math.sin(th)*G.v*.42+Math.cos(th)*q*1.3,1.1+p,-Math.cos(th)*G.v*.42+Math.sin(th)*q*1.3);gfx.burst(R.id==='melezes'?'leaf':'dust',tv,vel,1)}
 if(L.wet>.05&&G.v>9&&(G.wt=(G.wt||0)+dt*p*L.wet*46)>1){G.wt=0;const e=vary('we')<.5?-.1:.1;trk.pos(G.s-.36,G.d+e,tv);tv.y+=.07;vel.set(Math.sin(th)*G.v*.55,.5+p*.5,-Math.cos(th)*G.v*.55);gfx.burst('drop',tv,vel,1)}
 /* le pied qui freine arrache des gravillons */if(I.brake&&G.v>4&&(G.bk=(G.bk||0)+dt*G.v*.9)>1){G.bk=0;trk.pos(G.s+.1,G.d+.26,tv);tv.y+=.04;vel.set(Math.sin(th)*G.v*.5,.3,-Math.cos(th)*G.v*.5);gfx.burst('grit',tv,vel,1);if(vary('bk')<.4)gfx.puff(tv,-.35,1,vel,.5)}}
const UP=1.5; /* durée du relevé */
const GE=14; /* pesanteur un peu forcée : les virages restent tenables au clavier */
/* ressort amorti : w = vivacité, z = amorti (moins de 1 : léger dépassement, comme un corps) */
const spring=(o,p,q,to,w,z,dt)=>{o[q]+=(w*w*(to-o[p])-2*z*w*o[q])*dt;o[p]+=o[q]*dt};
function step(dt){
 const v0=G.v,I=inp(),k=trk.at(trk.k,G.s),gr=trk.at(trk.g,G.s);
 if(I.tuck&&!G.tp)launch();G.tp=I.tuck;
 if(G.cd>0){const a=Math.ceil(G.cd/.8);G.cd-=dt;const b=Math.ceil(G.cd/.8);if(b<a){b>0?(pop(String(b),hint()),beep(330,.12)):(pop(tr('Dévale !')),beep(660,.3))}if(G.cd>0)return;G.v=1.6;G.push=.82*3;G.f.v=1.9;G.f.push=.82*3+.3;if(G.la)kick()}
 if(!G.done)G.t+=dt;G.safe-=dt;
 if(G.fall>0){G.ft+=dt;
  if(G.fall===1){const r=G.fo.step(dt,[-6.55-G.d,6.55-G.d]);G.d+=r[0];G.s+=r[1];G.v=Math.max(0,r[3]);G.vd=r[2];if((G.fo.still>.3&&G.ft>1)||G.ft>3.4){me.rag(G.fo);me.snap();G.fall=.5;G.up=UP}
   /* le corps racle le bitume */else if(G.fo.contact>8&&r[3]>2.5&&(G.du=(G.du||0)+dt)>.045){G.du=0;trk.pos(G.s,G.d,tv);tv.x+=(Math.random()-.5)*.6;tv.z+=(Math.random()-.5)*.6;gfx.puff(tv,.1+r[3]*.03,1);if(Math.random()<.4){const th=trk.at(trk.th,G.s);vel.set(Math.sin(th)*r[3]*.6,.3,-Math.cos(th)*r[3]*.6);tv.y+=.05;gfx.burst('grit',tv,vel,2)}}}
  else{/* il se relève et reprend sa planche */G.v*=Math.exp(-6*dt);G.up-=dt;G.d+=(clamp(G.d,-3.4,3.4)-G.d)*(1-Math.exp(-3*dt));if(G.up<=0){G.fall=0;G.fo=null;G.v=2.5;G.push=.82*2;G.vd=0;G.safe=2.6;snd.land()}}}
 else{
  /* Le corps s'incline, l'inclinaison braque les trucks, la planche tourne. Rien ne pousse la planche de côté.
     psi : cap par rapport à la route ; lean : inclinaison ; beta : angle de dérapage de la planche. */
  const off=Math.abs(G.d)>HALF,sl=I.slide&&G.v>6&&!G.done;if(sl&&!G.slide)G.sdir=Math.sign(I.x)||Math.sign(k)||1;G.slide=sl?1:0;
  {/* contre-braquer répond deux fois plus vite que braquer */const w=I.x*G.st<0?15:I.x?8.5:9.5;G.st+=clamp(I.x-G.st,-w*dt,w*dt)}if(G.bq>0&&(G.bq-=dt)>0&&G.bo<=.25)boost();
  spring(G,'beta','bv',sl?G.sdir*1.25:0,sl?11:8.5,sl?.8:.62,dt);const sb=Math.abs(Math.sin(G.beta));
  /* sans appui, la planche file tout droit : l'aide en virage et le redressement n'agissent qu'avec le joueur, ou juste après */
  G.hd=I.x?.7:Math.max(0,(G.hd||0)-dt);const as=Math.abs(G.st),re=G.hd/.7*(1-smooth(.0012,.004,Math.abs(k)));
  /* schuss : replié sur la planche, on file droit. Il faut se relever pour tourner, et cela prend un instant */
  G.tk=clamp((G.tk||0)+(I.tuck&&!sl?dt/.30:-dt/.42),0,1);const tk=smooth(0,1,G.tk);if(G.tk>.9&&Math.abs(G.st)>.9&&G.v>9&&(G.tw=(G.tw||0)+dt)>.45&&!G.td&&store.get('releve',0)<3){G.td=1;store.set('releve',store.get('releve',0)+1);pop(tr('Relève-toi !'),tr('en schuss, on ne tourne presque pas'))}if(!I.x||!I.tuck)G.tw=0;
  const top=mix(mix(.63,.10,tk),.76,sb)*(1-.42*G.grav),hold=Math.atan(k*G.v*G.v/GE)*DIFF[diff].hold*as,back=-G.psi*clamp(G.v/9,.5,2.2)*(as*.25+(1-as)*re);
  const wob=G.v>27&&I.tuck?Math.sin(G.t*21)*(G.v-27)*.006:G.wb>0?Math.sin(G.wb*13)*G.wb*.17:0;G.wb-=dt;
  spring(G,'lean','lv',clamp(G.st*top+hold+back,-top,top)+wob,mix(11,6.5,tk),.8,dt);
  /* rayon : équilibre de l'inclinaison à haute vitesse, butée des trucks à basse vitesse */
  const turn=clamp(Math.tan(G.lean)*GE/Math.max(G.v*G.v,1),-Math.abs(Math.sin(G.lean))*.24,Math.abs(Math.sin(G.lean))*.24),vs=G.v*Math.cos(G.psi)/Math.max(.5,1-k*G.d);
  G.vs=vs;G.ay=turn*G.v*G.v;G.psi=clamp(G.psi+(G.v*turn-k*vs)*dt,-.9,.9);G.s+=vs*dt;G.vd=G.v*Math.sin(G.psi);G.d+=G.vd*dt;
  /* poussée au pied au départ et quand la planche s'essouffle */
  if(G.push>0){const u=1-(G.push/.82)%1;G.push-=dt;if(u>.15&&u<.6){if(!G.pu)snd.push();G.pu=1;G.v+=5.4*dt}else G.pu=0}else if(G.v<4.6&&!G.done&&!I.brake&&!sl)G.push=.82;
  /* aspiration : derrière l'adversaire ou une voiture qui descend, l'air résiste moins */
  let dr=0;if(!G.done&&G.v>9&&!sl){const w=(ds,dd,a,b,l)=>ds>a&&ds<b&&Math.abs(dd)<l?smooth(b,b*.55,ds)*smooth(l,l*.45,Math.abs(dd)):0;dr=w(G.f.s-G.s,G.f.d-G.d,1.2,15,1.5);for(const c of cars)if(c.on&&!c.up)dr=Math.max(dr,w(c.s-G.s,c.d-G.d,2.6,24,1.7))}
  G.dr+=(dr-G.dr)*Math.min(1,dt*(dr>G.dr?3.2:1.8));if(G.dr>.3)addEl(dt*.085*G.dr);
  if(G.bo>0)G.bo-=dt;const bo=G.bo>0?smooth(0,.35,G.bo)*(1-.75*G.grav):0;
  let a=9.81*gr*2.3+.9*tk*smooth(6,11,G.v)+5.2*bo+1.15*G.dr-mix(.0072,.0030,tk)*(1-.38*G.dr)*G.v*G.v-.12-6.0*sb-Math.abs(turn)*G.v*G.v*.022;if(I.brake)a-=4.6;if(off)a-=7;if(G.done)a-=6;G.v=Math.max(G.done?0:1.2,G.v+a*dt);
  if(Math.abs(G.d)>EDGE){const q=Math.sign(G.d);if(Math.abs(G.vd)>DIFF[diff].wall*(R.wall||1)&&G.v>12)crash(tr('Dans le décor !'),'wall',{vs:G.v*.78,vx:-q*Math.min(2.2,.8+Math.abs(G.vd)*.25),up:1.0,rot:[2.6,q*2.2,-q*4.5]});else if(G.vd*q>0){G.v*=.94;G.ch=G.cl=0;/* la planche racle le muret */if(Math.abs(G.vd)>.8&&G.v>7){trk.pos(G.s+.2,q*(EDGE+.35),tv);tv.y+=.22;const th=trk.at(trk.th,G.s),c=G.v*.7;vel.set(Math.sin(th)*c-q*Math.cos(th)*1.5,.6,-Math.cos(th)*c-q*Math.sin(th)*1.5);gfx.burst(trk.side(G.s)*q>.25?'spark':'dirt',tv,vel,trk.side(G.s)*q>.25?9:6);{const J=impact(Math.abs(G.vd)*2.2);snd.hit('planche',.25+.7*J,q*.6);rumble(70+120*J,.2+.6*J,.5);rig.hit(.12+.5*J,-q*(1+3.5*J),0);me.bV-=.5*J}}G.psi=-q*.05;G.lean*=.3;G.lv=0}G.d=q*EDGE}
  if(!G.done){G.pts+=G.v*dt*(I.tuck?1.6:.6)*(G.v>16?1:0);
   /* glisse : elle se charge dans les virages, planche en travers. La relâcher libère une poussée selon le niveau atteint */
   if(sl){G.sp+=dt*G.v*(Math.abs(k)>.006?6:2);if(sb>.55&&!off&&G.t>G.cw)G.ch+=dt*smooth(.004,.012,Math.abs(k));const n=lvl(G.ch);if(n>G.cl){G.cl=n;snd.charge(n);rumble(70,.1,.2+.2*n);rig.zoom(-1.1*n);punchHud($('gl'),.12*n)}}
   else if(G.cl){const n=G.cl;G.cw=G.t+1.1;G.bo=Math.max(G.bo,SL[n][1]);G.v+=SL[n][2];G.cv=n;addEl([0,.05,.09,.15][n]);rig.zoom([0,2.2,4.5,8][n]);if(n===3&&!calm)time.stop(.035,.6,.16);gfx.flash(...[0,[1,.8,.2,.25],[1,.5,.12,.4],[.3,.65,1,.6]][n]);kickOff(n);snd.slip(n);gain('glisse',Math.min(G.sp,360),.5+.3*n,tr(['','Bonne glisse','Belle glisse','Énorme glisse !'][n]));G.sp=G.ch=G.cl=0}else G.sp=G.ch=0}
  /* fumée et éclats suivent la puissance que la gomme dissipe : freinage de la glisse × vitesse */
  if(sl){const W=clamp(6*sb*G.v/130,0,1.2);if((G.sm=(G.sm||0)+dt*(3+38*W))>1){G.sm=0;const th=trk.at(trk.th,G.s),u=G.v*.22;trk.pos(G.s+vary('px',-.38,.38),G.d+vary('pz',-.3,.3),tv);tv.y+=.10;vel.set(Math.sin(th)*u,.15,-Math.cos(th)*u);gfx.puff(tv,-.15+.75*W*W,0,vel,.55+.6*W);if((G.gk=(G.gk||0)+1)%4===0){const th=trk.at(trk.th,G.s),c=G.v*.6;vel.set(Math.sin(th)*c,.2,-Math.cos(th)*c);tv.y-=.08;gfx.burst('grit',tv,vel,1)}
    /* étincelles au ras du sol, sous les roues : leur couleur donne le niveau */if(G.cl&&!calm&&G.gk%2===0){const c=Math.cos(G.beta),z=Math.sin(G.beta),q=G.gk%4?.325:-.325,th=trk.at(trk.th,G.s),u=G.v*.55;trk.pos(G.s+q*c,G.d+q*z,tv);tv.y+=.06;vel.set(Math.sin(th)*u,.05,-Math.cos(th)*u);gfx.burst(SPK[G.cl],tv,vel,G.cl+1)}
    if(G.hand&&G.gk%5===0){trk.pos(G.s-.72,G.d+.3,tv);tv.y+=.03;gfx.puff(tv,-.2,1)}}
   if((G.mk=(G.mk||0)+G.v*dt)>.3){const c=Math.cos(G.beta),z=Math.sin(G.beta);if(Math.abs(z)>.3)for(const q of[-.325,.325])for(const e of[-.1,.1])gfx.mark(G.s+q*c-e*z,G.d+q*z+e*c,G.mk*1.12,G.psi);G.mk=0}}
 }
 G.top=Math.max(G.top,G.v);
 {/* accélérations ressenties, lissées sur un dixième de seconde */const u=Math.min(1,dt*13),a=G.fall?0:clamp((G.v-v0)/dt,-30,34);G.ax+=(a-G.ax)*u;if(G.fall)G.ay=0;G.av=-G.v*G.v*(trk.at(trk.g,G.s+2.5)-trk.at(trk.g,G.s-2.5))/5;if(G.fall)G.vs=G.v;
  if(!G.done&&!G.fall){const L=Math.abs(G.ay);
   /* virage tenu à la limite d'adhérence, sans glisser ni freiner : le corps encaisse, la figure compte */
   if(L>6.4&&!G.slide&&!I.brake&&Math.abs(G.d)<HALF)G.cr+=(L-3)*dt;else if(L<3.4||G.slide){if(G.cr>4.6){const q=clamp(G.cr/8,.5,1.5);addEl(.04*q);gain('virage',70,q,tr('Virage tenu'))}G.cr=0}
   /* paliers de vitesse */if(G.v*3.6>MS[G.ms]){G.ms++;gain('vitesse',60+40*G.ms,.6+.15*G.ms,MS[G.ms-1]+' km/h');punchHud($('kmh'),.3);snd.whoosh(vary('ws',-.5,.5),.5+.12*G.ms)}
   wake(dt,I)}else G.cr=0;
  bank(combo.tick(dt,Math.max(G.slide?.9:0,G.dr,smooth(17,25,G.v))))}
 /* l'adversaire freine pour les virages et reste à portée */
 const f=G.f;let kk=0;if(R.lac){/* pistes à lacets : il freine tard, au plus près de l'épingle */let vm=1e9;const pc=Math.min(10.6,DIFF[diff].pace*R.riv);for(let q=0;q<64;q+=4)vm=Math.min(vm,pc/Math.max(.004,Math.abs(trk.at(trk.k,f.s+q)))+9*Math.max(0,q-5));kk=DIFF[diff].pace/vm}else for(let q=0;q<40;q+=8)kk=Math.max(kk,Math.abs(trk.at(trk.k,f.s+q)));const gap=f.s-G.s,want=Math.min(25.5,Math.sqrt(DIFF[diff].pace/Math.max(kk,.004)))*clamp(.90-gap/150,DIFF[diff].floor,1.04)*DIFF[diff].rival,fk=trk.at(trk.k,f.s);
 f.sl=f.v>want+1.2&&Math.abs(fk)>.007?1:0;f.v+=clamp(want-f.v,-6,1.75)*dt;if(f.s>trk.len+45)f.v=Math.max(0,f.v-9*dt);f.s+=f.v*dt;let fd=clamp(fk*170,-3.2,3.2);
 {const dodge=(s,d)=>{if(s>f.s-3&&s<f.s+30&&Math.abs(d-fd)<2.3)fd=clamp(d+(d>0?-3.2:3.2),-4.6,4.6)};for(const c of cars)if(c.on)dodge(c.s,c.d);for(const q of sheep)dodge(q.s,q.d);for(const h of gfx.hz)if(h.on&&h.t==='work'&&f.s<h.s+h.len)dodge(Math.max(h.s-6,f.s),h.d)}spring(f,'d','vd',fd,1.7,1,dt);{const q=clamp(Math.atan2(f.vd,Math.max(f.v,6)),-.3,.3),w=(q-f.psi)/dt;f.psi+=(q-f.psi)*Math.min(1,dt*9);f.pw=(f.pw||0)+(clamp(w,-2,2)*.02-(f.pw||0))*Math.min(1,dt*6);spring(f,'lean','lv',clamp(Math.atan(fk*f.v*f.v/GE)+f.pw*3,-.62,.62),7,.8,dt);spring(f,'beta','bv',f.sl?Math.sign(fk||1)*1.2:0,f.sl?10:8,.7,dt)}if(f.push>0){const u=1-(f.push/.82)%1;f.push-=dt;if(u>.15&&u<.6)f.v+=4.2*dt}if(!f.t&&f.s>=trk.len)f.t=G.t;
 const ah=G.s>f.s;if(G.ahead!==null&&ah!==G.ahead&&!G.done&&G.t>3){if(ah){addEl(.20);rig.zoom(3.5);G.cheer=1;/* sortir de l'aspiration pour doubler vaut plus */gain('double',400,G.dr>.15?1.4:1,tr(WHO[1-pers].past))}else pop(tr('% te double',WHO[1-pers].name))}G.ahead=ah;
 /* gravillons : moins d'adhérence. Chantier : la barrière fait tomber, les cônes ralentissent */
 let gv=0;for(const h of gfx.hz)if(h.on){const x=G.s-h.s,y=G.d-h.d;if(h.t==='grav'){if(Math.abs(x)<h.len&&Math.abs(y)<h.w)gv=1}
  else if(x>-10&&x<h.len+1&&!G.fall&&G.safe<=0&&!G.done){const q=Math.sign(h.d),a=G.d*q;if(a>2.2&&x>-.1&&x<h.len)crash(tr('Chantier !'),'wall',{vs:G.v*.5,vx:-q*1.4,up:1.5,rot:[5,-q*1.6,q*2]});else if(x<0&&a>mix(5.9,2.35,clamp((x+9)/8.5,0,1))-.1&&!h.hit){h.hit=1;const J=impact(G.v*.2*1.6);G.v*=.80;rig.hit(.15+.4*J,-q*2*J,-1.5*J);rumble(90+90*J,.3+.4*J,.5);snd.hit('planche',.35+.6*J,q*.3);me.bV-=.6*J}
   /* les cônes volent pour de vrai ; chacun prend un peu de vitesse */if(!G.fall&&gfx.knock(h,G.s,G.d,G.v,G.vd)){snd.cone(clamp(G.v/22,.2,1),q*.4);rig.hit(.05+.10*G.v/25,-q*.6,0);if(x>0)G.v*=.97}}
  if(x<-20)h.hit=0}
 G.grav+=(gv-G.grav)*Math.min(1,dt*(gv?14:5));if(gv&&!G.fall)G.v-=1.6*dt;
 /* voitures et moutons */
 if(traffic&&!G.done&&(near-=dt)<0){near=mix(.9,2.4,Math.random())*DIFF[diff].every;spawn()}
 for(const c of cars)if(c.on){const ds=c.s-G.s,dd=Math.abs(c.d-G.d);c.v0??=c.v;/* les voitures freinent devant un skateur au sol */const stop=G.fall&&Math.abs(ds)<42&&dd<2.6&&(c.up?ds>1.5:ds<-1.5)&&!c.hit;const cv=Math.sign(c.v0)*Math.min(Math.abs(c.v0),Math.sqrt(6.5/Math.max(.004,Math.abs(trk.at(trk.k,c.s+(c.up?-9:9))))));/* elles contournent les chantiers */const wk=gfx.hz.find(h=>h.on&&h.t==='work'&&h.d*(c.up?-1:1)>0&&c.s>h.s-24&&c.s<h.s+h.len+24),sd=c.up?-1:1;let cd=sd*(wk?.95:2.7),go=Math.abs(cv);
  /* troupeau : elles ralentissent, le contournent par l'autre voie, et attendent si quelqu'un arrive en face */
  /* jamais une voiture et des moutons en même temps : tant qu'un skateur arrive sur le troupeau, elle attend bien avant ; déjà engagée, elle dégage */
  for(const h of herds){const q=c.up?c.s-h.b:h.a-c.s,stp=c.up?50:72;if(q<130&&q>h.a-h.b-60&&[G,G.f].some(o=>o.s<h.b+30&&o.s>h.a-430)){if(q>stp-8)go=Math.min(go,Math.sqrt(5*Math.max(0,q-stp)));else go=Math.max(go,11)}}
  for(const h of herds){const q=c.up?c.s-h.b:h.a-c.s;if(q>60||q<h.a-h.b-6)continue;const side=h.sg===sd;go=Math.min(go,Math.sqrt((side?20:42)+5*Math.max(0,q-3)));if(!side){if(q>0&&cars.some(o=>o.on&&o.up!==c.up&&Math.abs(o.d-c.d)<3&&o.s>h.a-24&&o.s<h.b+24))go=Math.min(go,Math.sqrt(6*Math.max(0,q-15)));continue}
   if(q<24)cd=-sd*1.2;const busy=q>5&&(cars.some(o=>o.on&&o.up!==c.up&&(c.up?o.s<c.s&&o.s>h.a-45:o.s>c.s&&o.s<h.b+45))||(c.up&&[G,G.f].some(o=>o.s<c.s-1&&o.s>h.a-50)));if(busy){go=Math.min(go,Math.sqrt(6*Math.max(0,q-11)));if(q<24)cd=sd*2.7}}
  for(const o of cars)if(o!==c&&o.on&&o.up===c.up){const q=(o.s-c.s)*sd;if(q>0&&q<26)go=Math.min(go,Math.abs(o.v)+Math.max(0,q-7)*.7)}
  const vt=stop?0:Math.sign(c.v0)*go,br=stop?11:Math.abs(vt)<Math.abs(c.v)?6:3;{const u=clamp((cd-c.d)*1.6,-2.4,2.4)*Math.min(1,Math.abs(c.v)/4);c.vd=(c.vd||0)+(u-(c.vd||0))*Math.min(1,dt*5);c.d+=c.vd*dt}c.v+=clamp(vt-c.v,-br*dt,br*dt);c.s+=c.v*dt;if(stop||(c.up&&ds>0&&ds<34&&dd<1.7&&!G.fall&&!G.done))snd.horn(clamp((c.d-G.d)*.2,-1,1),.9,stop?.3:.6);
  if(Math.abs(ds)<2.5&&dd<DIFF[diff].box&&!G.fall&&G.safe<=0){c.hit=true;crash(tr(c.up?'Klaxon !':'Pare-chocs !'),'car',c.up?{cv:Math.abs(c.v),vs:G.v*.18,vx:Math.sign(G.d-c.d||1)*2.6,up:2.4,rot:[-2.4,Math.sign(G.d-c.d||1)*3.6,Math.sign(G.d-c.d||1)*4],kick:2.5}:{vs:Math.abs(c.v)+1,vx:Math.sign(G.d-c.d||1)*1.4,up:1.8,rot:[4.6,Math.sign(G.d-c.d||1)*1.6,2.5]})}if(!c.passed&&ds<-.5){c.passed=true;if(dd<2.3&&!G.fall&&!G.done&&G.safe<=0){G.near++;/* souffle, coup de zoom et secousse vers la voiture */{const q=Math.sign(c.d-G.d)||1,/* distance qui restait avant le choc, et souffle selon le carré de la vitesse relative */m=clamp((2.3-dd)/(2.3-DIFF[diff].box),0,1),rv=Math.abs(c.v-G.v)/32,k2=clamp(.35+.65*m,0,1)*clamp(.45+.75*rv*rv,.4,1.25);snd.whoosh(q*.9,k2,.72-.30*Math.min(1,rv));rig.zoom(3+4.5*k2);rig.hit(.10+.22*k2*m,q*2.6*k2,0);G.gust=calm?0:.62*k2;G.duck=(m*.8+.2)*k2;G.dq=q;rumble(90+110*k2,.35*k2,.8*k2);if(m>.72&&!calm)time.stop(0,.48,.30);
   const th=trk.at(trk.th,G.s),u=(c.v+G.v)*.3;trk.pos(G.s-.6,(G.d+c.d)/2,tv);tv.y+=.2;vel.set(Math.sin(th)*u-Math.cos(th)*q*1.5,.8,-Math.cos(th)*u-Math.sin(th)*q*1.5);gfx.puff(tv,.2+.4*k2,1,vel,.8);gfx.burst(R.id==='melezes'?'leaf':'grit',tv,vel,Math.round(2+7*k2));addEl(.15+.10*m);gain('voiture',120,.6+m*.9+.3*rv,tr(m>.72?'À un cheveu !':m>.34?'Ras la portière':'Frôlée'))}}}if(ds<-40||c.s>trk.len+300){c.on=false;c.o.visible=false}}
 /* passer au milieu des moutons sans les toucher */if(G.v>10&&!G.fall&&!G.done&&G.safe<=0&&(G.ht=(G.ht||0)-dt)<0)for(const q of sheep){const x=q.s-G.s,y=Math.abs(q.d-G.d);if(x<-.9&&x>-1.6&&y<1.7){G.ht=2.5;const m=clamp((1.7-y)/.95,0,1);snd.baa(clamp(q.d-G.d,-1,1),.7+.5*m,vary('bb',360,470));addEl(.05+.05*m);rig.zoom(2+2*m);gain('mouton',90,.7+.7*m,tr('Saute-mouton !'));break}}
 for(const q of sheep)if(Math.abs(q.s-G.s)<.9&&Math.abs(q.d-G.d)<.72&&!G.fall&&G.safe<=0){snd.baa(0,1.2,430);crash(tr('Bêêê !'),'sheep',{vs:G.v*.8,up:1.5,rot:[6,(Math.random()<.5?-1:1)*1.2,(Math.random()-.5)*5],kick:.9})}
 if((G.bt=(G.bt??1)-dt)<0){G.bt=.7+Math.random()*1.6;const q=sheep.filter(q=>q.s-G.s>-12&&q.s-G.s<65);if(q.length){const o=q[Math.random()*q.length|0];snd.baa(clamp((o.d-G.d)*.15,-1,1),.8/(1+Math.abs(o.s-G.s)*.045),330+o.ph*16)}}
 if(!G.done&&G.s>=trk.len){G.done=true;G.win=!f.t;finish()}
}
function finish(){bank(combo.bank());const b=store.get(best(R.id),null),rec=!b||G.t<b.t;store.set(best(R.id),{t:rec?G.t:b.t,p:Math.max(b?.p||0,Math.round(G.pts))});const id=G;snd.end(G.win);
 setTimeout(()=>{if(G!==id||mode!=='play')return;setMode('end');$('eh').textContent=tr(G.win?'Tu as battu % !':'% gagne',WHO[1-pers].name);
 $('stats').replaceChildren(...[[fmt(G.t),rec?tr('nouveau record'):tr('record %',fmt(b.t))],[Math.round(G.pts).toLocaleString(getLang()),tr('points')],[Math.round(G.top*3.6)+' km/h',tr('vitesse max')],[G.near,tr('voitures frôlées')],[G.crashes,tr(G.crashes===1?'chute':'chutes')]].map(([x,y])=>{const d=document.createElement('div'),e=document.createElement('b');e.textContent=x;d.append(e,y);return d}));$('e1').focus()},1800)}
const fmt=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');

/* ---- Image ---- */
let hdOn=true,hdS=null;const hp=new T.Vector3;
let camS=null,camP=0,camF=0,menuT=0;const cp=new T.Vector3,look=new T.Vector3,look2=new T.Vector3;
/* le calcul avance par pas de 1/120 s, l'écran à son propre rythme : on dessine chacun là où il est vraiment à cet instant. Sans cela, le décor tremble */
function draw(dt){const a=mode==='play'||mode==='end'?acc:0,f=G.f,S=[G.s,G.d,f.s,f.d];G.s+=(G.vs||0)*a;G.d+=G.vd*a;f.s+=f.v*a;f.d+=f.vd*a;for(const c of cars)if(c.on){c.s0=c.s;c.d0=c.d;c.s+=c.v*a;c.d+=(c.vd||0)*a}
 try{paint(dt,mode==='play'||mode==='end'?dt*time.rate:dt)}finally{[G.s,G.d,f.s,f.d]=S;for(const c of cars)if(c.on){c.s=c.s0;c.d=c.d0}}}
/* dt : temps réel (caméra) ; wt : temps du monde, ralenti ou arrêté pendant un choc */
function paint(dt,wt){
 const I=mode==='play'?inp():{x:0},still=mode==='menu'||mode==='load',wait=still||G.cd>0,k=trk.at(trk.k,G.s);
 G.hand=G.slide&&Math.abs(G.beta)>.75&&G.v>9&&(G.cl>0||G.ch>.25)?1:0;G.cheer=Math.max(0,G.cheer-wt/.85);G.duck=(G.duck||0)*Math.exp(-wt/.22);const near_=G.f.s-G.s;me.pose(wt,{ax:G.ax,av:G.av,duck:G.duck,cheer:still||G.slide||I.tuck?0:G.cheer,bal:clamp((G.wb>0?.8:0)+(I.tuck?smooth(26,31,G.v)*.5:0)+G.grav*.6*smooth(8,18,G.v),0,1),hand:G.hand,crouch:wait?(I.tuck&&G.cd<.85&&mode==='play'?.5:.12):G.done||G.fall?.1:I.tuck?1:.25,beta:G.beta,lean:G.lean,speed:G.v,look:clamp(G.psi*-.6+trk.at(trk.k,G.s+14)*22+(G.dq||0)*G.duck*.9+(!still&&near_>-2.5&&near_<4?clamp((G.f.d-G.d)*.22,-.55,.55)*(1-Math.abs(near_)/5):0),-.8,.8),push:G.push,brake:I.brake&&G.v>1.5&&!G.done?1:0,rough:Math.abs(G.d)>HALF||G.grav>.4?1:0,air:G.done&&G.win?1:0});if(G.fall===1)me.rag(G.fo);else if(G.fall)me.rise(1-G.up/UP);still?me.place(trk,G.f.s,G.f.d,0):me.place(trk,G.s,G.d,G.psi);{const v=!(view===1&&!still&&!G.fall);if(v!==hdOn){hdOn=v;me.head(v)}me.fpv=!v;foe.fpv=false;if(v)hdS=null}foe.head(true);me.g.visible=!(G.safe>0&&G.t*9%1<.3);
 const f=G.f,fk=trk.at(trk.k,f.s);foe.pose(wt,{ax:0,hand:f.sl&&Math.abs(f.beta)>.8?1:0,crouch:wait?.05:f.sl?.3:Math.abs(fk)>.004?.35:.95,beta:f.beta,lean:wait?0:f.lean,speed:f.v,look:clamp(trk.at(trk.k,f.s+14)*22,-.7,.7),push:f.push,fall:0});still?foe.place(trk,G.s,G.d,0):foe.place(trk,f.s,f.d,f.psi);foe.g.visible=Math.abs(f.s-G.s)<260;for(const c of cars)if(c.on)for(const w of c.o.userData.w)w.visible=Math.abs(c.s-G.s)<70;
 for(const c of cars)if(c.on){trk.pos(c.s,c.d,c.o.position);c.o.position.y+=.01;c.o.rotation.y=-trk.at(trk.th,c.s)+(c.up?Math.PI:0)+(c.up?1:-1)*Math.atan((c.vd||0)/Math.max(3,Math.abs(c.v)));c.o.rotation.x=Math.atan(trk.at(trk.g,c.s))*(c.up?1:-1);c.r=(c.r||0)-Math.abs(c.v)*wt/c.o.userData.R;for(const w of c.o.userData.w)w.rotation.x=c.r}
 for(const q of sheep){const x=Math.abs(q.s-G.s);q.o.visible=x<300;if(x<60){q.o.rotation.z=Math.sin(menuT*.9+q.ph)*.012;gfx.dispDist(q.o,x)}else gfx.dispDist(q.o,99)}
 menuT+=dt;const e=1-Math.exp(-dt*7);let fov=55;if(!still&&cam.view?.enabled)cam.clearViewOffset();
 const o=rig.frame(dt,{v:G.fall?G.v*.6:G.v,ax:G.cd>0?0:G.ax,ay:G.ay,av:G.av,k:trk.at(trk.k,G.s+6+G.v*.75),tuck:I.tuck&&G.cd<=0?1:0,rough:G.fall||still?0:Math.max(G.grav,Math.abs(G.d)>HALF?.8:0),heat:combo.heat,boost:G.fall?0:clamp(G.bo/.4,0,1)});
 if(still){const a=calm?0:Math.sin(menuT*.16)*.5;const po=innerWidth<innerHeight?clamp((.86-innerWidth/innerHeight)*7.5,0,3.2):0;/* écran étroit : on recule pour garder les deux skateurs */trk.pos(7.6+po,-.1+a*(po?.5:1),cp);cp.y+=.95+po*.08;trk.pos(2,.35,look);look.y+=1.12;cam.position.copy(cp);cam.lookAt(look);const w=innerWidth,h=innerHeight;fov=w<h?62:w<900?46:42;cam.setViewOffset(w,h,0,h*(w<h?.15:w<=1080?.13:.10),w,h)}
 else if(view===1&&!G.fall){/* casque : la caméra suit la vraie tête, les gants passent devant */
  me.g.updateMatrixWorld(true);me.bones[2].getWorldPosition(hp);trk.pos(G.s,G.d,cp);hp.sub(cp);if(!hdS){hdS=hp.clone();trk.pos(G.s+14,G.d,look2)}else hdS.lerp(hp,1-Math.exp(-dt*11));const sb=Math.abs(Math.sin(G.beta)),H=[mix(0,-.16,Math.max(sb,.6*smooth(0,1,G.tk||0))),.12+.05*sb,-.25,16],th=trk.at(trk.th,G.s)+G.psi;cp.add(hdS);cp.x-=Math.sin(th)*H[0];cp.z+=Math.cos(th)*H[0];cp.y+=H[1];
  trk.pos(G.s+14,G.d+Math.tan(G.psi)*9,look);look.y+=H[2];cam.position.copy(cp);look2.lerp(look,Math.min(1,e*1.6));/* pendant le décompte : un regard sur la planche, puis sur la route */look.copy(look2);if(G.cd>0&&!calm){trk.pos(G.s+1.9,G.d,tv);look.lerp(tv,smooth(.7,1.7,G.cd)*.8)}cam.lookAt(look);cam.rotateZ(-G.lean*.30+o.rz);cam.rotateX(o.pitch*1.4+o.rx);cam.rotateY(o.ry);cam.translateX(o.x*.6+o.sx);cam.translateY(o.y+o.sy);fov=o.fov+H[3]}
 else if(view===2&&!G.fall){/* ras du sol : à hauteur de roue, décalée vers l'intérieur du virage pour garder la route en vue */
  if(camS===null){camS=G.d;camP=0}camS+=(G.d-camS)*(1-Math.exp(-dt*7));camP+=(G.psi-camP)*(1-Math.exp(-dt*3.2));const back=clamp(o.back-.95,1.7,3),sd=clamp(.42+o.side*.9,-.75,.75);trk.pos(G.s-back,clamp(camS+sd-Math.sin(camP)*back*.75,-6,6),cp);cp.y+=.34+Math.max(0,o.y+o.sy);trk.pos(G.s+6,camS+sd*.35+Math.sin(camP)*4.5+o.side*.7,look);look.y+=.86;
  cam.position.copy(cp);look2.copy(look);cam.lookAt(look);cam.rotateZ(o.roll*1.3+o.rz);cam.rotateX(o.pitch*.6+o.rx);cam.rotateY(o.ry);cam.translateX((o.x+o.sx)*.6);fov=o.fov+4}
 else{if(camS===null){camS=G.d;camP=0}/* la caméra a de la masse : elle traîne derrière le cap et l'accélération */camS+=(G.d-camS)*(1-Math.exp(-dt*5));camP+=(G.psi-camP)*(1-Math.exp(-dt*3.2));camF+=((G.fall?1.1:0)-camF)*(1-Math.exp(-dt*2.5));const back=clamp(o.back,2.4,4.6)+camF;trk.pos(G.s-back,clamp(camS-Math.sin(camP)*back*.75,-6,6),cp);cp.y+=1.30-o.low+o.y+o.sy;trk.pos(G.s+7.2+G.v*.06,camS*.86+Math.sin(camP)*5.5+o.side,look);look.y+=.80;cam.position.copy(cp);look2.copy(look);cam.lookAt(look);cam.rotateZ(o.roll+o.rz);cam.rotateX(o.pitch+o.rx);cam.rotateY(o.ry);cam.translateX(o.x+o.sx);fov=o.fov}
 /* ouverture : la caméra part de face, au ras du sol, et passe derrière pendant le décompte */
 if(!still&&mode==='play'&&G.cd>0&&!calm&&view!==1){const u=smooth(0,1,1-(G.cd-.1)/2.3),an=u*Math.PI,rr=mix(2.5,view===2?2.05:3.0,u);trk.pos(G.s+Math.cos(an)*rr,G.d-Math.sin(an)*2.7*(G.d>0?1:-1)-(1-u)*.35,cp);cp.y+=mix(.55,view===2?.34:1.30,u*u);trk.pos(G.s+mix(0,8,smooth(.55,1,u)),G.d*mix(1,.86,u),look);look.y+=mix(1.18,.75,smooth(.5,1,u));cam.position.copy(cp);look2.copy(look);cam.lookAt(look);fov=mix(38,56,u);cam.fov=fov;cam.updateProjectionMatrix()}
 gfx.focus(still?cam.position.distanceTo(look):G.cd>0?3.1:G.fall?4.8:6,still?.9:mode==='end'?.9:view===1&&!G.fall?0:G.cd>0&&!calm?clamp(G.cd*.9,0,1):G.fall===1?.45:0);
 G.gust=(G.gust||0)*Math.exp(-wt/.22);
 gfx.wind(still||calm||G.fall?0:Math.max(G.dr*.16,clamp(G.bo/.4,0,1)*.5,(G.gust||0)*.6,.10*combo.heat*smooth(16,26,G.v)),wt,G.v);
 if(innerWidth<innerHeight&&!still)fov+=16;if(Math.abs(cam.fov-fov)>.05){cam.fov+=(fov-cam.fov)*(still?1:1-Math.exp(-dt*18));cam.updateProjectionMatrix()}
 snd.frame(dt,{on:mode==='play'||mode==='end',draft:G.dr,boost:clamp(G.bo/.4,0,1),t:menuT,rate:time.rate,ax:G.ax,ay:G.ay,charge:G.cl,heat:combo.heat,foe:Math.abs(G.f.s-G.s),left:trk.len-G.s,done:G.done,rough:G.grav,v:G.v,tuck:I.tuck,slide:Math.sin(G.beta),off:Math.abs(G.d)>HALF||G.grav>.4,brake:I.brake&&G.v>1.5,air:G.fall===1,scrape:G.fo&&G.fo.p.pel.y<.35?G.fo.speed:0,road:R.id,cars:cars.filter(c=>c.on).map(c=>{const ds=c.s-G.s,dist=Math.hypot(ds,c.d-G.d);return{dist,pan:(c.d-G.d)/(dist*.35+1.5),vr:Math.sign(ds)*(c.v-G.v),v:Math.abs(c.v),van:c.o.userData.van}})});
 gfx.render(dt,G.s,G.d,calm||still?0:G.v,wt,G.fall?0:clamp(G.bo/.4,0,1))}
const mapc=$('map').getContext('2d');let hudN=0;
/* n'écrit dans la page que ce qui change */const put=(e,t)=>{t=String(t);if(e.t_!==t)e.textContent=e.t_=t};
function hud(){if(hudN++%3)return;bendHud();{const e=$('elan'),n=Math.floor(G.el*3+.001);e.style.setProperty('--e',G.el.toFixed(3));$('tb').style.setProperty('--e',G.el.toFixed(3));e.classList.toggle('ok',n>0);$('tb').classList.toggle('ok',n>0);$('tb').classList.toggle('mid',G.el>.56);e.classList.toggle('run',G.bo>0);$('asp').classList.toggle('on',G.dr>.35&&!G.fall&&!G.done);const g=$('gl');g.dataset.n=G.cl;g.classList.toggle('on',!!G.slide&&G.ch>.05&&!G.fall);g.style.setProperty('--g',Math.min(1,G.ch/SL[3][0]).toFixed(3))}put($('kmh'),Math.round(G.v*3.6));/* le compteur de points roule jusqu'à sa valeur */G.shown+=(G.pts-G.shown)*(G.pts-G.shown<1?1:.22);put($('pts'),Math.round(G.shown).toLocaleString(getLang()));{const e=$('cb'),o=combo.pot>0;e.classList.toggle('on',o);if(o){put($('mult'),'×'+combo.mult);put($('pot'),combo.pot.toLocaleString(getLang()));e.style.setProperty('--t',clamp(combo.t/combo.T,0,1).toFixed(3));e.style.setProperty('--z',(1+.35*combo.heat).toFixed(3));e.dataset.h=combo.heat>.66?2:combo.heat>.33?1:0;e.classList.toggle('low',combo.t<1.6)}}put($('clk'),fmt(G.t));const q=G.s-G.f.s;$('gap').textContent=G.done?'':`${WHO[1-pers].name} ${tr(q>0?'% m derrière':'% m devant',Math.round(Math.abs(q)))}`;$('km').textContent=G.s<trk.len?((trk.len-G.s)/1000).toLocaleString(getLang(),{minimumFractionDigits:1,maximumFractionDigits:1})+' km':R.no;
 const x=mapc;x.clearRect(0,0,240,320);x.save();x.translate(120,262);const th=trk.at(trk.th,G.s+20);x.rotate(-th);const X=trk.at(trk.x,G.s),Z=trk.at(trk.z,G.s),z=.92,pt=(s,d=0)=>{trk.pos(s,d,tv);return[(tv.x-X)*z,(tv.z-Z)*z]};
 for(const[w,c]of[[17,'#12202a99'],[9,'#fffaf0']]){x.beginPath();for(let s=G.s-40;s<G.s+270;s+=8)x.lineTo(...pt(Math.min(s,trk.len)));x.lineWidth=w;x.strokeStyle=c;x.lineCap=x.lineJoin='round';x.stroke()}
 /* virages serrés en rouge */x.lineWidth=9;x.strokeStyle='#e2574c';x.lineCap='butt';for(let s=G.s-40;s<Math.min(G.s+270,trk.len);s+=6)if(Math.abs(trk.at(trk.k,s+3))>1/46){x.beginPath();x.moveTo(...pt(s-.8));x.lineTo(...pt(s+3));x.lineTo(...pt(s+6.8));x.stroke()}
 const dot=(s,d,c,r)=>{if(s<G.s-45||s>G.s+270)return;x.beginPath();x.arc(...pt(s,d*2),r,0,7);x.fillStyle=c;x.fill();x.lineWidth=2;x.strokeStyle='#12202a';x.stroke()};
 for(const c of cars)if(c.on)dot(c.s,c.d,'#d8342b',7);for(const q of sheep)dot(q.s,q.d,'#fff',4);for(const h of gfx.hz)if(h.on)dot(h.s,h.d*.6,h.t==='work'?'#f08a1c':'#a58f6d',5);dot(G.f.s,G.f.d,'#2f7fb0',9);dot(G.s,G.d,'#ffc928',11);x.restore()}
/* compteur d'images par seconde : moyenne et pires images des deux dernières secondes */
let showFps=store.get('fps',false),ft=[],fpsN=0;
function fps(real){if(!showFps||!(real>0)||real>1)return;ft.push(real);let s=0;for(const x of ft)s+=x;while(s>2&&ft.length>2)s-=ft.shift();if(fpsN++%15)return;const w=[...ft].sort((a,b)=>b-a),n=Math.max(1,Math.ceil(w.length*.05));let q=0;for(let i=0;i<n;i++)q+=w[i];
 const f=ft.length/s,c=$('c'),e=$('fps');e.textContent=Math.round(f)+' '+tr('images/s')+'\n'+tr('creux')+' '+Math.round(n/q)+'\n'+c.width+' × '+c.height;e.dataset.l=f>=50?'ok':f>=30?'mid':'low'}
/* vues : poursuite, casque, ras du sol */
const VIEWS=['poursuite','casque','ras du sol'],turnView=()=>{view=(view+1)%3;store.set('view',view);const e=$('vw');e.textContent=tr('Vue : '+VIEWS[view]);replay(e,'on');labels()};
/* annonce des virages : active d'office en Facile, au choix ailleurs */
const callsOn=()=>calls??diff===0;let bd=[],bT=null,bShown=null;
const bendIcon=b=>{const a=b.deg*Math.PI/180,R=8,s=b.q,x0=20-s*(b.deg>120?8:4),cx=x0+s*R,y=22,X=cx-s*R*Math.cos(a),Y=y-R*Math.sin(a),dx=s*Math.sin(a),dy=-Math.cos(a),L=b.deg>120?9:8,ex=X+dx*L,ey=Y+dy*L,h=(q)=>`${(ex-6.5*(dx*Math.cos(q)-dy*Math.sin(q))).toFixed(1)} ${(ey-6.5*(dx*Math.sin(q)+dy*Math.cos(q))).toFixed(1)}`;return`<path d="M${x0} 37V${y}A${R} ${R} 0 0 ${s>0?1:0} ${X.toFixed(1)} ${Y.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}M${h(.7)}L${ex.toFixed(1)} ${ey.toFixed(1)}L${h(-.7)}"/>`};
function bendHud(){if(bT!==trk){bT=trk;bd=bends(trk);for(const b of bd){const q=trk.signs?.find(q=>q.at===b.a0);if(q)b.vc=Math.min(b.vc,q.vc)}}
 /* passé le milieu d'un virage, c'est le suivant qui compte s'il arrive tout de suite */const n=bd.findIndex((b,i)=>G.s<b.b-6&&!(bd[i+1]&&G.s>(b.a0+b.b)/2&&bd[i+1].a0-G.s<G.v*2.6)),e=$('bend'),b=bd[n],m=b?b.a0-G.s:1e9,on=!!b&&callsOn()&&G.cd<=0&&!G.fall&&!G.done&&m<clamp(G.v*5,70,130);e.classList.toggle('on',on);if(!on)return;
 if(bShown!==b){bShown=b;$('bi').innerHTML=bendIcon(b);put($('bv'),b.vc)}put($('bt'),tr((b.pin?'Épingle':'Virage')+(b.q>0?' à droite':' à gauche')));put($('bm'),m>4?Math.ceil(m/5)*5+' m · '+b.deg+'°':b.deg+'°');
 /* vert : bonne vitesse ; orange : il faut ralentir ; rouge : il n'y a presque plus la place */
 const v=b.vc/3.3+1.2,need=(G.v*G.v-v*v)/9;const l=G.v<=v?'ok':(m>0?need>m:G.v>v*1.18)?'hot':'slow';if(e.dataset.l!==l)e.dataset.l=l}
const togFps=()=>{showFps=!showFps;store.set('fps',showFps);ft=[];fpsN=0;labels()};
let last=0,acc=0;
function loop(t){requestAnimationFrame(loop);const real=(t-last)/1000||0;last=t;fps(real);readPad();if(mode==='pause'||mode==='load'||window.devaleTest)return;const dt=Math.min(real,.1);
 if(mode==='play'||mode==='end'){/* arrêt sur image puis ralenti au moment du choc */acc+=dt*time.tick(dt);while(acc>=1/120){step(1/120);acc-=1/120}for(const c of late)delete K[c];late.clear();fresh.clear();hud()}draw(dt);
 /* si la machine peine : d'abord la définition, puis la qualité ; elle remonte quand ça va mieux */
 gov.tick(real)}

/* ---- Menus et commandes ---- */
function setMode(m){mode=m;opts(false);document.body.classList.toggle('play',m==='play');for(const i of['menu','pause','end'])$(i).hidden=i!==m;for(const q in K)delete K[q]}
const start=()=>{snd.init();snd.song();reset();near=1.5;setMode('play');pop('3',hint());document.activeElement?.blur()},toMenu=()=>{reset();setMode('menu');roads()};
function roads(){$('roads').innerHTML=ROADS.map((r,i)=>{const t=r.t??=makeTrack(r);let p='',a=1e9,b=-1e9;const n=(r.len+PRE)/ST|0;for(let j=PRE/ST;j<n;j+=10){a=Math.min(a,t.x[j]);b=Math.max(b,t.x[j])}const h=t.z[PRE/ST]-t.z[n-1];for(let j=PRE/ST;j<n;j+=10)p+=((t.x[j]-a)/(b-a)*28+3).toFixed(1)+','+((t.z[PRE/ST]-t.z[j])/h*52+3).toFixed(1)+' ';
 /* longueur, dénivelé, épingles : mesurés sur la route elle-même */const q=r.q??=[r.len/1000,Math.round((t.at(t.y,0)-t.at(t.y,r.len))/5)*5,bends(t).filter(b=>b.pin).length],B=store.get(best(r.id),null),N=(x,d)=>x.toLocaleString(getLang(),{minimumFractionDigits:d,maximumFractionDigits:d});
 return`<button data-i="${i}" aria-pressed="${i===sel}" style="background-image:url(./a/card_${r.id}.webp)"><svg viewBox="0 0 34 58" aria-hidden="true"><polyline points="${p}" fill="none" stroke="#12202a" stroke-opacity=".55" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${p}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg><b class="n"><i>${tr(r.name)}</i><i>${tr(r.ab)}</i></b><span class="q"><i>${N(q[0],1)} km</i><i>−${q[1]} m</i><i>${tr('% épingles',q[2])}</i></span><span class="r">${B?tr('Record %',fmt(+B.t)):tr('Pas encore de temps')}</span></button>`}).join('');info()}
/* la ligne au-dessus de la barre : route choisie, record, adversaire */
function info(){const r=ROADS[sel],e=$('info'),b=document.createElement('b');b.textContent=tr(r.name);e.replaceChildren(b,' '+tr(r.sub)+' · '+tr('contre %',WHO[1-pers].name))}
const opts=o=>{$('opts').hidden=!o;$('cog').setAttribute('aria-expanded',o)};$('cog').onclick=e=>{e.stopPropagation();opts($('opts').hidden)};
$('menu').addEventListener('click',e=>{if(!e.target.closest('#opts'))opts(false)});
const labels=()=>{$('fpsb').textContent=tr('Images/s : '+(showFps?'oui':'non'));$('fps').hidden=!showFps;$('mus').textContent=tr('Musique : '+(music?'oui':'non'));for(const b of document.querySelectorAll('#diff button'))b.setAttribute('aria-pressed',+b.dataset.v===diff);$('qual').textContent=tr('Qualité : '+(tier==='haute'?'haute':'légère'));$('traf').textContent=tr('Voitures : '+(traffic?'oui':'non'));$('snd').textContent=tr('Son : '+(mute?'non':'oui'))+'';$('camb').textContent=tr('Caméra : '+['fixe','douce','vive'][camL]);$('vueb').textContent=tr('Vue : '+VIEWS[view]);$('virb').textContent=tr('Annonce des virages : '+(callsOn()?'oui':'non'));for(const b of $('lang').children)b.setAttribute('aria-pressed',b.dataset.l===getLang());about()};
$('roads').onclick=e=>{const b=e.target.closest('button');if(!b||+b.dataset.i===sel)return;sel=+b.dataset.i;store.set('road',sel);roads();load(ROADS[sel]);document.querySelector(`[data-i="${sel}"]`).focus()};
$('go').onclick=$('again').onclick=$('e1').onclick=start;$('quit').onclick=$('e2').onclick=toMenu;$('res').onclick=()=>setMode('play');
$('traf').onclick=()=>{traffic=!traffic;store.set('traffic',traffic);labels()};const togMute=()=>{mute=!mute;store.set('mute',mute);snd.setMute(mute);labels()};$('snd').onclick=togMute;
$('fpsb').onclick=togFps;addEventListener('keydown',e=>{if(e.key.toLowerCase()==='f'&&!e.repeat&&!e.ctrlKey&&!e.metaKey)togFps()});
$('camb').onclick=()=>{camL=(camL+2)%3;calm=camL===0;rig.k=[0,.5,1][camL];store.set('cam',camL);labels()};
$('vueb').onclick=$('tv').onclick=()=>turnView();$('virb').onclick=()=>{calls=!callsOn();store.set('virages',calls);labels()};
$('mus').onclick=()=>{music=!music;store.set('music',music);snd.setMusic(music);labels()};
$('diff').onclick=e=>{const b=e.target.closest('button');if(!b)return;diff=+b.dataset.v;store.set('diff',diff);labels();roads();reset()};
$('who').onclick=e=>{const b=e.target.closest('button');if(!b)return;pers=+b.dataset.w;store.set('perso',pers);cast()};
$('lang').replaceChildren(...LANGS.map(([l,n])=>{const b=document.createElement('button');b.dataset.l=b.lang=l;b.textContent=n;return b}));
$('lang').onclick=e=>{const l=e.target.closest('button')?.dataset.l;if(!l||l===getLang())return;store.set('lang',l);setLang(l);labels();roads();load(R)};
/* ---- À propos : la version vient de la dernière publiée sur GitHub, gardée six heures en mémoire ---- */
let rel=store.get('version',null),relS='';
function about(){const m=document.querySelector('meta[name=apercu]')?.content,v=rel?.v||m;$('ver').textContent=v?tr('Version %',v):relS?tr('Version indisponible hors connexion'):tr('Recherche de la version…')}
async function version(){if(rel&&Date.now()-rel.at<216e5)return;try{const r=await fetch('https://api.github.com/repos/flipstim/tuckline/releases/latest',{headers:{accept:'application/vnd.github+json'},signal:AbortSignal.timeout(6000)});if(!r.ok)throw 0;const v=String((await r.json()).tag_name||'').replace(/^v/,'');if(!/^\d+\.\d+/.test(v))throw 0;rel={v,at:Date.now()};store.set('version',rel)}catch{relS='non'}about()}
$('abt').onclick=()=>{opts(false);$('about').showModal();about();version()};$('abx').onclick=()=>$('about').close();$('about').onclick=e=>{if(e.target===$('about'))$('about').close()};$('about').addEventListener('close',()=>$('cog').focus());
$('qual').onclick=()=>{tier=tier==='haute'?'legere':'haute';store.set('tier',tier);gfx.init(tier);build(R);labels()};
$('full').onclick=()=>{const p=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();p?.catch?.(()=>{})};
const pause=()=>{if(mode==='play'&&!G.done){setMode('pause');$('res').focus();snd.suspend()}};for(const i of['res','again','quit'])$(i).addEventListener('click',()=>snd.resume());
addEventListener('keydown',e=>{if(mode==='play'){if(/^(Arrow|Space)/.test(e.code))e.preventDefault();K[e.code]=true;if(e.repeat)return;fresh.add(e.code);late.delete(e.code);if(e.code==='KeyP'||e.code==='Escape')pause();if(/^[vc]$/i.test(e.key)&&!e.ctrlKey&&!e.metaKey)turnView();if(e.key.toLowerCase()==='m'||e.code==='KeyM')togMute();if(e.code==='KeyR')start();if(e.code==='KeyE')boost()}
 else if(mode==='menu'&&!e.repeat){if(e.key==='Escape'&&!$('opts').hidden){opts(false);$('cog').focus()}else if(e.key==='Enter'&&!$('about').open&&document.activeElement===document.body){e.preventDefault();start()}}
 else if(mode==='pause'&&!e.repeat&&(e.code==='KeyP'||e.code==='Escape'))$('res').click()});
/* un appui plus bref qu'une image compte quand même */addEventListener('keyup',e=>{if(fresh.has(e.code))late.add(e.code);else delete K[e.code]});addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>document.hidden&&pause());
if(matchMedia('(pointer:coarse)').matches)document.body.classList.add('touch');addEventListener('touchstart',()=>document.body.classList.add('touch'),{once:true,passive:true});
/* gauche et droite : le pouce peut glisser d'un bouton à l'autre sans se lever */
{const L=$('tl'),Rr=$('tr'),set=x=>{const q=x<(L.getBoundingClientRect().right+Rr.getBoundingClientRect().left)/2;for(const[b,c,o]of[[L,'ArrowLeft',q],[Rr,'ArrowRight',!q]]){o?K[c]=true:delete K[c];b.classList.toggle('on',o)}},off=()=>{for(const[b,c]of[[L,'ArrowLeft'],[Rr,'ArrowRight']]){delete K[c];b.classList.remove('on')}};let id=null;for(const b of[L,Rr]){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);id=e.pointerId;set(e.clientX)};b.onpointermove=e=>{if(e.pointerId===id)set(e.clientX)};b.onpointerup=b.onpointercancel=e=>{if(e.pointerId===id){id=null;off()}}}}
$('tb').onpointerdown=e=>{e.preventDefault();boost()};
for(const[i,c]of[['tu','ArrowUp'],['tk','ArrowDown'],['ts','Space']]){const b=$(i);b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);K[c]=true;b.classList.add('on')};b.onpointerup=b.onpointercancel=()=>{delete K[c];b.classList.remove('on')}}$('tp').onclick=pause;
$('c').addEventListener('webglcontextlost',e=>{e.preventDefault();fail(tr('L’affichage 3D s’est interrompu. Recharge la page.'))});


window.devale={rig,time,combo,crash,boost,snd,get riders(){return[me,foe]},step,draw,hud,K,get G(){return G},get trk(){return trk},get cars(){return cars},get sheep(){return sheep},get herds(){return herds},cam,gfx};
/* ---- Écran de chargement : le petit skateur descend la route au fil de la progression ---- */
const fail=t=>{const L=$('load');L.hidden=false;L.classList.remove('off');L.classList.add('err');$('say').textContent=t};
const TIPS=['Accroupis-toi en ligne droite, relève-toi avant le virage : en schuss, on ne tourne presque pas.','Tiens la glisse dans l’épingle : jaune, orange, puis bleu. Plus tu tiens, plus tu repars fort.','Le chiffre sous le panneau donne la vitesse conseillée dans le virage.','Frôle les voitures sans les toucher : ça rapporte des points.','Les moutons ont toujours priorité.','Appuie sur schuss pile au signal pour un départ parfait.','Reste derrière ton adversaire : l’aspiration te fait accélérer.','Frôle, glisse et double pour remplir l’élan, puis dépense-le en ligne droite.','Enchaîne les figures : les points restent en jeu tant que le combo dure. Une chute, et la cagnotte est perdue.','Varie les figures : refaire toujours la même rapporte de moins en moins.','Trop dur ? Le mode Facile t’aide à tenir les virages.'];
const bar={k:0,to:0,on:true,n:Math.random()*TIPS.length|0,set(p){this.to=Math.max(this.to,p);$('say').textContent=tr('On monte au col…')+' '+Math.round(this.to*100)+' %'},
 put(k){this.k=k;const P=$('rt0'),l=P.getTotalLength(),a=P.getPointAtLength(l*k),b=P.getPointAtLength(Math.min(l,l*k+3)),c=P.getPointAtLength(Math.max(0,l*k-3)),dx=b.x-c.x,dy=b.y-c.y;$('rt1').setAttribute('stroke-dasharray',(k*100).toFixed(2)+' 200');$('sk').setAttribute('transform',`translate(${a.x.toFixed(1)} ${a.y.toFixed(1)})`);
  /* il se retourne dans les épingles et penche avec la route */this.dir=Math.abs(dx)>1.2?Math.sign(dx):this.dir||1;$('sk1').setAttribute('transform',`scale(${this.dir} 1) rotate(${clamp(dy*this.dir*3,-18,18).toFixed(1)})`)},
 tip(){const e=$('tip');e.style.opacity=0;setTimeout(()=>{e.textContent=tr(TIPS[bar.n++%TIPS.length]);e.style.opacity=1},e.textContent?350:0)}};
(function go(){if(!bar.on)return;requestAnimationFrame(go);if(bar.to-bar.k>.0005)bar.put(bar.k+(bar.to-bar.k)*.14)})();bar.tip();const tipT=setInterval(bar.tip,5000);
/* rend la main au navigateur entre deux gros calculs, pour que la route avance */
const step1=p=>{bar.set(p);return new Promise(r=>setTimeout(r,60))};
(async()=>{
 try{await gfx.load(p=>bar.set(p*.78));await step1(.80);gfx.init(tier);await step1(.84);
  duo=WHO.map(w=>{const r=new gfx.Rider(w.kind);gfx.moving(r.g);return r});cast();gfx.init(tier);cars=Array.from({length:7},(_,i)=>({o:gfx.makeCar(i),s:0,d:0,v:0,on:false}));cars.forEach(c=>{c.o.visible=false;gfx.moving(c.o)});
  await step1(.88);build(ROADS[sel]);reset();labels();roads();await step1(.96);draw(.016);await step1(1);await new Promise(r=>setTimeout(r,250));setMode('menu');requestAnimationFrame(loop);
  /* fondu une fois le jeu fluide derrière l'image */await new Promise(r=>setTimeout(r,150));$('load').classList.add('off');setTimeout(()=>{$('load').hidden=true;bar.on=false;clearInterval(tipT)},calm?0:1150)
 }catch(e){console.error(e);fail(tr('Le jeu n’a pas pu démarrer. Il a besoin de WebGL 2 et d’une connexion pour charger ses décors. Recharge la page pour réessayer.'))}})();
