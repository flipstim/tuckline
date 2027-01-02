/* Tutoriel : une courte route sans voitures, sans moutons et sans adversaire, et quatre gestes à réussir un par un */
import {clamp} from './track.js';

/* tracé voulu : [angle, rayon] pour un virage, [0, longueur] pour un bout droit. Il reprend le décor de la route r */
export const school=r=>({...r,id:'ecole',school:1,or:0,name:'Première descente',seed:23,len:770,lac:null,
 plan:[[.80,62],[0,8],[-1.55,62],[0,150],[1.25,52],[0,84],[.72,52],[0,26],[-2.42,26],[0,400]]});

/* a : d'où l'on repart après une chute ou un oubli ; b : là où le geste doit être réussi */
export const STEPS=[
 {a:8,b:222,say:()=>'Tourne pour suivre la route, à droite puis à gauche',keys:['G','D'],
  run(m,G,I,dt){if(I.x>.3)m.d+=dt;if(I.x<-.3)m.g+=dt;return m.g>.35&&m.d>.35&&G.s>150}},
 {a:212,b:432,say:m=>m.p?'Relève-toi pour tourner : en schuss, on file tout droit':'Ligne droite : reste accroupi pour prendre de la vitesse',keys:m=>m.p?['G','D']:['S'],
  run(m,G,I,dt){if(I.tuck&&!m.p)m.t+=dt;if(m.t>1.5&&G.s>318||G.s>352)m.p=1;return m.t>1.2&&G.s>404&&!I.tuck}},
 {a:424,b:512,say:()=>'Trop vite pour un virage ? Freine du pied jusqu’à 25 km/h',keys:['F'],
  run(m,G,I,dt){if(I.brake)m.t+=dt;return m.t>.35&&G.v<25.5/3.6}},
 {a:512,b:668,say:m=>m.n?'Maintenant, relâche : tu repars plus vite':'Épingle : tiens la glisse et tourne à gauche',keys:m=>m.n?[]:['X','G'],
  run(m,G){if(G.cl>m.n)m.n=G.cl;return m.n>0&&!G.slide&&G.bo>0}}];

export class Lesson{
 constructor(){this.i=0;this.again()}
 get step(){return STEPS[this.i]}
 /* recommence l'étape en cours */
 again(){this.m={g:0,d:0,t:0,p:0,n:0};this.ok=0;this.down=0}
 /* rend 'bien' quand le geste est réussi, 'suite' à l'étape suivante, 'encore' s'il faut la reprendre, 'fin' à la dernière */
 tick(dt,G,I){if(this.end)return;const S=this.step;
  if(this.ok){this.ok+=dt;if(G.fall){if((this.down+=dt)>1.2){/* une chute après coup ne coûte rien */this.down=0;if(this.i<STEPS.length-1){this.i++;this.again();return'encore'}this.end=1;return'fin'}return}
   if(this.i===STEPS.length-1){if(this.ok>2.6){this.end=1;return'fin'}}else if(this.ok>1.1){this.i++;this.again();return'suite'}return}
  if(G.fall){if((this.down+=dt)>1.3){this.again();return'encore'}return}
  if(S.run(this.m,G,I,dt)){this.ok=dt;return'bien'}
  if(G.s>S.b){this.again();return'encore'}}
 get text(){return this.step.say(this.m)}
 get keys(){const k=this.step.keys;return typeof k==='function'?k(this.m):k}
 get start(){return clamp(this.step.a,0,1e4)}}

/* nom des commandes selon l'appareil ; les boutons tactiles s'éclairent à l'écran */
export const KEYS={clavier:{G:'←',D:'→',S:'↑',F:'↓',X:'espace'},manette:{G:'◄ stick',D:'stick ►',S:'A',F:'B',X:'X'},tactile:{G:'tl',D:'tr',S:'tu',F:'tk',X:'ts'}};
