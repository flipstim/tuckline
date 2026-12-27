exec(open('/home/claude/build/cl/rider.py').read())
UP,US=.85,.50
IDX={n:i for i,n in enumerate(NAMES)}
def body(F,Z):
    A=.90 if F else 1.;J=dict(ank=V(.1,.10,0),knee=V(.105,.50,-.012),hip=V(.095,.93,0),sh=V(.160 if F else .185,1.41,.005));dr=V(.55,-.83,0);dr/=np.linalg.norm(dr);J['elb']=J['sh']+dr*.285;J['wri']=J['elb']+dr*.25
    c=[];add=lambda ba,a,bb,b,ra,rb:c.append((IDX[ba],V(*a)*Z,IDX[bb],V(*b)*Z,ra*Z,rb*Z))
    g=.112 if F else .106
    add('pelvis',(-.062,.93,.012),'pelvis',(.062,.93,.012),g,g);add('pelvis',(-.05,.99,.004),'pelvis',(.05,.99,.004),.104*A,.104*A);add('pelvis',(-.046,1.05,.002),'pelvis',(.046,1.05,.002),.100*A,.100*A)
    for s in(-1,1):
        S='R' if s>0 else 'L';add('pelvis',(s*.045,1.04,.002),'chest',(s*.068,1.25,.004),.098*A,.110*A);add('chest',(s*.060,1.27,.006),'chest',(s*.105*A,1.375,.010),.108*A,.076);add('chest',(s*.03,1.40,.01),'chest',(s*(J['sh'][0]-.012),1.405,.008),.066,.062)
        if F:add('chest',(s*.066,1.30,-.058),'chest',(s*.066,1.30,-.062),.072,.070)
        add('pelvis',(s*.066,.905,.045),'pelvis',(s*.07,.93,.03),.094,.09)
        m=lambda a:a*V(s,1,1);add('ua'+S,m(J['sh']),'ua'+S,m(J['elb']),.066*A,.054*A);add('fa'+S,m(J['elb']),'fa'+S,m(J['wri']),.045*A,.031*A)
        add('th'+S,m(J['hip']),'th'+S,m(J['knee']),.084,.060);add('sh'+S,m(J['knee']),'sh'+S,m(J['knee']*.6+J['ank']*.4+V(0,0,.012)),.060,.057);add('sh'+S,m(J['knee']*.6+J['ank']*.4+V(0,0,.012)),'sh'+S,m(J['ank']),.057,.046)
        add('ft'+S,m(J['ank']+V(0,-.018,.030)),'ft'+S,m(J['ank']+V(.004,-.050,-.11)),.064,.046);add('ft'+S,m(J['ank']+V(0,.015,.02)),'ft'+S,m(J['ank']+V(0,.05,.012)),.060,.052);add('ft'+S,m(J['ank']+V(0,-1.09,-.03)),'ft'+S,m(J['ank']+V(0,-1.09,-.031)),1.,1.)
    return c,J,dr
def garments(K):
    F=K=='lena';Z=.955 if F else 1.;A=.87 if F else 1.;cols,J,dr=body(F,Z);rig=Rig(K,Z);HEM=.838;SL=.175 if F else .215;Mx=lambda p:np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1);smx=lambda a,b,k:-sm(-a,-b,k)
    ys_=np.linspace(0,1.6,65);cub=lambda a,b:Pc(a,b)(np.clip(ys_,a[0],a[-1]))
    def tube(p,hx,hz):y=p[...,1];X=np.interp(y,ys_,hx);Q=np.interp(y,ys_,hz);k0=np.sqrt((p[...,0]/X)**2+(p[...,2]/Q)**2);k1=np.sqrt((p[...,0]/X**2)**2+(p[...,2]/Q**2)**2);return k0*(k0-1)/np.maximum(k1,1e-5)
    LX=cub([.0,.12,.30,.50,.70,.86],[.076,.075,.076,.083,.097,.104]) if F else cub([.0,.12,.30,.50,.70,.86],[.080,.079,.079,.087,.100,.107]);LZ=LX*1.10
    def legs(p):
        q=Mx(p);y=q[...,1];l=q-np.stack([np.interp(y,[.05,.5,.93],[.122,.126,.100]),0*y,np.interp(y,[.05,.30,.5,.93],[.010,.018,-.008,.004])],-1);d=smx(tube(l,LX,LZ),y-.90,.05);d=sm(d,ell(p,V(0,.965,.014),V(.172 if F else .166,.14,.132 if F else .125)),.045);return sm(d,ell(q,V(.07,.90,.055),V(.094,.10,.085)),.04)
    SY=[.78,.90,1.02,1.15,1.28,1.38,1.46];SX=cub(SY,[.212,.205,.184,.168,.170,.160,.13] if F else [.212,.208,.200,.198,.203,.194,.15]);SZ=cub(SY,[.162,.158,.142,.132,.142,.122,.09] if F else [.156,.153,.146,.146,.152,.130,.095])
    def top(p):
        q=Mx(p);d=smx(tube(p,SX,SZ),p[...,1]-1.405,.06)
        if F:d=sm(d,ell(q,V(.066,1.305,-.066),V(.080,.080,.068)),.05)
        d=sm(d,cone(q,V(.050,1.452,.010),J['sh']+V(-.015,.002,.004),.056*A,.070*A),.045);return sm(d,cone(q,J['sh'],J['sh']+dr*.30,.077*A,.098*A),.035)
    res={}
    # pantalon
    v,t=iso(legs,(-.27,-.10,-.2),(.27,1.13,.24),.012);v,t=clip(v,t,1.0-v[:,1]);v,t=clip(v,t,v[:,1]-.088);v,t=remesh(v,t,.0088);v[:,1]=np.where(v[:,1]>.9985,1.0,np.where(v[:,1]<.0895,.088,v[:,1]))
    v=v*Z;JJ=dict(bones={n:(V(*POSE[K]['j'][n][0]),V(*POSE[K]['j'][n][1])) for n in NAMES},rs={'chest':.75,'pelvis':.8});ix,w=skin(v,JJ,.036);
    # pantalon : pas de lien avec le buste ni les bras
    bad=~np.isin(ix,[0,3,4,5,6,7,8]);w=np.where(bad,0,w);w/=w.sum(1,keepdims=True);ix,w=smoothw(ix,w,t,8);pk=np.clip((v[:,1]/Z-.955)/.03,0,1)*.25
    Lk=lambda m,d:1+.035*d[:,1]*np.clip((.62-m[:,1]/Z)/.2,0,1)+.02*d[:,1]-.17*(1-d[:,1])*np.clip((m[:,1]/Z-.945)/.03,0,1)
    x=drape(v,t,rig,ix,w,cols,pk,Lk,2.2,u1=UP);x2=drape(v,t,rig,ix,w,cols,pk,Lk,2.2,u1=2.,u0=UP,x0=x,frames=(2,80,90));res['pant']=(v,t,x,ix,w,x2)
    # t-shirt
    v,t=iso(top,(-.56,.70,-.26),(.56,1.60,.26),.012);q=Mx(v);s=(q-J['sh'])@dr;arm=(q[:,0]>J['sh'][0]-.02)&(np.abs((q-J['sh'])[:,:2]@np.array([-dr[1],dr[0]]))<.14)&(s>.05)&(tube(v,SX,SZ)>.02)
    v,t=clip(v,t,np.where(arm,SL-s,1.));v,t=clip(v,t,v[:,1]-HEM);v,t=clip(v,t,np.linalg.norm((v-V(0,1.50,.004))*V(1,.80,1),axis=-1)-.070);v,t=remesh(v,t,.0088);v=v*Z
    ix,w=skin(v,JJ,.036);bad=np.isin(ix,[2,3,4,5,6,7,8,11,14]);w=np.where(bad,1e-9,w);w/=w.sum(1,keepdims=True);
    # la manche suit le bras jusqu'à l'aisselle, sans rester collée au buste
    q=Mx(v/Z);s=(q-J['sh'])@dr;W=np.zeros((len(v),15));np.put_along_axis(W,ix,w,1);b=np.clip((tube(v/Z,SX,SZ)-.004)/.022,0,1)*np.clip((s-.01)/.05,0,1);W*=1-b[:,None];W[np.arange(len(v)),np.where(v[:,0]>0,IDX['uaR'],IDX['uaL'])]+=b;ix=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,ix,1);w/=w.sum(1,keepdims=True);ix,w=smoothw(ix,w,t,5)
    nk=np.linalg.norm((v/Z-V(0,1.50,.004))*V(1,.80,1),axis=-1)-.070;pk=np.clip(1-nk/.018,0,1)*.12
    Lk=lambda m,d:1+.012*d[:,1]
    x=drape(v,t,rig,ix,w,[(*c[:4],c[4]+g,c[5]+g) for c in cols if c[4]<.9 for g in[.020*Z if c[0] in(0,3,6) else 0]],pk,Lk,1.0,u1=US,hem=lambda m:m[:,1]/Z<HEM+.03);x2=drape(v,t,rig,ix,w,[(*c[:4],c[4]+g,c[5]+g) for c in cols if c[4]<.9 for g in[.020*Z if c[0] in(0,3,6) else 0]],pk*2.5,Lk,1.6,u1=2.,u0=US,x0=x,frames=(2,90,100),hem=lambda m:m[:,1]/Z<HEM+.03);res['shirt']=(v,t,x,ix,w,x2)
    return res,rig,cols,J,dr
def view(res,name,size=1000,cols=None,rig=None,u=1.):  # contrôle : rendu ombré par lancer de rayons
    import cv2,trimesh;from trimesh.ray.ray_pyembree import RayMeshIntersector as RI
    import cv2;im=[]
    if cols:  # corps
        R,P=rig.at(u);res=dict(res)
        for i,(ba,a,bb,b,ra,rb) in enumerate(cols):
            if ra>.9:continue
            a=R[ba]@(a-rig.j[ba])+P[ba];b=R[bb]@(b-rig.j[bb])+P[bb]
            for q in(0,.25,.5,.75,1):S=trimesh.creation.icosphere(3,ra+(rb-ra)*q);S.vertices+=a+(b-a)*q;res[f'c{i}{q}']=(None,np.array(S.faces),np.array(S.vertices))
    vs=np.concatenate([r[2] for r in res.values()]);o=0;ts=[];cl=[]
    for k,r in res.items():ts.append(r[1]+o);o+=len(r[2]);cl+= [dict(pant=(.35,.45,.62),shirt=(.75,.22,.2)).get(k,(.7,.7,.7))]*len(r[1])
    t=np.concatenate(ts);n=vnorm(vs,t);m=trimesh.Trimesh(vs,t,process=False);R=RI(m);cl=np.array(cl);c0=(vs.max(0)+vs.min(0))/2
    for az in(2.6,-.5,1.3):
        d=np.array([-np.sin(az),0,np.cos(az)]);r=np.array([np.cos(az),0,np.sin(az)]);h=1.55;W=size*2//3;yy,xx=np.mgrid[0:size,0:W];o_=c0-d*3+((xx/W-.5)*h*2/3)[...,None]*r+((.5-yy/size)*h)[...,None]*np.array([0,1,0]);o_=o_.reshape(-1,3);D_=np.tile(d,(len(o_),1))
        loc,ray,tri=R.intersects_location(o_,D_,multiple_hits=False);I=np.ones((len(o_),3))*.18;b=trimesh.triangles.points_to_barycentric(vs[t[tri]],loc);nn=(n[t[tri]]*b[...,None]).sum(1);nn/=np.linalg.norm(nn,axis=1,keepdims=True);nn*=np.sign(-(nn@d))[:,None]
        L=np.array([.5,.7,0])-d*.35;L=r*.6+np.array([0,.7,0])-d*.3;L/=np.linalg.norm(L);sh=R.intersects_any(loc+nn*2e-3,np.tile(L,(len(loc),1)));I[ray]=cl[tri]*(.28+.25*nn[:,1:2]*.5+.95*np.clip(nn@L,0,1)[:,None]*(1-.8*sh)[:,None]);im.append(I.reshape(size,W,3))
    cv2.imwrite(name,(np.clip(np.concatenate(im,1),0,1)**(1/2.2)*255).astype('u1')[...,::-1])
if __name__=='__main__':
    import pickle
    for K in sys.argv[1].split(','):
        r=garments(K);pickle.dump(r[0],open(f'{K}.pkl','wb'));view(r[0],f'v_{K}.png',cols=r[2],rig=r[1])
