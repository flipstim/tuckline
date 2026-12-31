"""Casque bol de skate : coque ronde ajourée, mousse, sangles tendues sur la peau et boucle. Repère de head.py avant fit()."""
import numpy as np,trimesh
from scipy.spatial import cKDTree
A3=lambda *a:np.array(a,float)
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def norm(v):return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def vn(x,t):
    n=np.zeros_like(x);f=np.cross(x[t[:,1]]-x[t[:,0]],x[t[:,2]]-x[t[:,0]])
    for i in range(3):np.add.at(n,t[:,i],f)
    return norm(n)
def rim(ey,a):return ey+np.interp(np.abs(a),[0,.5,.95,1.4,1.75,2.2,2.7,3.15],[.043,.041,.033,.019,.008,-.010,-.024,-.027])
class Casque:
    def __init__(s,x,T,ey,shell):
        k=x[x[:,1]>ey+.032];s.ey=ey;s.x=x;s.T=T;s.shell=shell;s.zc=(k[:,2].max()+k[:,2].min())/2;s.a=np.abs(k[:,0]).max()+.0175;s.c=(k[:,2].max()-k[:,2].min())/2+.0175;s.y0=ey+.026;s.b=x[:,1].max()-s.y0+.021;s.n=2.3
    def ang(s,p):return np.arctan2(p[...,0]/s.a,-(p[...,2]-s.zc)/s.c)
    def rim(s,a):return rim(s.ey,a)
    def surf(s,a,t):
        q=np.pi/2;u=np.minimum(t,q);e=2/s.n;lo=np.maximum(t-q,0);rho=np.maximum(np.sin(u),0)**e*(1-.22*lo**2);y=np.where(t<=q,np.maximum(np.cos(u),0)**e,-lo)
        m=2/2.15;sx=np.sign(np.sin(a))*np.abs(np.sin(a))**m;cz=np.sign(np.cos(a))*np.abs(np.cos(a))**m
        return np.stack([rho*sx*s.a,s.y0+y*s.b,s.zc-rho*cz*s.c],-1)
    def tr(s,a):
        y=(s.rim(a)-s.y0)/s.b;return np.where(y>0,np.arccos(np.clip(y,0,1)**(s.n/2)),np.pi/2-y)
    def build(s):
        NA,NV=360,150;a=-np.pi+np.arange(NA)/NA*2*np.pi;tm=s.tr(a);v=np.linspace(0,1,NV)**.92
        A,Vv=np.meshgrid(a,v);t=np.maximum(Vv*tm[None],1e-3);P=s.surf(A,t);h=1e-3;du=s.surf(A+h,t)-s.surf(A-h,t);dv=s.surf(A,t+h)-s.surf(A,t-h);N=norm(np.cross(du,dv));N*=np.sign((N*(P-A3(0,s.y0-.03,s.zc))).sum(-1,keepdims=True));N[0]=A3(0,1,0)
        dep=np.zeros(A.shape);dark=np.zeros(A.shape)
        # aérations : (angle depuis l'avant, hauteur, demi-longueur, demi-largeur, orientation)
        VT=[(sg*.30,.98,.0165,.0085,.25*sg) for sg in(-1,1)]+[(sg*.95,.62,.0165,.0085,.55*sg) for sg in(-1,1)]+[(sg*2.2,.62,.0165,.0085,-.55*sg) for sg in(-1,1)]+[(sg*(np.pi-.30),.98,.0165,.0085,-.25*sg) for sg in(-1,1)]+[(0,.36,.0165,.0085,0),(np.pi,.36,.0165,.0085,0)]
        def disk(aa,tt,ru,rw,rot):
            c=s.surf(A3(aa),A3(tt)) if 0 else s.surf(np.array(aa,float),np.array(tt,float));e1=norm(s.surf(np.array(aa,float),np.array(tt+1e-3))-s.surf(np.array(aa,float),np.array(tt-1e-3)));e2=norm(s.surf(np.array(aa+1e-3),np.array(tt,float))-s.surf(np.array(aa-1e-3),np.array(tt,float)));e2=norm(e2-e1*(e1@e2))
            f1=e1*np.cos(rot)+e2*np.sin(rot);f2=-e1*np.sin(rot)+e2*np.cos(rot);d=P-c;u=d@f1;w=d@f2;far=np.linalg.norm(d,axis=-1)>.03
            # trou oblong : segment arrondi
            r=np.hypot(np.maximum(np.abs(u)-(ru-rw),0),w)-rw;return np.where(far,1,r)
        for q in VT:
            r=disk(*q);dep=np.maximum(dep,.0125*sst(.0004,-.0026,r));dep-=.0007*np.exp(-((r-.0022)/.0012)**2);dark=np.maximum(dark,sst(-.0008,-.0022,r))
        rv=np.zeros(A.shape)
        for sg in(-1,1):
            for aa in(1.02,2.12):
                r=disk(sg*aa,float(s.tr(np.array(aa)))-.145,.0046,.0046,0);dep-=.0016*sst(.0003,-.0022,r);rv=np.maximum(rv,sst(.0004,-.0004,r))
        P=P-N*dep[...,None]
        # rainure au-dessus du bord
        up=(tm[None]-t)*s.b;P=P-N*(.0007*np.exp(-((up-.0085)/.0011)**2))[...,None]
        rows=[P];er=norm(P[-1]*A3(1,0,1)-A3(0,0,s.zc)*A3(1,0,1));E=P[-1];Uy=A3(0,1,0);cz=[(0,0)]
        for th in np.linspace(0,np.pi,8)[1:]:rows.append((E-er*(.0024*(1-np.cos(th)))-Uy*.0024*np.sin(th))[None])
        n_sh=NV+7
        for i_,u_ in((.0052,.0035),(.0056,.0022),(.0070,.0012),(.0125,.0014),(.0148,.0035),(.0156,.0080),(.0165,.020),(.021,.040)):rows.append((E-er*i_+Uy*u_)[None])
        G=np.concatenate(rows);M=len(G);x=G.reshape(-1,3);I=np.arange(M*NA).reshape(M,NA);J=np.roll(I,-1,1);t_=np.concatenate([np.stack([I[:-1],I[1:],J[:-1]],-1).reshape(-1,3),np.stack([J[:-1],I[1:],J[1:]],-1).reshape(-1,3)])
        ar=np.linalg.norm(np.cross(x[t_[:,1]]-x[t_[:,0]],x[t_[:,2]]-x[t_[:,0]]),axis=1);t_=t_[ar>1e-13]
        o=x-A3(0,s.y0,s.zc);nn=vn(x,t_)
        if (nn[NA*40:NA*90]*o[NA*40:NA*90]).sum()<0:t_=t_[:,::-1];nn=-nn
        nn[:NA]=A3(0,1,0)
        col=np.tile(s.shell,(M*NA,1));ro=np.full(M*NA,.40);dk=np.zeros(M*NA);dk[:NV*NA]=dark.ravel();dk[n_sh*NA:]=1;foam=A3(.018,.018,.020)
        col=col*(1-dk[:,None])+foam*dk[:,None];ro=ro*(1-dk)+.92*dk;r_=np.zeros(M*NA);r_[:NV*NA]=rv.ravel();col=col*(1-r_[:,None])+A3(.16,.16,.17)*r_[:,None];ro=ro*(1-r_)+.3*r_
        s.X=[x];s.N=[nn];s.C=[col];s.R=[ro];s.I=[t_];s.off=len(x);s.hd=[np.ones(len(x),bool)]
        s.straps();return tuple(np.concatenate(q) for q in(s.X,s.N,s.C,s.R,s.I,s.hd))
    def add(s,x,n,c,r,t,rig):s.X.append(x);s.N.append(n);s.C.append(np.tile(c,(len(x),1)));s.R.append(np.full(len(x),r));s.I.append(np.asarray(t)+s.off);s.hd.append(np.full(len(x),rig));s.off+=len(x)
    def strip(s,P,U,w,th,c,rig=False):
        """sangle plate : P ligne, U direction vers l'extérieur"""
        tn=norm(np.gradient(P,axis=0));U=norm(U-(U*tn).sum(1,keepdims=True)*tn);S=np.cross(tn,U);m=len(P);q=[(-1,1),(1,1),(1,-1),(-1,-1)];X=[];N=[];T=[]
        for f in range(4):
            (a,b),(d,e)=q[f],q[(f+1)%4];n=[U,S,-U,-S][f];o=len(X)*m;X+=[P+S*w*a+U*th*b,P+S*w*d+U*th*e];N+=[norm(n+.25*(S*a+U*b)),norm(n+.25*(S*d+U*e))]
            for j in range(m-1):T+=[(o+j,o+m+j,o+j+1),(o+j+1,o+m+j,o+m+j+1)]
        X=np.concatenate(X);N=np.concatenate(N);T=np.array(T);fn=np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]]);bad=(fn*N[T[:,0]]).sum(1)<0;T[bad]=T[bad][:,::-1];s.add(X,N,c,.78,T,rig)
    def box(s,c,ax,ay,az,h,col,r):
        b=trimesh.creation.box(extents=2*np.array(h)).subdivide().subdivide();v=np.array(b.vertices)/h;p=np.sign(v)*np.abs(v);k=np.linalg.norm(np.maximum(np.abs(p)-.72,0)/.28,axis=1);v=np.where(k[:,None]>1,np.sign(p)*np.minimum(np.abs(p),.72+(np.abs(p)-.72)/np.maximum(k,1)[:,None]),p)*h
        x=c+v[:,:1]*ax+v[:,1:2]*ay+v[:,2:]*az;t=np.array(b.faces);n=vn(x,t);n=n if (n*(x-c)).sum()>0 else -n;fn=np.cross(x[t[:,1]]-x[t[:,0]],x[t[:,2]]-x[t[:,0]]);t=t if (fn*n[t[:,0]]).sum()>0 else t[:,::-1];s.add(x,n,A3(*col),r,t,False)
    def straps(s):
        m=trimesh.Trimesh(s.x,s.T,process=False);R=m.ray;ey=s.ey;blk=A3(.022,.022,.025)
        def lat(y,z,sg):
            l,_,_=R.intersects_location(np.array([[sg*.25,y,z]]),np.array([[-sg*1.,0,0]]),multiple_hits=False);return abs(l[0,0]) if len(l) else 0.
        def taut(u,h):  # enveloppe concave : une sangle tendue ne suit pas les creux
            H=[]
            for i in range(len(u)):
                while len(H)>1 and (h[H[-1]]-h[H[-2]])*(u[i]-u[H[-2]])<=(h[i]-h[H[-2]])*(u[H[-1]]-u[H[-2]]):H.pop()
                H.append(i)
            return np.interp(u,u[H],h[H])
        l,_,_=R.intersects_location(np.array([[0,1.48,-.062]]),np.array([[0,1.,0]]),multiple_hits=False);B=l[0];JY,JZ=ey-.066,-.014;ends=[]
        jx=max(lat(JY,JZ,1),lat(JY,JZ,-1))+.0030
        for sg in(-1,1):
            J=A3(sg*jx,JY,JZ)
            for aa,back in((1.02,0),(2.12,1)):
                e=s.surf(np.array(sg*aa),np.array(float(s.tr(np.array(aa)))-.10));e=e-norm(e*A3(1,0,1)-A3(0,0,s.zc))*.0085;u=np.linspace(0,1,34);p=e+(J-e)*u[:,None];hx=np.array([lat(y,z,sg)+.0026 for _,y,z in p]);hx[0]=abs(e[0]);hx[-1]=jx;hx[:5]=np.minimum(hx[:5],np.abs(p[:5,0])+.001)
                hx=taut(u,hx);
                for _ in range(3):hx[1:-1]=(hx[:-2]+2*hx[1:-1]+hx[2:])/4
                p[:,0]=sg*hx;s.strip(p,np.tile(A3(sg,.05,-.25+.5*back),(34,1)),.0072,.0009,blk)
        # sangle du menton : coupe de la mâchoire, enveloppe convexe
        d=norm(B-A3(0,JY,JZ));pn=np.cross(A3(1,0,0),d);J=A3(0,JY,JZ);sec=m.section(plane_origin=J,plane_normal=pn);q=np.asarray(sec.vertices)-J;w=q@d;wB=(B-J)@d;ok=(w>0)&(w<wB+.0015)&(np.abs(q[:,0])<jx);pt=np.c_[q[ok,0],w[ok]];pt=np.r_[pt,[[-jx,0],[jx,0]]];pt=pt[np.argsort(pt[:,0])]
        u=np.unique(pt[:,0].round(5));h=np.array([pt[np.abs(pt[:,0]-a)<6e-4][:,1].max() if (np.abs(pt[:,0]-a)<6e-4).any() else 0 for a in u]);u=np.r_[-jx,u[(u>-jx+1e-4)&(u<jx-1e-4)],jx];h=np.array([0 if abs(a)>jx-1e-4 else pt[np.abs(pt[:,0]-a)<8e-4][:,1].max() for a in u]);H=[]
        for i in range(len(u)):
            while len(H)>1 and (h[H[-1]]-h[H[-2]])*(u[i]-u[H[-2]])<=(h[i]-h[H[-2]])*(u[H[-1]]-u[H[-2]]):H.pop()
            H.append(i)
        c=np.c_[u[H],h[H]];L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))];g=np.linspace(0,L[-1],64);c=np.c_[np.interp(g,L,c[:,0]),np.interp(g,L,c[:,1])]
        for _ in range(4):c[1:-1]=(c[:-2]+2*c[1:-1]+c[2:])/4
        tn=norm(np.gradient(c,axis=0));no=np.c_[-tn[:,1],tn[:,0]];no*=np.sign((no*(c-A3(0,wB*.3)[:2])).sum(1,keepdims=True));c=c+no*np.interp(np.arange(64),[0,6,57,63],[.0004,.0030,.0030,.0004])[:,None]
        P=J+c[:,:1]*A3(1,0,0)+c[:,1:]*d;U=no[:,:1]*A3(1,0,0)+no[:,1:]*d;s.strip(P,U,.0072,.0010,blk)
        T3=tn[:,:1]*A3(1,0,0)+tn[:,1:]*d;S=np.cross(T3,U)
        for j in(0,63):s.box(P[j]+U[j]*.001,T3[j],S[j],U[j],(.0062,.0098,.0021),(.03,.03,.033),.38)
        j=14;s.box(P[j]+U[j]*.0015,T3[j],S[j],U[j],(.0150,.0100,.0036),(.035,.035,.038),.32);s.box(P[j]+U[j]*.0045,T3[j],S[j],U[j],(.0060,.0058,.0014),(.16,.16,.17),.35)
        print('   casque : demi-largeur',round(s.a,4),'long',round(s.c,4),'haut',round(s.y0+s.b,4),'menton',B.round(4),'attache',round(jx,4))
