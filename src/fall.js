/* Chute : corps articulé en points (Verlet), planche libre, puis relevé.
   Repère : x = écart latéral, y = hauteur, z = -distance le long de la route. */
const PT={pel:['pelvis',0],che:['chest',0],nec:['head',0],top:['head',1],hiR:['thR',0],knR:['shR',0],anR:['shR',1],toR:['ftR',1],hiL:['thL',0],knL:['shL',0],anL:['shL',1],toL:['ftL',1],shR:['uaR',0],elR:['faR',0],wrR:['haR',0],shL:['uaL',0],elL:['faL',0],wrL:['haL',0]};
/* tronc : toutes les distances sont tenues, il reste d'un bloc ; les membres s'y accrochent */
const CORE=['pel','che','nec','hiR','hiL','shR','shL'];
const LIMB=[['hiR','knR'],['knR','anR'],['anR','toR'],['knR','toR'],['hiL','knL'],['knL','anL'],['anL','toL'],['knL','toL'],['shR','elR'],['elR','wrR'],['shL','elL'],['elL','wrL']];
const RAD={pel:.120,che:.120,nec:.085,top:.150,hiR:.105,hiL:.105,knR:.062,knL:.062,anR:.055,anL:.055,toR:.035,toL:.035,shR:.078,shL:.078,elR:.045,elL:.045,wrR:.045,wrL:.045};
const MASS={pel:11,che:12,nec:5,top:5.5,hiR:6,hiL:6,shR:5,shL:5,knR:5,knL:5,anR:2.4,anL:2.4,toR:.9,toL:.9,elR:2,elL:2,wrR:1.4,wrL:1.4};
/* attitudes, dans le repère du buste (droite, haut, avant) : directions bras, avant-bras, cuisse, tibia, pied */
const AIM={
 guard:{ua:[.55,-.25,.80],fa:[-.15,.35,.92],th:[.24,-.62,.75],sh:[.05,-.80,-.60],ft:[.1,-.5,.86]},
 slide:{ua:[.80,.10,.45],fa:[.50,.55,.50],th:[.26,-.90,.34],sh:[.10,-.97,-.20],ft:[.2,-.35,.9]},
 rest:{ua:[.75,-.60,.10],fa:[.45,-.60,.45],th:[.22,-.96,.12],sh:[.05,-.99,-.10],ft:[.45,-.5,.7]}};
const cl=(x,a,b)=>Math.min(b,Math.max(a,x));
export class Fall{
 constructor(rider,k){this.r=rider;this.p={};this.t=0;this.still=0;this.hit=k.onHit;this.k=k;this.land=0;this.down=0;const S=rider.seg,c=Math.cos(k.psi||0),s=Math.sin(k.psi||0);
  for(const n in PT){const[a,i]=PT[n];let q=S[a][i];if(i){/* bout de l'os : direction de la pose, longueur du squelette */const o=S[a][0],l=rider.j[a][0].distanceTo(rider.j[a][1])/(Math.hypot(q.x-o.x,q.y-o.y,q.z-o.z)||1);q={x:o.x+(q.x-o.x)*l,y:o.y+(q.y-o.y)*l,z:o.z+(q.z-o.z)*l}}this.p[n]={x:q.x*c-q.z*s,y:q.y,z:q.x*s+q.z*c,vx:0,vy:0,vz:0,r:RAD[n],m:MASS[n],w:1/MASS[n],fx:0,fy:0,fz:0}}
  const p=this.p,J=rider.j,g=n=>J[PT[n][0]][PT[n][1]],D=(a,b)=>g(a).distanceTo(g(b));this.L=[];
  /* longueurs prises sur le squelette, jamais sur la pose : aucune énergie parasite au départ */
  for(let i=0;i<CORE.length;i++)for(let j=i+1;j<CORE.length;j++)this.L.push([p[CORE[i]],p[CORE[j]],D(CORE[i],CORE[j]),CORE[i]==='pel'||CORE[j]==='pel'||(CORE[i][0]==='h')!==(CORE[j][0]==='h')?.75:1]);
  for(const[a,b]of LIMB)this.L.push([p[a],p[b],D(a,b),1]);this.L.push([p.nec,p.top,D('nec','top'),1]);
  /* la tête garde une distance raisonnable avec les épaules et le buste */this.R=[['top','shR',.86,1.16],['top','shL',.86,1.16],['top','che',.90,1.04]].map(([a,b,l,h])=>[p[a],p[b],D(a,b)*l,D(a,b)*h]);
  const dm=(a,b,m)=>this.R.push([p[a],p[b],m,9]);dm('hiR','anR',.34);dm('hiL','anL',.34);dm('shR','wrR',.16);dm('shL','wrL',.16);dm('knR','knL',.13);dm('anR','anL',.11);dm('knR','che',.30);dm('knL','che',.30);dm('wrR','che',.20);dm('wrL','che',.20);dm('wrR','top',.20);dm('wrL','top',.20);dm('elR','che',.19);dm('elL','che',.19);
  this.len={ua:D('shR','elR'),fa:D('elR','wrR'),th:D('hiR','knR'),sh:D('knR','anR'),ft:D('anR','toR')};this.as=Object.fromEntries(['uaR','uaL','faR','faL','thR','thL','shR','shL'].map(q=>[q,[0,1,2].map(()=>(Math.random()-.5)*.55)]));
  /* les petits écarts restants se résorbent avant de lâcher le corps */for(let i=0;i<20;i++)for(const[a,b,l,k]of this.L)link(a,b,l,k*.7);
  /* départ : vitesse du skateur + rotation d'un bloc autour du centre de masse (k.rot : bascule avant, roulis à droite, vrille) */
  let M=0,X=0,Y=0,Z=0;for(const n in p){const q=p[n];M+=q.m;X+=q.x*q.m;Y+=q.y*q.m;Z+=q.z*q.m}X/=M;Y/=M;Z/=M;this.M=M;const[f,ro,ya]=k.rot||[2,0,0],wx=-f,wy=ya,wz=-ro;
  for(const n in p){const q=p[n],a=q.x-X,b=q.y-Y,d=q.z-Z;q.vx=k.vx+wy*d-wz*b;q.vy=k.up+wz*a-wx*d;q.vz=-k.vs+wx*b-wy*a}
  /* planche : un solide simplifié, qui roule un peu devant puis s'arrête */
  const R=()=>Math.random()-.5;this.b={x:0,y:.09,z:0,vx:k.vx*.5-(k.rot?.[1]||0)*.35+R()*1.2,vy:k.kick??1.4,vz:-(k.vs*.8+.6),rx:0,ry:k.yaw||0,rz:0,wx:R()*7,wy:R()*9,wz:(R()>0?1:-1)*(5+Math.random()*6),n:0}}
 /* repère du buste : droite, haut, avant */
 basis(){const p=this.p,n=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return[x/l,y/l,z/l]},u=n(p.nec.x-p.pel.x,p.nec.y-p.pel.y,p.nec.z-p.pel.z);let r=[p.shR.x-p.shL.x+p.hiR.x-p.hiL.x,p.shR.y-p.shL.y+p.hiR.y-p.hiL.y,p.shR.z-p.shL.z+p.hiR.z-p.hiL.z];const d=r[0]*u[0]+r[1]*u[1]+r[2]*u[2];r=n(r[0]-u[0]*d,r[1]-u[1]*d,r[2]-u[2]*d);return[r,u,[u[1]*r[2]-u[2]*r[1],u[2]*r[0]-u[0]*r[2],u[0]*r[1]-u[1]*r[0]]]}
 /* tonus : chaque membre vise une attitude ; la réaction part dans le tronc, donc rien n'est créé */
 muscle(dt){const p=this.p,[r,u,f]=this.basis(),sp=this.speed??12,g=this.land?cl(1-(this.t-this.land)/.55,0,1):1,A=(k,i)=>AIM.guard[k][i]*g+(1-g)*(AIM.slide[k][i]*cl(sp/5,0,1)+AIM.rest[k][i]*(1-cl(sp/5,0,1))),K=(this.land?95*g+34*(1-g)*cl(sp/3,.12,1):120),C=2*Math.sqrt(K)*.55;let RX=0,RY=0,RZ=0;
  let cx=0,cy=0,cz=0,cm=0;for(const n of CORE){const q=p[n];cx+=q.vx*q.m;cy+=q.vy*q.m;cz+=q.vz*q.m;cm+=q.m}cx/=cm;cy/=cm;cz/=cm;
  const aim=(a,b,k,L,sg,as)=>{let dx=A(k,0)*sg,dy=A(k,1),dz=A(k,2);if(as){dx+=as[0]*(1-g);dy+=as[1]*(1-g)*.7;dz+=as[2]*(1-g)}const l=L/Math.hypot(dx,dy,dz);dx*=l;dy*=l;dz*=l;const P=p[a],q=p[b],tx=P.x+r[0]*dx+u[0]*dy+f[0]*dz,ty=P.y+r[1]*dx+u[1]*dy+f[1]*dz,tz=P.z+r[2]*dx+u[2]*dy+f[2]*dz;
   const c=(e,v,w)=>cl(K*e-C*(v-w)*.6,-70,70)*dt,ax=c(tx-q.x,q.vx,P.vx),ay=c(ty-q.y,q.vy,P.vy),az=c(tz-q.z,q.vz,P.vz);q.vx+=ax;q.vy+=ay;q.vz+=az;const m=q.m/P.m;P.vx-=ax*m;P.vy-=ay*m;P.vz-=az*m};
  for(const[q,s]of[['R',1],['L',-1]]){aim('sh'+q,'el'+q,'ua',this.len.ua,s,this.as['ua'+q]);aim('el'+q,'wr'+q,'fa',this.len.fa,s,this.as['fa'+q]);aim('hi'+q,'kn'+q,'th',this.len.th,s,this.as['th'+q]);aim('kn'+q,'an'+q,'sh',this.len.sh,s,this.as['sh'+q]);aim('an'+q,'to'+q,'ft',this.len.ft,s)}
  /* genoux et coudes ne plient que dans un sens */
  for(const[q]of[['R'],['L']])for(const[a,b,c,w,o]of[['hi','kn','an',f,.012],['sh','el','wr',[-f[0]*.7-u[0]*.5,-f[1]*.7-u[1]*.5,-f[2]*.7-u[2]*.5],.012]]){const A_=p[a+q],B=p[b+q],C_=p[c+q],mx=B.x-(A_.x+C_.x)/2,my=B.y-(A_.y+C_.y)/2,mz=B.z-(A_.z+C_.z)/2,h=mx*w[0]+my*w[1]+mz*w[2];if(h<o){const k=(o-h)*.35;for(const[Q,s]of[[B,1],[A_,-.4],[C_,-.6]]){const e=k*s;Q.x+=w[0]*e;Q.y+=w[1]*e;Q.z+=w[2]*e}}}}
 step(dt,wall){for(let i=0;i<2;i++)this.sub(dt/2,wall);const P=this.p,b=this.b,dx=P.pel.x,dz=P.pel.z;for(const n in P){P[n].x-=dx;P[n].z-=dz}b.x-=dx;b.z-=dz;return[dx,-dz,P.pel.vx,-P.pel.vz]}
 sub(dt,wall){const P=this.p,G=9.81;this.t+=dt;this.muscle(dt);let imp=0,at=null,mc=0;
  for(const n in P){const q=P[n];q.vy-=G*dt;q.ox=q.x;q.oy=q.y;q.oz=q.z;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;q.c=0}
  for(let i=0;i<10;i++){for(const[a,b,l,k]of this.L)link(a,b,l,k);for(const[a,b,lo,hi]of this.R){const d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);if(d<lo)soft(a,b,lo,.3);else if(d>hi)soft(a,b,hi,.3)}
   for(const n in P){const q=P[n];if(q.y<q.r){q.y=q.r;q.c=1}if(q.y<1.0){if(q.x>wall[1]-q.r){q.x=wall[1]-q.r;q.s=1}if(q.x<wall[0]+q.r){q.x=wall[0]+q.r;q.s=-1}}}}
  for(const n in P)if(P[n].c)mc+=P[n].m;
  /* bitume : frottement proportionnel au poids porté, un peu plus fort à la fin de la glisse */
  const mu=this.t>1.7?1.05:.80,dec=mu*G*Math.min(4,this.M/Math.max(mc,8))*dt;let sx=0,sy=0,sz=0;
  for(const n in P){const q=P[n],v0=q.vy;q.vx=(q.x-q.ox)/dt;q.vy=(q.y-q.oy)/dt;q.vz=(q.z-q.oz)/dt;
   if(q.c){const h=Math.max(0,-v0),v=Math.hypot(q.vx,q.vz),k=Math.max(0,1-(dec+mu*.55*h*(h>.8?1:0))/Math.max(v,1e-5));q.vx*=k;q.vz*=k;q.vy=h>1.2?h*.08:Math.min(q.vy,.05);if(h>1.3&&MASS[n]>4){imp=Math.max(imp,h);at=q}if(MASS[n]>4&&!this.land)this.land=this.t}
   /* amorti interne : les membres cessent de fouetter */const s=Math.hypot(q.vx,q.vy,q.vz);if(s>26){const k=26/s;q.vx*=k;q.vy*=k;q.vz*=k}sx+=q.vx*q.m;sy+=q.vy*q.m;sz+=q.vz*q.m}
  sx/=this.M;sy/=this.M;sz/=this.M;const da=1-Math.exp(-dt*(this.land?1.1:.4));for(const n in P){const q=P[n];q.vx+=(sx-q.vx)*da;if(!q.c||this.land)q.vy+=(sy-q.vy)*da*.5;q.vz+=(sz-q.vz)*da}
  this.speed=Math.hypot(sx,sy,sz);this.contact=mc;this.still=this.speed<.45&&this.land?this.still+dt:0;if(imp>1.3)this.hit?.('corps',Math.min(1,imp/6),at);
  this.board(dt,wall)}
 board(dt,wall){const b=this.b,G=9.81;b.vy-=G*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.rx+=b.wx*dt;b.ry+=b.wy*dt;b.rz+=b.wz*dt;const low=.055+.30*Math.abs(Math.sin(b.rx))+.08*Math.abs(Math.sin(b.rz));
  if(b.y<low){if(b.vy<-1)this.hit?.('planche',Math.min(1,-b.vy/6),b);b.y=low;b.vy=Math.abs(b.vy)*(b.n++<5?.36:0);/* elle ne s'éloigne pas trop du skateur */const far=Math.hypot(b.x,b.z),f=Math.max(0,1-(1.6+Math.max(0,far-2)*1.5)*dt);b.vx=b.vx*f-(far>2.2?b.x*.9*dt:0);b.vz=b.vz*f-(far>2.2?b.z*1.4*dt:0);b.wx*=Math.max(0,1-10*dt);b.wz*=Math.max(0,1-8*dt);b.wy*=Math.max(0,1-2.2*dt);const s=Math.min(1,dt*7);b.rx+=(Math.round(b.rx/Math.PI)*Math.PI-b.rx)*s;b.rz+=(Math.round(b.rz/Math.PI)*Math.PI-b.rz)*s}
  if(b.x>wall[1]-.2){b.x=wall[1]-.2;b.vx=-Math.abs(b.vx)*.4}if(b.x<wall[0]+.2){b.x=wall[0]+.2;b.vx=Math.abs(b.vx)*.4}}
}
function link(a,b,l,k){let x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;const d=Math.hypot(x,y,z)||1e-6,f=(d-l)/d*k/(a.w+b.w);a.x+=x*f*a.w;a.y+=y*f*a.w;a.z+=z*f*a.w;b.x-=x*f*b.w;b.y-=y*f*b.w;b.z-=z*f*b.w}
/* correction sans vitesse : la position passée bouge aussi */
function soft(a,b,l,k){const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,d=Math.hypot(x,y,z)||1e-6,f=(d-l)/d*k/(a.w+b.w)*.8;for(const[q,s]of[[a,1],[b,-1]]){const e=f*q.w*s;q.x+=x*e;q.y+=y*e;q.z+=z*e;q.ox+=x*e*.9;q.oy+=y*e*.9;q.oz+=z*e*.9}}
