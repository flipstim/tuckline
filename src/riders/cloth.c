// drapé : XPBD, collisions avec un corps en capsules, un nuage (vêtement du dessous) et le tissu lui-même
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
typedef float F;typedef struct{F x,y,z;}V;
static inline V S(V a,V b){return (V){a.x-b.x,a.y-b.y,a.z-b.z};}static inline V A(V a,V b){return (V){a.x+b.x,a.y+b.y,a.z+b.z};}static inline V M(V a,F k){return (V){a.x*k,a.y*k,a.z*k};}static inline F D(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
#define GH 262144
static int head[GH],*nxt;static F cs;
static inline unsigned hs(int x,int y,int z){return ((unsigned)x*73856093u^(unsigned)y*19349663u^(unsigned)z*83492791u)&(GH-1);}
static void grid(V*p,int n){memset(head,-1,sizeof head);for(int i=0;i<n;i++){unsigned h=hs(floorf(p[i].x/cs),floorf(p[i].y/cs),floorf(p[i].z/cs));nxt[i]=head[h];head[h]=i;}}
int run(int nv,V*x,V*r0,int ne,int*E,F*L,F*Ca,int nf,int nc,F*col/*nf*nc*8*/,V*pin/*nf*nv*/,F*pk,int ncl,V*cp,V*cn,int clf,F wind,F self,int sub){
 V*p=malloc(nv*sizeof(V)),*v=calloc(nv,sizeof(V)),*nr=malloc(nv*sizeof(V));nxt=malloc((nv+ncl+1)*sizeof(int));int*cg=malloc(nv*sizeof(int));for(int i=0;i<nv;i++)cg[i]=-1;F dt=1.f/60/sub;
 F*c=malloc(nc*8*sizeof(F));int *pr=malloc(nv*24*sizeof(int)),*np_=calloc(nv,sizeof(int));
 for(int f=0;f<nf;f++){
  if(ncl&&f>=clf){cs=.02f;grid(cp,ncl);for(int i=0;i<nv;i++){int X=floorf(x[i].x/cs),Y=floorf(x[i].y/cs),Z=floorf(x[i].z/cs);F b=.018f*.018f;int bi=-1;for(int a=-1;a<2;a++)for(int e=-1;e<2;e++)for(int g=-1;g<2;g++)for(int j=head[hs(X+a,Y+e,Z+g)];j>=0;j=nxt[j]){V d=S(x[i],cp[j]);F q=D(d,d);if(q<b){b=q;bi=j;}}cg[i]=bi;}}
  if(self>0){cs=self;grid(x,nv);for(int i=0;i<nv;i++){np_[i]=0;int X=floorf(x[i].x/cs),Y=floorf(x[i].y/cs),Z=floorf(x[i].z/cs);for(int a=-1;a<2;a++)for(int e=-1;e<2;e++)for(int g=-1;g<2;g++)for(int j=head[hs(X+a,Y+e,Z+g)];j>=0;j=nxt[j])if(j>i&&np_[i]<24){V d=S(x[i],x[j]);if(D(d,d)<self*self*1.7f){V q=S(r0[i],r0[j]);if(D(q,q)>self*self*5)pr[i*24+np_[i]++]=j;}}}}
  for(int s=0;s<sub;s++){F u=(F)(s+1)/sub;int f0=f?f-1:0;for(int k=0;k<nc*8;k++)c[k]=col[f0*nc*8+k]*(1-u)+col[f*nc*8+k]*u;
   for(int i=0;i<nv;i++){F t=(f*sub+s)*dt,g=.75f+.25f*sinf(t*5+x[i].y*9);v[i].y-=9.8f*dt;v[i].z+=wind*g*dt;v[i]=M(v[i],1-1.6f*dt);p[i]=x[i];x[i]=A(x[i],M(v[i],dt));}
   for(int e=0;e<ne;e++){int a=E[2*e],b=E[2*e+1];V d=S(x[a],x[b]);F l=sqrtf(D(d,d))+1e-9f,al=Ca[e]/(dt*dt),k=(l-L[e])/l/(2+al);/* pli : résiste seulement à l'écrasement */if(Ca[e]>3e-5f&&l>L[e])continue;V q=M(d,k);x[a]=S(x[a],q);x[b]=A(x[b],q);}
   if(self>0)for(int i=0;i<nv;i++)for(int k=0;k<np_[i];k++){int j=pr[i*24+k];V d=S(x[i],x[j]);F l2=D(d,d);if(l2<self*self){F l=sqrtf(l2)+1e-9f;V q=M(d,(self-l)/l*.25f);x[i]=A(x[i],q);x[j]=S(x[j],q);}}
   for(int i=0;i<nv;i++){
    if(pk[i]>0){V P0=pin[f0*nv+i],P1=pin[f*nv+i],T=A(M(P0,1-u),M(P1,u));x[i]=A(x[i],M(S(T,x[i]),pk[i]));}
    for(int k=0;k<nc;k++){F*q=c+k*8;V a={q[0],q[1],q[2]},b={q[3],q[4],q[5]},ab=S(b,a),d=S(x[i],a);F t=D(d,ab)/(D(ab,ab)+1e-9f);t=t<0?0:t>1?1:t;V n=S(d,M(ab,t));F r=q[6]+(q[7]-q[6])*t,l2=D(n,n);if(l2<r*r){F l=sqrtf(l2)+1e-9f;n=M(n,1/l);x[i]=A(x[i],M(n,r-l));
      V mv=S(x[i],p[i]);F vn=D(mv,n);V tg=S(mv,M(n,vn));/* frottement */F tl=sqrtf(D(tg,tg))+1e-9f,mx=.35f*(r-l);x[i]=S(x[i],M(tg,fminf(1,mx/tl)));}}
    int g=cg[i];if(g>=0){V d=S(x[i],cp[g]);F h=D(d,cn[g]);if(h<.0065f&&h>-.014f){x[i]=A(x[i],M(cn[g],.0065f-h));}}}
   for(int i=0;i<nv;i++){V d=M(S(x[i],p[i]),1/dt);F l=sqrtf(D(d,d));if(l>6)d=M(d,6/l);v[i]=d;}}
 }
 free(p);free(v);free(c);return 0;}
