/* Ressenti : tout ce qui traduit la physique en caméra, en temps et en récompenses.
   Rien ici ne touche à la conduite. Chaque effet part d'une grandeur mesurée (accélération, énergie d'un choc, distance). */
const cl=(x,a,b)=>Math.min(b,Math.max(a,x)),sm=(a,b,x)=>{const t=cl((x-a)/(b-a),0,1);return t*t*(3-2*t)};
/* variation sans répétition : suite du nombre d'or, deux tirages voisins sont toujours éloignés */
const bag={};
export const vary=(k,a=0,b=1)=>{const x=bag[k]=((bag[k]??Math.random())+.618034+(Math.random()-.5)*.12+1)%1;return a+(b-a)*x};
/* énergie d'un choc -> 0..1, avec saturation douce. dv : vitesse perdue d'un coup, en m/s */
export const impact=dv=>1-Math.exp(-Math.max(0,dv)/9);
/* ressort amorti, stable même si l'image rame */
export class Spring{constructor(w,z,x=0){this.w=w;this.z=z;this.x=x;this.v=0}
 to(t,dt){for(let n=Math.max(1,Math.ceil(dt*this.w/.35)),h=dt/n;n>0;n--){this.v+=(this.w*this.w*(t-this.x)-2*this.z*this.w*this.v)*h;this.x+=this.v*h}return this.x}
 set(x){this.x=x;this.v=0}}
/* bruit lisse à une dimension : bouge sans à-coup, contrairement à un tirage par image */
const h1=n=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return(s-Math.floor(s))*2-1};
const noise=(t,k)=>{const i=Math.floor(t),f=t-i,u=f*f*(3-2*f);return h1(i+k*57)*(1-u)+h1(i+1+k*57)*u};

/* ---- le temps : arrêt sur image puis ralenti, proportionnels au choc ---- */
export const time={f:0,s:0,d:1,r:1,
 reset(){this.f=this.s=0;this.rate=1},rate:1,
 /* freeze en secondes ; r : vitesse du ralenti qui suit ; d : durée pour revenir à la normale */
 stop(freeze,r=1,d=.001){if(freeze+d*(1-r)<this.f+this.s*(1-this.r))return;this.f=freeze;this.r=r;this.s=this.d=d},
 tick(dt){if(this.f>0){this.f-=dt;return this.rate=.02}if(this.s>0){this.s-=dt;const u=1-cl(this.s/this.d,0,1);return this.rate=this.r+(1-this.r)*u*u}return this.rate=1}};

/* ---- la caméra : une masse au bout de ressorts ---- */
export const rig={k:1,t:0,
 z:new Spring(5,.62),pitch:new Spring(9,.5),roll:new Spring(8.5,.62),y:new Spring(13,.38),x:new Spring(17,.34),low:new Spring(7,.7),side:new Spring(4.2,.9),fov:new Spring(8,.78,56),punch:new Spring(11,.42),
 trauma:0,seed:0,o:{},
 reset(){for(const k of['z','pitch','roll','y','x','low','side','punch'])this[k].set(0);this.fov.set(56);this.trauma=0},
 /* choc : j de 0 à 1, direction dans le repère de l'écran. La secousse croît comme le carré du traumatisme */
 hit(j,dx=0,dy=0){this.trauma=Math.min(1,this.trauma+j);this.seed+=vary('seed',3,11);const a=vary('kick',.85,1.15);this.x.v+=dx*a*this.k;this.y.v+=dy*a*this.k},
 zoom(v){this.punch.v+=v*vary('zoom',.88,1.12)*this.k},
 /* s : v vitesse, ax accélération en long, ay accélération en travers, av verticale, k courbure à venir, tuck, rough, heat, boost */
 frame(dt,s){const K=this.k,o=this.o,v=s.v;this.t+=dt;this.trauma=Math.max(0,this.trauma-dt*(1.1+this.trauma*.7));
  o.back=3.0+v*.022+this.z.to(cl(s.ax*.115,-.75,.95)*Math.max(K,.5),dt);
  o.pitch=this.pitch.to(cl(s.ax*.0036,-.034,.022)*K,dt);
  o.roll=this.roll.to(-Math.atan(s.ay/14)*.17*Math.min(1,K),dt);
  o.y=this.y.to(cl(-s.av*.010,-.07,.07)*K,dt);o.x=this.x.to(0,dt);
  o.low=this.low.to(s.tuck*.20+.13*sm(15,29,v)*K,dt);
  o.side=this.side.to(cl(s.k*v*1.05,-.85,.85),dt);
  /* champ de vision : la sensation de vitesse croît comme le carré, l'accélération l'ouvre, le freinage le referme */
  o.fov=K?this.fov.to(55+.30*v+.0105*v*v+cl(s.ax*.55,-3.5,3)*K+s.heat*1.6*K+s.boost*5*K,dt)+this.punch.to(0,dt):60;
  /* secousse : choc, revêtement, puis tremblement de l'air (pression = v²). Chacun a sa fréquence */
  const T=this.trauma*this.trauma*K,R=s.rough*cl(v/22,0,1.2)*K,W=(cl(v/28,0,1.25)**4)*K,t=this.t,q=this.seed;
  o.sx=noise(t*17+q,1)*.15*T+noise(t*31,2)*.006*R;
  o.sy=noise(t*19+q,3)*.13*T+noise(t*37,4)*.017*R;
  o.rx=noise(t*15+q,5)*.030*T+noise(t*33,6)*.0035*R+(noise(t*9,7)*.0016+noise(t*23,8)*.0014)*W;
  o.ry=noise(t*13+q,9)*.026*T+(noise(t*7,10)*.0015+noise(t*19,11)*.0010)*W;
  o.rz=noise(t*14+q,12)*.040*T+noise(t*27,13)*.0045*R;
  return o}};

/* ---- le combo : les points s'accumulent dans une cagnotte, perdue si l'on tombe ---- */
export const combo={pot:0,mult:1,t:0,T:1,last:[],heat:0,n:0,
 reset(){this.pot=0;this.mult=1;this.t=0;this.last.length=0;this.heat=0;this.n=0},
 /* base : valeur du geste ; q : qualité mesurée (1 = normal). Refaire le même geste rapporte de moins en moins */
 add(kind,base,q=1){let r=0;for(const k of this.last)if(k===kind)r++;const g=Math.max(5,Math.round(base*q*.68**r/5)*5);this.last.push(kind);if(this.last.length>3)this.last.shift();
  this.pot+=g;this.n++;this.mult=Math.min(8,this.mult+1);this.T=this.t=7.2-.38*this.mult;return g},
 /* skill de 0 à 1 : tant que l'on prend des risques, le temps s'écoule plus lentement. Renvoie les points encaissés */
 tick(dt,skill=0){this.heat+=(cl((this.mult-1)/7*.7+this.pot/5000*.3,0,1)-this.heat)*Math.min(1,dt*2.2);if(this.t<=0)return 0;this.t-=dt*(1-.65*cl(skill,0,1));return this.t<=0?this.bank():0},
 bank(){const g=Math.round(this.pot*this.mult);this.pot=0;this.mult=1;this.t=0;this.n=0;this.last.length=0;return g},
 lose(){const g=Math.round(this.pot*this.mult);this.reset();return g}};
