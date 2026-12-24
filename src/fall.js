/* Chute : le corps devient un pantin articulé (points reliés par des tiges), la planche part seule.
   Repère : x = écart latéral, y = hauteur, z = -distance le long de la route. */
const PT={pel:['pelvis',0],che:['chest',0],nec:['head',0],top:['head',1],hiR:['thR',0],knR:['shR',0],anR:['shR',1],toR:['ftR',1],hiL:['thL',0],knL:['shL',0],anL:['shL',1],toL:['ftL',1],shR:['uaR',0],elR:['faR',0],wrR:['haR',0],shL:['uaL',0],elL:['faL',0],wrL:['haL',0]};
const TIES=[['pel','che'],['che','nec'],['nec','top'],['pel','hiR'],['pel','hiL'],['hiR','hiL'],['che','hiR'],['che','hiL'],['nec','shR'],['nec','shL'],['shR','shL'],['che','shR'],['che','shL'],['hiR','knR'],['knR','anR'],['anR','toR'],['hiL','knL'],['knL','anL'],['anL','toL'],['shR','elR'],['elR','wrR'],['shL','elL'],['elL','wrL'],['knR','toR'],['knL','toL']];
/* distances minimales et maximales : empêchent le corps de se plier à l'envers */
const LIM=[['pel','nec',.86,1],['shR','hiL',.80,1.12],['shL','hiR',.80,1.12],['shR','hiR',.72,1.2],['shL','hiL',.72,1.2],['top','shR',.80,1.15],['top','shL',.80,1.15],['top','che',.88,1.03]];
const FOLD=[['hiR','anR',.36,.36],['hiL','anL',.36,.36],['shR','wrR',.17,0],['shL','wrL',.17,0],['knR','knL',.10,0],['nec','knR',.34,0],['nec','knL',.34,0],['wrR','che',.15,0],['wrL','che',.15,0]];
const RAD={pel:.125,che:.12,nec:.09,top:.15,hiR:.10,hiL:.10,knR:.065,knL:.065,anR:.06,anL:.06,toR:.035,toL:.035,shR:.075,shL:.075,elR:.05,elL:.05,wrR:.05,wrL:.05};
const HEAVY={pel:3.4,che:3.4,nec:2,hiR:2.2,hiL:2.2,shR:1.8,shL:1.8,top:1.6};
export class Fall{
 constructor(rider,k){this.r=rider;this.p={};this.t=0;this.still=0;this.hit=k.onHit;const S=rider.seg;
  for(const n in PT){const[a,i]=PT[n],q=S[a][i],c=Math.cos(k.psi||0),s=Math.sin(k.psi||0);this.p[n]={x:q.x*c-q.z*s,y:q.y,z:q.x*s+q.z*c,vx:0,vy:0,vz:0,r:RAD[n],w:1/(HEAVY[n]||1)}}
  const p=this.p,L=(a,b)=>Math.hypot(p[a].x-p[b].x,p[a].y-p[b].y,p[a].z-p[b].z);this.ties=TIES.map(([a,b])=>[p[a],p[b],L(a,b)]);
  const J=rider.j,D=(a,b)=>{const g=n=>J[PT[n][0]][PT[n][1]];return g(a).distanceTo(g(b))};this.lim=[...LIM.map(([a,b,lo,hi])=>[p[a],p[b],D(a,b)*lo,D(a,b)*hi]),...FOLD.map(([a,b,m])=>[p[a],p[b],m,9])];
  /* vitesse de départ : le haut du corps garde l'élan, les pieds sont bloqués */
  const h0=p.top.y;for(const n in p){const q=p[n],h=Math.min(1,q.y/h0),e=()=>(Math.random()-.5);q.vx=k.vx*(1-k.stop*(1-h))+k.side*h+e()*.9;q.vy=k.up*(.55+.6*h)+e()*.6;q.vz=-(k.vs*(1-k.stop*(1-h)*.9)+k.pitch*(h-.45))+e()*.9}
  /* la planche : un solide simplifié */
  this.b={x:0,y:.09,z:0,vx:k.vx*.6-k.side*.7+(Math.random()-.5)*3,vy:k.up*.5+1.6,vz:-(k.vs*.72+1),rx:0,ry:k.yaw,rz:0,wx:(Math.random()-.5)*16,wy:(Math.random()-.5)*20,wz:(Math.random()-.5)*14,n:0}}
 step(dt,wall,cor){const P=this.p,G=9.81;this.t+=dt;let imp=0;
  /* bassin au sol : le buste finit par basculer au lieu de rester assis */if(P.pel.y<.32){const dx=P.top.x-P.pel.x,dz=P.top.z-P.pel.z,l=Math.hypot(dx,dz)||1,k=(P.top.y>.35?13:0)*dt;for(const n of['che','nec','top','shR','shL']){P[n].vx+=dx/l*k;P[n].vz+=dz/l*k;P[n].vy-=k*.5}}for(const n in P){const q=P[n];q.vy-=G*dt;q.ox=q.x;q.oy=q.y;q.oz=q.z;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt}
  for(let i=0;i<9;i++){for(const[a,b,l]of this.ties)link(a,b,l,1);for(const[a,b,lo,hi]of this.lim){const d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);if(d<lo)link(a,b,lo,.5);else if(d>hi)link(a,b,hi,.5)}
   for(const n in P){const q=P[n],g=q.r;if(q.y<g)q.y=g;if(q.y<1.1){if(q.x>wall[1]-q.r)q.x=wall[1]-q.r;if(q.x<wall[0]+q.r)q.x=wall[0]+q.r}}}
  let sp=0,m=0;for(const n in P){const q=P[n],vy0=q.vy;q.vx=(q.x-q.ox)/dt;q.vy=(q.y-q.oy)/dt;q.vz=(q.z-q.oz)/dt;
   if(q.y<=q.r+.004){const v=Math.hypot(q.vx,q.vz),f=Math.max(0,1-(7.6*dt)/Math.max(v,1e-4));q.vx*=f;q.vz*=f;if(vy0<-1.6){imp=Math.max(imp,-vy0*(HEAVY[n]||.7));q.vy=-vy0*.10}else q.vy=Math.min(q.vy,.2)}
   const c=.999;q.vx*=c;q.vz*=c;const s=Math.hypot(q.vx,q.vy,q.vz);if(s>34){const k=34/s;q.vx*=k;q.vy*=k;q.vz*=k}const w=HEAVY[n]||.7;sp+=s*w;m+=w}
  this.speed=sp/m;this.still=this.speed<.55?this.still+dt:0;if(imp>2.4)this.hit?.('corps',Math.min(1,imp/14),P.pel);
  const b=this.b;b.vy-=G*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.rx+=b.wx*dt;b.ry+=b.wy*dt;b.rz+=b.wz*dt;const low=.055+.30*Math.abs(Math.sin(b.rx))+.08*Math.abs(Math.sin(b.rz));
  if(b.y<low){if(b.vy<-1)this.hit?.('planche',Math.min(1,-b.vy/6),b);b.y=low;b.vy=Math.abs(b.vy)*(b.n++<4?.38:0);const f=Math.max(0,1-3.4*dt);b.vx*=f;b.vz*=f;b.wx*=Math.max(0,1-9*dt);b.wz*=Math.max(0,1-9*dt);b.wy*=Math.max(0,1-2.4*dt);
   /* elle finit à plat, sur ses roues ou à l'envers */const s=Math.min(1,dt*7);b.rx+=(Math.round(b.rx/Math.PI)*Math.PI-b.rx)*s;b.rz+=(Math.round(b.rz/Math.PI/2)*Math.PI*2-b.rz)*s}
  if(b.x>wall[1]-.2){b.x=wall[1]-.2;b.vx=-Math.abs(b.vx)*.4}if(b.x<wall[0]+.2){b.x=wall[0]+.2;b.vx=Math.abs(b.vx)*.4}
  /* le repère avance avec le bassin */const dx=P.pel.x,dz=P.pel.z,c=cor||0;for(const n in P){P[n].x-=dx;P[n].z-=dz}b.x-=dx;b.z-=dz;return[dx,-dz,P.pel.vx,-P.pel.vz]}
}
function link(a,b,l,k){let x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;const d=Math.hypot(x,y,z)||1e-6,f=(d-l)/d*k/(a.w+b.w);a.x+=x*f*a.w;a.y+=y*f*a.w;a.z+=z*f*a.w;b.x-=x*f*b.w;b.y-=y*f*b.w;b.z-=z*f*b.w}
