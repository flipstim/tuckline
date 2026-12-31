"""Têtes et cheveux des skateurs, à partir du maillage de base MakeHuman (CC0). Écrit head_*, mane_* dans riders.json."""
import numpy as np,json,base64,trimesh,sys,os
from scipy.spatial import cKDTree
import helm
B='/home/claude/mh/';OUT='/home/claude/build/riders.json';A3=lambda *a:np.array(a,float)
V=[];G={};g=None
for l in open(B+'base.obj'):
    if l[:2]=='v ':V.append([float(x) for x in l.split()[1:4]])
    elif l[:2]=='g ':g=l[2:].strip()
    elif l[:2]=='f ':G.setdefault(g,[]).append([int(x.split('/')[0])-1 for x in l.split()[1:]])
V=np.array(V)
def tg(n):
    D=np.zeros_like(V)
    for l in open(B+'tg/'+n+'.target'):
        if l[0] in '#\n':continue
        a=l.split();D[int(a[0])]=[float(x) for x in a[1:4]]
    return D
def both(n):return tg(n%'l')+tg(n%'r')
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mag=lambda D:np.linalg.norm(D,axis=1)/max(np.linalg.norm(D,axis=1).max(),1e-9)
LIP=np.clip(np.maximum(mag(tg('mouth_mouth-upperlip-volume-incr')),mag(tg('mouth_mouth-lowerlip-volume-incr')))*1.6,0,1)
BRW=mag(tg('eyebrows_eyebrows-trans-up'))
WHO={
 'hugo':dict(Z=1.,H=.232,skin=A3(.47,.262,.172),eye=A3(.10,.17,.13),hair=A3(.060,.030,.014),lip=A3(.40,.145,.105),
  T=[('macrodetails_caucasian-male-young',1),('macrodetails_universal-male-young-averagemuscle-averageweight',1),('head_head-rectangular',.35),('nose_nose-hump-incr',.35),('nose_nose-scale-vert-incr',.15),('chin_chin-width-incr',.35),('chin_chin-prominent-incr',.30),('chin_chin-cleft-incr',.2),('forehead_forehead-temple-decr',.15),('mouth_mouth-scale-horiz-incr',.2),('head_head-age-incr',.10)],P=[('eyes_%s-eye-height2-decr',.15),('cheek_%s-cheek-bones-incr',.45),('cheek_%s-cheek-volume-decr',.3),('ears_%s-ear-wing-decr',.3)]),
 'lena':dict(Z=.955,H=.226,skin=A3(.335,.176,.106),eye=A3(.085,.042,.016),hair=A3(.030,.013,.007),lip=A3(.33,.105,.085),
  T=[('macrodetails_caucasian-female-young',.55),('macrodetails_african-female-young',.45),('macrodetails_universal-female-young-averagemuscle-averageweight',1),('head_head-oval',.45),('chin_chin-triangle',.25),('nose_nose-point-up',.2),('nose_nose-scale-horiz-decr',.25),('mouth_mouth-upperlip-volume-incr',.2)],P=[('eyes_%s-eye-scale-incr',.15),('cheek_%s-cheek-bones-incr',.5),('ears_%s-ear-scale-decr',.35),('eyes_%s-eye-height2-incr',.1)])}
def vn(x,t):
    n=np.zeros_like(x);f=np.cross(x[t[:,1]]-x[t[:,0]],x[t[:,2]]-x[t[:,0]])
    for i in range(3):np.add.at(n,t[:,i],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def norm(v):return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
b64=lambda a,T:base64.b64encode(np.asarray(a,T).tobytes()).decode()
def pack(x,n,t,c,r,s=None):return dict(**(dict(si=b64(s[0],'<f4'),sw=b64(np.round(s[1]*255),'<f4')) if s else {}),nv=len(x),nt=len(t),a=[['p',3,2],['n',3,1],['c',3,1],['r',1,1]]+([['si',4,1],['sw',4,1]] if s else []),p=b64(x,'<f4'),n=b64(n,'<f4'),c=b64(np.round(np.clip(c,0,1)*255),'<f4'),r=b64(np.round(np.clip(r,0,1)*255),'<f4'),i=b64(t,'<u4'))
def fit(p,k):
    """proportions : tête agrandie, cou plus court et plus fort ; sous 1,49 m (col) rien ne bouge"""
    from scipy.interpolate import PchipInterpolator as Pi
    g,wx,nk=(1.13,1.035,.24) if k=='hugo' else (1.115,1.02,.06);p=np.array(p,float);y=p[:,1];C=1.771 if k=='hugo' else 1.767;ch=1.539
    top=C+.003;f=Pi([1.30,1.40,1.485,ch,C,C+.1],[1.30,1.40,1.485,top-(C-ch)*g,top,top+.1*g]);s=sst(1.485,1.55,y);r_=np.hypot(p[:,0],p[:,2]-.008)
    n_=1+nk*np.exp(-((y-1.515)/.036)**2)*(1-sst(.060,.085,r_))*sst(-.075,-.045,p[:,2])
    q=p.copy();q[:,1]=f(y);q[:,0]=p[:,0]*(1+(g*wx-1)*s)*n_;q[:,2]=.004+(p[:,2]-.004)*(1+(g-1)*s)*(1+(n_-1)*.8);return q
def make(k,rng):
    W=WHO[k];X=V.copy()
    for n,a in W['T']:X+=a*tg(n)
    for n,a in W['P']:X+=a*both(n)
    # repère du jeu : visage vers -z, menton-sommet = H, axe du crâne au centre du casque d'avant
    bod=np.array(G['body']);cy=X[bod].mean(1)
    hd=np.unique(bod[cy[:,1]>5.6]);h=X[hd];top=h[:,1].max();fr=h[(np.abs(h[:,0])<.12)&(h[:,2]>h[:,2].max()-1.1)]
    # menton : point bas du profil avant
    pf=h[(np.abs(h[:,0])<.10)&(h[:,2]>.9)];c_=mag(tg('chin_chin-height-incr'))>.8;chin=X[c_][:,1].min();s=W['H']/(top-chin);eyec=np.array([X[np.unique(sum(G['helper-%s-eye'%q],[]))].mean(0) for q in 'lr'])
    zc=(h[h[:,1]>chin+.6*(top-chin)][:,2].max()+h[h[:,1]>chin+.6*(top-chin)][:,2].min())/2
    O=A3(0,1.63,-.012);Y0=chin+.52*(top-chin)
    def loc(v):return np.stack([-(v[:,0])*s,(v[:,1]-Y0)*s,-(v[:,2]-zc)*s],1)+O+A3(0,.030,0)
    P=loc(X);yn=1.375
    F=P[bod];F=bod[(F[:,:,1].min(1)>yn)&((np.abs(F[:,:,0]).max(1)<.150)|(F[:,:,1].min(1)>1.535))];T=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]])
    # bouche et narines : on ne garde que ce qui se voit de l'extérieur, plus une marge
    u,inv=np.unique(T,return_inverse=True);T=inv.reshape(-1,3);x=P[u];at=np.stack([LIP[u],BRW[u]],1)
    m=trimesh.Trimesh(x,T,process=False);n=np.array(m.face_normals);c=x[T].mean(1);R=trimesh.ray.ray_pyembree.RayMeshIntersector(m) if trimesh.ray.has_embree else m.ray
    vis=np.zeros(len(T),bool);d=rng.normal(size=(60,3));d=norm(d);d[:,1]=np.abs(d[:,1])*.8-.25;d=norm(d)
    for q in d:
        i=np.where(n@q>.02)[0];vis[i]|=~R.intersects_any(c[i]+n[i]*3e-4,np.tile(q,(len(i),1)))
    adj=np.zeros(len(x),bool);adj[T[vis]]=1;T=T[adj[T].any(1)];u,inv=np.unique(T,return_inverse=True);T=inv.reshape(-1,3);x=x[u];at=at[u]
    # une subdivision lisse
    y,T2=trimesh.remesh.subdivide_loop(x,T,iterations=1);at=at[cKDTree(x).query(y,k=1)[1]]*0+ (lambda d,i:(at[i]*np.exp(-d/.0015)[...,None]).sum(1)/np.exp(-d/.0015).sum(1)[:,None])(*cKDTree(x).query(y,k=4));x,T=y,T2
    # col : la peau passe sous le tissu et en prend les attaches, le haut du cou suit la tête
    q=RDR[k];ra_=lambda n,w:np.frombuffer(base64.b64decode(q[n]),'<f4').reshape(-1,w).astype(float);pk_=np.abs(ra_('c',3)[:,1]-127.5)<2;Zs=W['Z'];sx=ra_('p',3)[pk_]/Zs;sn=ra_('n',3)[pk_];six=ra_('si',4)[pk_].astype(int);sw_=ra_('sw',4)[pk_]/255
    # face extérieure du tissu seulement
    o_=((sx-A3(0,1.40,0))*A3(1,.35,1)*sn).sum(1)>0;sx,sn,six,sw_=sx[o_],sn[o_],six[o_],sw_[o_];ts=cKDTree(sx);low=1-sst(1.50,1.535,x[:,1])
    ed=np.unique(np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1),axis=0);deg=np.maximum(np.bincount(ed.ravel(),minlength=len(x)),1)
    def lap(f,n,a=.6):
        for _ in range(n):
            s_=np.zeros_like(f);np.add.at(s_,ed[:,0],f[ed[:,1]]);np.add.at(s_,ed[:,1],f[ed[:,0]]);f=f*(1-a)+a*s_/(deg[:,None] if f.ndim>1 else deg)
        return f
    x0=x.copy();low=1-sst(1.49,1.56,x0[:,1])
    for it in range(10):
        dd,i=ts.query(x,k=6);wq=np.exp(-(dd/.012)**2)+1e-9;wq/=wq.sum(1,keepdims=True);nq=norm((sn[i]*wq[...,None]).sum(1));e_=((x[:,None]-sx[i])*wq[...,None]).sum(1);h_=(e_*nq).sum(1);tg_=np.linalg.norm(e_-nq*h_[:,None],axis=1);m_=(h_>-.011)*(dd[:,0]<.06)*np.exp(-(tg_/.010)**2)
        x=x-nq*((h_+.011)*m_*low)[:,None]
        if it<8:x=x0+lap(x-x0,14)
    dd,i=ts.query(x);e_=x-sx[i];tg_=np.linalg.norm(e_-sn[i]*(e_*sn[i]).sum(1)[:,None],axis=1);bs=np.clip((.045-dd)/.03,0,1)*np.exp(-(tg_/.016)**2)*low;WW=np.zeros((len(x),15));hw=sst(1.450,1.565,x[:,1]);WW[:,2]=hw;WW[:,1]=1-hw;S_=np.zeros_like(WW);np.add.at(S_,(np.arange(len(x))[:,None],six[i]),sw_[i]);WW=WW*(1-bs[:,None])+S_*bs[:,None];WW=lap(WW,10);WW/=WW.sum(1,keepdims=True)
    # la peau cachée loin du bord du col est retirée : elle ne peut plus traverser le tissu
    dd,i=ts.query(x);e_=x-sx[i];h_=(e_*sn[i]).sum(1);tg_=np.linalg.norm(e_-sn[i]*h_[:,None],axis=1);cov=(tg_<.012)&(h_<-.004)&(x[:,1]<1.50);dv_=cKDTree(x[~cov]).query(x)[0];T=T[~((cov&(dv_>.016))[T].all(1))];us,iv=np.unique(T,return_inverse=True);T=iv.reshape(-1,3);x=x[us];at=at[us];WW=WW[us]
    nn=vn(x,T);q=x-O;ang=np.arctan2(np.abs(q[:,0]),-q[:,2]);eL=loc(eyec);ey=eL[:,1].mean();ex=abs(eL[0,0])
    # cuir chevelu : ligne qui part du front, contourne la tempe et l'oreille, descend sur la nuque
    crown=x[:,1].max();H=W['H'];f=k=='lena'
    def line(a):return np.interp(a,[0,.35,.62,.95,1.18,1.42,1.62,1.9,2.4,3.15],[ey+x_*H for x_ in ([.285,.283,.255,.17,.03,-.02,.15,-.02,-.26,-.30] if not f else [.285,.28,.25,.18,.06,.05,.16,.02,-.20,-.25])])
    ear=(np.abs(q[:,0])>.062)&(np.abs(x[:,1]-(ey-.035*H/.23*1))<.040)&(np.abs(q[:,2]-.012)<.045)&(np.abs(nn[:,0])<2)
    hx=np.abs(x[:,0]);side=np.interp(x[:,1],[ey-.05,ey+.03,ey+.07],[.0705,.0745,.2])*W['H']/.232
    ear=(hx>side)&(x[:,1]>ey-.055)&(x[:,1]<ey+.030)&(q[:,2]>-.03)&(q[:,2]<.06)
    sc=sst(-.006,.007,x[:,1]-line(ang))*(1-ear)
    # occlusion
    m=trimesh.Trimesh(x,T,process=False);R=trimesh.ray.ray_pyembree.RayMeshIntersector(m) if trimesh.ray.has_embree else m.ray;occ=np.zeros(len(x));K=72;D=norm(rng.normal(size=(K,3)));wt=np.zeros(len(x))
    for d in D:
        w=nn@d;i=np.where(w>.05)[0];hit=R.intersects_any(x[i]+nn[i]*8e-4,np.tile(d,(len(i),1)));occ[i]+=w[i]*hit;wt[i]+=w[i]
    ao=np.clip(1-occ/np.maximum(wt,1e-6),0,1)**.8;
    # couleurs peintes : joues, nez et oreilles plus rouges, orbites plus sombres, lèvres, ombre de barbe
    S=W['skin'];col=np.tile(S,(len(x),1));no=lambda f:(np.sin(x@A3(1.1,1.7,.6)*f)+np.sin(x@A3(-1.3,.7,1.9)*f*1.31+1)+np.sin(x@A3(.4,-1.9,1.2)*f*.83+2))/3
    bl=lambda c,r:np.exp(-np.sum(np.square((np.stack([hx,x[:,1],x[:,2]],1)-c)/r),1))
    nose=x[np.argmin(x[:,2]+(np.abs(x[:,0])>.01)*9)];red=bl(A3(.045,ey-.045,-.075),A3(.022,.018,.03))*.55+bl(nose,A3(.016,.013,.018))*.5+ear*.45
    col=col*(1-red[:,None]*.6)+col*A3(1.18,.74,.66)*red[:,None]*.6;col*=(1+.05*no(170)+.035*no(420))[:,None]
    eb=bl(A3(ex,ey-.004,eL[0,2]-.004),A3(.021,.013,.05));col*=1-eb[:,None]*A3(.26,.32,.30)
    if not f:
        jaw=sst(ey-.052,ey-.075,x[:,1])*sst(1.505,1.53,x[:,1])*sst(.030,-.02,q[:,2])*(1-np.clip(at[:,0]*1.4,0,1));mu=bl(A3(0,ey-.0635,-.1),A3(.024,.006,.05));st=np.clip(jaw*.85+mu*.5,0,1)*(.75+.35*no(900));col=col*(1-st[:,None]*.42)+A3(.10,.068,.055)*st[:,None]*.42
    lp=sst(.30,.62,at[:,0])*(x[:,2]<-.055);col=col*(1-lp[:,None])+W['lip']*(1+.06*no(700))[:,None]*lp[:,None]
    sd=W['hair']*.75;col=col*(1-sc[:,None]*.93)+sd*sc[:,None]*.93
    col*=(.42+.58*ao)[:,None];ro=.50-.10*bl(A3(0,ey+.03,-.1),A3(.03,.04,.05))-.13*lp+.15*sc
    X_=[x];N_=[nn];C_=[col];R_=[ro];T_=[T];off=len(x)
    def add(a,b_,c,r,t):
        nonlocal off
        X_.append(a);N_.append(b_);C_.append(c);R_.append(r);T_.append(np.asarray(t)+off);off+=len(a)
    # yeux : iris et pupille en anneaux nets, regard droit devant
    for q_ in 'lr':
        i=np.unique(sum(G['helper-%s-eye'%q_],[]));e=loc(X[i]);c=(e.max(0)+e.min(0))/2;r=np.mean((e.max(0)-e.min(0))[:2])/2;th=np.radians([0,9,12.5,13,24,27.5,29,34,45,60,80,100]);ph=np.arange(28)/28*2*np.pi
        p=np.concatenate([np.stack([np.sin(t_)*np.cos(ph),np.sin(t_)*np.sin(ph),-np.full(28,np.cos(t_))],1) for t_ in th]);cc=[]
        for j,t_ in enumerate(np.degrees(th)):
            fib=(.75+.35*np.sin(ph*11+1)*np.sin(ph*5))[:,None];w=A3(.62,.56,.51)
            cc.append(np.tile(A3(.004,.004,.004),(28,1)) if t_<12.6 else W['eye']*fib*(1.25 if t_<20 else .8) if t_<27 else np.tile(W['eye']*.16,(28,1)) if t_<28.5 else np.tile(w*(1-.10*(t_>40)-.18*(t_>55)),(28,1)))
        cc=np.concatenate(cc);p2=p*r+c;p2[:,2]-=.0009*np.exp(-(np.repeat(np.degrees(th),28)/24)**4);cc*=(1-.55*sst(.10,.55,p[:,1]))[:,None]
        t=[(a*28+j,a*28+(j+1)%28,(a+1)*28+j) for a in range(len(th)-1) for j in range(28)]+[((a+1)*28+j,a*28+(j+1)%28,(a+1)*28+(j+1)%28) for a in range(len(th)-1) for j in range(28)];t=np.array(t);t=t[np.linalg.norm(np.cross(p2[t[:,1]]-p2[t[:,0]],p2[t[:,2]]-p2[t[:,0]]),axis=1)>1e-12]
        fn=np.cross(p2[t[:,1]]-p2[t[:,0]],p2[t[:,2]]-p2[t[:,0]]);t=t if (fn*p[t[:,0]]).sum()>0 else t[:,::-1];add(p2,p,cc,np.full(len(p2),.06),t)
    # cils du haut : fin ruban sombre
        for w_,z_ in(('2',1),('1',.5)):
            fs=np.array(sum([G[k_] for k_ in G if k_=='helper-%s-eyelashes-%s'%(q_,w_)],[]));t=np.concatenate([fs[:,[0,1,2]],fs[:,[0,2,3]]]);u,iv=np.unique(t,return_inverse=True);l_=loc(X[u]);t=iv.reshape(-1,3);nl=vn(l_,t);t=np.concatenate([t,t[:,::-1]]);near=np.min(np.linalg.norm(l_[:,None]-p2[None,::4],axis=2),1);l_=l_;add(l_,nl,np.tile(A3(.02,.012,.010) if z_==1 else W['skin']*.45,(len(l_),1)),np.full(len(l_),.7),t)
    # ---- mèches ----
    nb_=len(x)
    tree=cKDTree(x);cen=O+A3(0,.045,.004)
    def ribbon(P_,w,cv,hue,sh0,lift):
        """ruban effilé, bombé au milieu ; P_ : (n,3)"""
        m_=len(P_);tn=norm(np.gradient(P_,axis=0));o=norm(P_-cen);sd_=norm(np.cross(tn,o));up=norm(np.cross(sd_,tn));up*=np.sign((up*o).sum(1,keepdims=True)+1e-9)
        s_=np.linspace(0,1,m_);wd=w*np.interp(s_,[0,.15,.6,1],[.55,1,.95,.10]);L=P_-sd_*wd[:,None];R0=P_+sd_*wd[:,None]
        a=np.concatenate([L,R0]);n_=np.concatenate([norm(up-sd_*cv),norm(up+sd_*cv)]);c=np.concatenate([np.stack([np.clip(sh0+(1-sh0)*s_*1.6,0,1),np.full(m_,v_),np.full(m_,hue)],1) for v_ in(.02,.98)]);t=[]
        for e_ in(0,):
            for j in range(m_-1):A_,B_=e_*m_+j,(e_+1)*m_+j;t+=[(A_,B_,A_+1),(A_+1,B_,B_+1)]
        t=np.array(t);fn=np.cross(a[t[:,1]]-a[t[:,0]],a[t[:,2]]-a[t[:,0]]);
        if (fn*n_[t[:,0]]).sum()<0:t=t[:,::-1]
        return a,n_,c,t
    HX=[];HN=[];HC=[];HT=[];ho=0
    def lay(r_):
        nonlocal ho
        a,n_,c,t=r_;HX.append(a);HN.append(n_);HC.append(c);HT.append(t+ho);ho+=len(a)
    # racines : tirage régulier sur le cuir chevelu
    fa=np.linalg.norm(np.cross(x[T[:,1]]-x[T[:,0]],x[T[:,2]]-x[T[:,0]]),axis=1)/2*(sc[T].mean(1)>.45);M_=9000;i=rng.choice(len(T),M_,p=fa/fa.sum());u_=rng.random((M_,2));fl=u_.sum(1)>1;u_[fl]=1-u_[fl];rp=x[T[i,0]]+u_[:,:1]*(x[T[i,1]]-x[T[i,0]])+u_[:,1:]*(x[T[i,2]]-x[T[i,0]])
    want=1750 if not f else 1050;keep=[0];d_=np.linalg.norm(rp-rp[0],axis=1)
    for _ in range(want-1):j=int(np.argmax(d_*(.75+.25*rng.random(M_))));keep.append(j);d_=np.minimum(d_,np.linalg.norm(rp-rp[j],axis=1))
    rp=rp[keep]
    def out(p,h_,mx=None):
        d,i=tree.query(p,k=3);w=1/np.maximum(d,1e-5);w/=w.sum(1,keepdims=True);b_=(x[i]*w[...,None]).sum(1);n_=norm((nn[i]*w[...,None]).sum(1));e=((p-b_)*n_).sum(1);p=p+n_*np.maximum(h_-e,0)[:,None]
        if mx is not None:p=p-n_*np.maximum(np.maximum(e,h_)-mx,0)[:,None]*.75
        return p,n_
    # casque : la queue de cheval passe dessous, à la nuque
    CQ=helm.Casque(x,T,ey,A3(.60,.565,.49) if not f else A3(.030,.031,.034));zt=R.intersects_location(A3(0,ey-.052,.4)[None],A3(0,0,-1)[None],multiple_hits=False)[0][0,2]
    tie=A3(0,ey-.052,zt+.010);N=6 if not f else 8;pts=[rp];_,n0=out(rp,np.zeros(want))
    whorl=A3(.012,crown,O[2]+.045);hue=rng.random(want);lat=sst(crown-.085,crown-.030,rp[:,1])
    # mèches groupées : les voisines partagent une même direction, chacune garde un petit écart
    gc=rp[rng.choice(want,150,replace=False)];gi=cKDTree(gc).query(rp)[1];rj=rng.normal(size=(150,3))[gi]*.85+rng.normal(size=(want,3))*.35
    if not f:
        L_=np.interp(rp[:,1],[ey-.075,ey-.02,ey+.03,ey+.060,crown-.015],[.007,.012,.024,.046,.066])*(.75+.5*rng.random(want));fw=norm(rp-whorl);d0=fw*.55*lat[:,None]+A3(.38,.0,-.80)*lat[:,None]+(A3(0,-1.,.28))*(1-lat)[:,None];p=rp+n0*.0012
        for j in range(1,N):
            s_=j/(N-1);dn=d0+rj*.16+n0*(1.0*(1-s_)**1.5*lat+.10*(1-s_))[:,None]+A3(0,-.75,0)*s_*lat[:,None];p=p+norm(dn)*(L_/(N-1))[:,None];p,_=out(p,.0022+.0065*lat*np.sin(np.pi*min(s_*1.05,1))+.0030*hue*(.35+.65*lat),.006+.016*lat);pts.append(p)
        wid=.0024+.0012*lat
    else:
        p=rp+n0*.001
        for j in range(1,N):
            s_=j/(N-1);b_=rp+(tie+rng.normal(size=(want,3))*.0+rj*.004-rp)*s_;p,_=out(b_,.0032+.0060*np.sin(np.pi*min(s_*1.05,1))+.0030*hue);pts.append(p)
        wid=np.full(want,.0036)
    Q=np.stack(pts,1)
    # sous la coque les mèches sont plaquées ; celles qui n'en sortent pas sont inutiles
    dr=Q[...,1]-CQ.rim(CQ.ang(Q));vis_=dr.min(1)<.004;sh_=Q.shape;q_=Q.reshape(-1,3);d_,i_=tree.query(q_,k=3);w_=1/np.maximum(d_,1e-5);w_/=w_.sum(1,keepdims=True);b_=(x[i_]*w_[...,None]).sum(1);n_=norm((nn[i_]*w_[...,None]).sum(1));e_=((q_-b_)*n_).sum(1);q_=q_-n_*(np.maximum(e_-.0028,0)*sst(-.022,.002,dr.ravel()))[:,None];Q=q_.reshape(sh_)
    for i in range(want):
        if not vis_[i]:continue
        if f and np.linalg.norm(rp[i]-tie)<.010:continue
        lay(ribbon(Q[i],wid[i]*(.75+.5*rng.random()),.55,hue[i]*.75+.25*(gi[i]*.618%1),.40 if not f else .60,0))
    # sourcils : petits poils couchés vers la tempe
    bw=np.where((at[:,1]>.55)&(x[:,2]<-.06))[0];by=x[bw];SB=[]
    for sg in(-1,1):
        n_b=46
        for j in range(n_b):
            u=(j+.5)/n_b;px=ex-.0165+.040*u;py=ey+(.0205 if not f else .0225)+.0055*np.sin(u*2.2)-.0055*max(0,u-.62)*2.4;th_=(.0046 if not f else .0033)*(1-.65*u**2)
            for r_ in np.linspace(-.5,.5,3):
                a0=A3(sg*(px+.0012*rng.normal()),py+r_*th_,-.2);loc_,_r,_t=R.intersects_location(a0[None],A3(0,0,1)[None],multiple_hits=False)
                if not len(loc_):continue
                a0=loc_[0];dv=A3(sg*(.6+.5*u),(.75*(1-u)-.10)*(1 if r_<.2 else .3),0);q_=np.array([a0+norm(dv)*(.0068*t) for t in(0,.5,1)]);q_,_=out(q_,np.full(len(q_),.0009));lay(ribbon(q_,.00085,.3,rng.random(),.6,0))
    if not HX:raise SystemExit
    Z=W['Z'];hx_=np.concatenate(HX);hn=np.concatenate(HN);hc=np.concatenate(HC);ht=np.concatenate(HT)
    # la chevelure s'assombrit vers le cuir : densité de mèches au-dessus
    X_,N_,C_,R_,T_=map(np.concatenate,(X_,N_,C_,R_,T_))
    print(k,'tete',len(T_),'meches',len(ht),'oeil y',round(ey,3),'sommet',round(crown,3),'menton',round(loc(np.array([[0,chin,0]]))[0,1],3),'attache',tie.round(3).tolist(),X_.min(0).round(3),X_.max(0).round(3))
    tail=None
    if f:
        # queue de cheval : un faisceau de mèches autour d'une ligne souple, serré à l'élastique, effilé au bout
        cp=np.array([A3(0,0,-.012),A3(0,-.004,.022),A3(0,-.035,.058),A3(0,-.11,.080),A3(0,-.20,.083),A3(0,-.29,.072)]);tt=np.linspace(0,1,12);C0=np.stack([np.interp(tt,np.linspace(0,1,6),cp[:,i]) for i in range(3)],1)
        for _ in range(2):C0[1:-1]=(C0[:-2]+2*C0[1:-1]+C0[2:])/4
        HX=[];HN=[];HC=[];HT=[];ho=0;cen=None;tg_=norm(np.gradient(C0,axis=0));ax=A3(1,0,0);bx=norm(np.cross(tg_,ax))
        for i in range(520):
            a_=rng.random()*2*np.pi;rr=np.sqrt(rng.random())*.55+.45;end=1-.42*rng.random()**1.6;tq=np.linspace(0,end,10);cc=np.stack([np.interp(tq,tt,C0[:,i_]) for i_ in range(3)],1);bb=norm(np.stack([np.interp(tq,tt,bx[:,i_]) for i_ in range(3)],1));Rr=np.interp(tq,[0,.10,.17,.35,.7,1],[.016,.0125,.021,.031,.027,.006]);wv=.0022*np.sin(tq*17+a_*3)
            o_=np.cos(a_+tq*.5)[:,None]*ax*.95+np.sin(a_+tq*.5)[:,None]*bb;P_=cc+o_*((Rr*rr)+wv)[:,None];m_=10;tn=norm(np.gradient(P_,axis=0));up=norm(o_-(o_*tn).sum(1,keepdims=True)*tn);sd_=norm(np.cross(tn,up));wd=.0030*(.7+.6*rng.random())*np.interp(np.linspace(0,1,m_),[0,.2,.7,1],[.7,1,.9,.12])
            a=np.concatenate([P_-sd_*wd[:,None],P_+sd_*wd[:,None]]);n_=np.concatenate([norm(up-sd_*.55),norm(up+sd_*.55)]);h_=rng.random();c=np.concatenate([np.stack([np.clip(.35+.75*(rr-.45)/.55*np.ones(m_)+.15*np.linspace(0,1,m_),0,1),np.full(m_,v_),np.full(m_,h_)],1) for v_ in(.02,.98)]);t=np.array(sum([[(j,m_+j,j+1),(j+1,m_+j,m_+j+1)] for j in range(m_-1)],[]))
            fn=np.cross(a[t[:,1]]-a[t[:,0]],a[t[:,2]]-a[t[:,0]]);t=t if (fn*n_[t[:,0]]).sum()>0 else t[:,::-1];lay((a,n_,c,t))
        # élastique
        ph=np.arange(20)/20*2*np.pi;ps=np.arange(8)/8*2*np.pi;c1=C0[1]+(C0[2]-C0[1])*.25;tn=norm(C0[2]-C0[0]);b1=norm(np.cross(tn,ax));a=[];n_=[]
        for u in ph:
            o_=np.cos(u)*ax+np.sin(u)*b1
            for w_ in ps:q_=o_*np.cos(w_)+tn*np.sin(w_);a.append(c1+o_*.0145+q_*.0042);n_.append(q_)
        t=np.array(sum([[(i*8+j,((i+1)%20)*8+j,i*8+(j+1)%8),(i*8+(j+1)%8,((i+1)%20)*8+j,((i+1)%20)*8+(j+1)%8)] for i in range(20) for j in range(8)],[]));a=np.array(a);n_=np.array(n_);fn=np.cross(a[t[:,1]]-a[t[:,0]],a[t[:,2]]-a[t[:,0]]);t=t if (fn*n_[t[:,0]]).sum()>0 else t[:,::-1];lay((a,n_,np.tile(A3(.0,.5,.0),(160,1)),t))
        tail=pack(np.concatenate(HX)*1.11,np.concatenate(HN),np.concatenate(HT),np.concatenate(HC),np.full(ho,.4));print('   queue',len(np.concatenate(HT)))
    WA=np.zeros((len(X_),15));WA[:,2]=1;WA[:nb_]=WW;si=np.argsort(-WA,1)[:,:4];sw=np.take_along_axis(WA,si,1);sw/=sw.sum(1,keepdims=True);print('   attache queue',(fit(tie[None],k)[0]*Z).round(4));
    cx,cn,cc,cr,ct,rg=CQ.build();wh=np.zeros((len(cx),15));wh[:,2]=1;wh[~rg]=WW[cKDTree(x).query(cx[~rg])[1]];s2=np.argsort(-wh,1)[:,:4];w2=np.take_along_axis(wh,s2,1);w2/=w2.sum(1,keepdims=True);RDR['cap_'+k]=pack(fit(cx,k)*Z,cn,ct,np.sqrt(np.clip(cc,0,1)),cr,(s2,w2));print('   casque',len(ct))
    return tail,pack(fit(X_,k)*Z,N_,T_,np.sqrt(np.clip(C_,0,1)),R_,(si,sw)),pack(fit(hx_,k)*Z,hn,ht,hc,np.full(len(hx_),.4))
RDR=json.load(open(OUT))
def slim(q):
    """ceinture : le pantalon rentre un peu sous le T-shirt, pour ne plus le traverser"""
    if q.get('slim'):raise SystemExit('relancer asm.py et board.py avant')
    f=lambda n,w:np.frombuffer(base64.b64decode(q[n]),'<f4').reshape(-1,w).copy();c=f('c',3)[:,1];m=c<2
    P0=f('p',3)[m]
    for n in('p','o'):  # pas la forme du schuss : le T-shirt y remonte dans le dos
        v=f(n,3);e=v[m]*A3(1,0,1)-A3(0,0,P0[P0[:,1]>.85][:,2].mean());rr=np.linalg.norm(e,axis=1,keepdims=True);a=(sst(.74,.86,P0[:,1])*(1-.6*sst(-.02,.08,P0[:,2])))[:,None]*np.minimum(.040,rr*.3);v[m]-=e/np.maximum(rr,1e-6)*a;q[n]=b64(v,'<f4')
    # ombre cuite là où le pantalon passait devant le T-shirt : reprise sur le tissu voisin sain
    C=f('c',3);p=f('p',3);n=f('n',3);s=np.abs(C[:,1]-127.5)<2;ext=s&((n*(p*A3(1,0,1))).sum(1)>0)&(p[:,1]<1.02);bad=ext&(C[:,0]<200);src=np.where(ext&~bad)[0];d,i=cKDTree(np.c_[p[src],n[src]*.05]).query(np.c_[p[bad],n[bad]*.05],k=16);w=1/(d+.004);C[bad,0]=np.round(np.maximum((C[src][i,0]*w).sum(1)/w.sum(1)-6,C[bad,0]));q['c']=b64(C,'<f4')
    q['slim']=2
if __name__=='__main__':
    for k in WHO:slim(RDR[k])
    for k in WHO:
        q,RDR["head_"+k],RDR["mane_"+k]=make(k,np.random.default_rng(5))
        if q:RDR["tail"]=q
    json.dump(RDR,open(OUT,'w'))
