import numpy as np,json,base64,cv2
from skimage.measure import marching_cubes
O='/home/claude/real/a/';V=lambda *a:np.array(a,float)
def sm(a,b,k):h=np.clip(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)
def ell(p,c,r,rot=None):
    q=p-c
    if rot is not None:q=q@rot
    k0=np.linalg.norm(q/r,axis=-1);k1=np.linalg.norm(q/np.square(r),axis=-1);return k0*(k0-1)/np.maximum(k1,1e-6)
def cone(p,a,b,ra,rb):
    ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)-(ra+(rb-ra)*t)
def rbox(p,c,h,r):q=np.abs(p-c)-(np.array(h)-r);return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def rx(a):c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def rz(a):c,s=np.cos(a),np.sin(a);return np.array([[c,-s,0],[s,c,0],[0,0,1]])
G=np.random.default_rng(4);N3=G.random((48,48,48))
def n3(p):
    from scipy.ndimage import map_coordinates
    return map_coordinates(N3,[(p[...,i]%48).ravel() for i in range(3)],order=1,mode='grid-wrap').reshape(p.shape[:-1])*2-1
def mesh(f,lo,hi,st):
    g=[np.arange(l,h+st,st) for l,h in zip(lo,hi)];P=np.stack(np.meshgrid(*g,indexing='ij'),-1).astype('f8');d=np.concatenate([f(P[i:i+16]) for i in range(0,len(P),16)])
    v,t,_,_=marching_cubes(d,0,spacing=(st,)*3);v=v+np.array(lo)
    e=st*.45;nr=np.stack([f(v+e*np.eye(3)[i])-f(v-e*np.eye(3)[i]) for i in range(3)],-1);nr/=np.linalg.norm(nr,axis=1,keepdims=True)
    # sens des triangles
    fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]);bad=(fn*nr[t[:,0]]).sum(1)<0;t=t.copy();t[bad]=t[bad][:,::-1]
    return v,nr,t
b64=lambda a:base64.b64encode(a.tobytes()).decode()
def pack(v,n,t,**kw):
    lo=v.min(0);sc=max((v.max(0)-lo).max(),1e-6);o=dict(lo=lo.tolist(),sc=float(sc),nv=len(v),nt=len(t),p=b64(np.round((v-lo)/sc*65535).astype('<u2')),n=b64(np.round(n*127).astype('i1')),i=b64(t.astype('<u4' if len(v)>65535 else '<u2')))
    if 'c' in kw:o['c']=b64(np.round(np.clip(kw['c'],0,1)*255).astype('u1'))
    if 'uv' in kw:o['uv']=b64(kw['uv'].astype('<f4'))
    if 'sw' in kw:o['si']=b64(kw['si'].astype('u1'));o['sw']=b64(np.round(kw['sw']*255).astype('u1'))
    if 'r' in kw:o['r']=b64(np.round(np.clip(kw['r'],0,1)*255).astype('u1'))
    return o
def seg(p,a,b):ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)
NAMES=['pelvis','chest','head','thR','shR','ftR','thL','shL','ftL','uaR','faR','haR','uaL','faL','haL']
def skin(v,J,s=.028):
    D=[];
    for nme in NAMES:
        a,b=J['bones'][nme];d=seg(v,a,b)*J.get('rs',{}).get(nme,1)
        if nme[-1] in'RL':d=d+np.clip((-v[:,0] if nme[-1]=='R' else v[:,0]),0,1)*1.5
        D.append(d)
    D=np.stack(D,1);w=np.exp(-(D-D.min(1,keepdims=True))/s);ix=np.argsort(-w,1)[:,:4];w=np.take_along_axis(w,ix,1);w/=w.sum(1,keepdims=True);return ix,w
out={}
# ---------------- le rider ----------------
def human(F,K):
    A=.87 if F else 1.;Z=.955 if F else 1.
    J=dict(ank=V(.1,.10,0),knee=V(.105,.50,-.012),hip=V(.095,.93,0),neck=V(0,1.47,.005),head=V(0,1.63,-.01),sh=V(.160 if F else .185,1.41,.005));dr=V(.55,-.83,0);dr/=np.linalg.norm(dr);J['elb']=J['sh']+dr*.285;J['wri']=J['elb']+dr*.25;J['hand']=J['wri']+dr*.16
    m=lambda a:a*V(-1,1,1);B={'pelvis':(V(0,.93,0),V(0,1.05,0)),'chest':(V(0,1.12,0),V(0,1.42,0)),'head':(V(0,1.53,0),V(0,1.72,0))}
    for S,g in(('R',lambda a:a),('L',m)):
        B['th'+S]=(g(J['hip']),g(J['knee']));B['sh'+S]=(g(J['knee']),g(J['ank']+V(0,.03,0)));B['ft'+S]=(g(J['ank']+V(0,-.05,.03)),g(J['ank']+V(0,-.06,-.13)));B['ua'+S]=(g(J['sh']),g(J['elb']));B['fa'+S]=(g(J['elb']),g(J['wri']));B['ha'+S]=(g(J['wri']),g(J['hand']))
    J['bones']=B;J['rs']={'chest':.75,'pelvis':.8}
    M=lambda p:np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1)
    def legs(p):
        q=M(p);d=cone(q,J['hip']+V(-.005,-.02,.0),J['knee'],.092*(.96 if F else 1),.064*A);d=sm(d,ell(q,V(.1,.77,-.028),V(.075,.17,.075)*(.95 if F else 1)),.03);d=sm(d,cone(q,J['knee'],J['ank']+V(0,.02,0),.063*A,.058*(.80 if F else 1)),.03);d=sm(d,ell(q,V(.105,.37,.03),V(.055,.12,.055)*(.92 if F else 1)),.03);d=sm(d,ell(q,V(.075,.93,.055),V(.09,.10,.088) if F else V(.085,.095,.085)),.04);d=sm(d,ell(p,V(0,.98,.005),V(.163 if F else .155,.11 if F else .10,.105)),.04)
        w=np.exp(-((q[...,1]-.5)/.09)**2)+.9*np.exp(-((q[...,1]-.16)/.07)**2)+.7*np.exp(-((q[...,1]-.88)/.06)**2)+.18
        f=np.abs(n3(p*V(14,34,14)+n3(p*9)[...,None]*1.5))-.3;f2=n3(p*V(40,70,40));return d-w*(.008*(1-np.abs(f)*1.8)+.0015*f2)
    def shoe(p):
        q=M(p)-J['ank'];d=cone(q,V(0,-.045,.05),V(.004,-.055,-.12),.043,.040);d=sm(d,ell(q,V(0,-.005,.03),V(.045,.055,.055)),.025);d=np.maximum(d,-(q[...,1]+.085));s=np.abs(q[...,1]+.083)-.013;pl=np.sqrt(np.square(q[...,0]/.05)+np.square((q[...,2]+.035)/.152))-1;sole=np.maximum(s,pl*.05);return np.minimum(d,sole)
    def jacket(p):
        q=M(p);d=ell(p,V(0,1.29,.002),V(.146,.20,.103) if F else V(.175,.21,.12));d=sm(d,ell(q,V(.066,1.315,-.070) if F else V(.075,1.345,-.055),V(.068,.066,.062) if F else V(.095,.075,.065)),.035 if F else .04);d=sm(d,ell(p,V(0,1.09,.0),V(.120,.17,.090) if F else V(.152,.17,.108)),.05);d=sm(d,cone(q,V(.045,1.475,.012),J['sh']+V(-.015,.01,.005),.047*A,.056*A),.04);d=sm(d,ell(p,V(0,.965,0),V(.166 if F else .17,.065,.114 if F else .12)),.03);d=np.maximum(d,.925-p[...,1])
        a=cone(q,J['sh'],J['elb'],.068*A*.96,.052*A);a=sm(a,cone(q,J['elb'],J['wri']-dr*.01,.052*A,.041*A),.02);d=sm(d,a,.04);d=sm(d,cone(p,V(0,1.47,.008),V(0,1.525,-.004),.066,.064),.012)
        s=(q-J['sh'])@dr;arm=(np.abs(q[...,0])>J['sh'][0]+.015);w=np.where(arm,np.exp(-((s-.285)/.08)**2)+.6*np.exp(-((s-.50)/.04)**2)+.22,.75*np.exp(-((p[...,1]-1.02)/.09)**2)+.5*np.exp(-((q[...,0]-.17)/.05)**2)*np.exp(-((p[...,1]-1.32)/.08)**2)+.2)
        f=np.abs(n3(p*V(16,36,16)+7+n3(p*8)[...,None]*1.5))-.3;z=np.where((np.abs(p[...,0])<.006)&(p[...,2]<0),.003,0);return d-w*(.010*(1-np.abs(f)*1.8)+.0015*n3(p*60))+z
    def glove(p):
        q=M(p);h=J['wri']+dr*.05;sd=V(0,0,1);d=ell(q,h,V(.043,.05,.046));d=sm(d,cone(q,J['wri']-dr*.035,J['wri']+dr*.02,.043,.036),.012)
        for i in range(4):
            a=h+dr*.03+sd*(i-1.5)*.021;b=a+dr*(.045-.006*abs(i-1.2));c=b+V(-.030,-.018,0);d=sm(d,np.minimum(cone(q,a,b,.0125,.0115),cone(q,b,c,.0115,.010)),.006)
        t=h+sd*-.036+dr*-.005;d=sm(d,cone(q,t,t+dr*.05+sd*-.018+V(-.012,0,0),.0135,.0115),.008);puck=np.maximum(np.linalg.norm((q-(h+V(-.034,-.026,0)))-(((q-(h+V(-.034,-.026,0)))@V(-.83,-.55,0))[...,None])*V(-.83,-.55,0),axis=-1)-.032,np.abs((q-(h+V(-.034,-.026,0)))@V(-.83,-.55,0))-.009);return np.minimum(d,puck)
    parts=[legs,shoe,jacket,glove]
    f=lambda p:np.minimum.reduce([g(p) for g in parts]);v,n,t=mesh(f,(-.64,0,-.24),(.64,1.62,.2),.0105)
    k=np.argmin(np.stack([g(v) for g in parts],1),1);q=M(v);c=np.zeros((len(v),3));r=np.full(len(v),.85)
    nz=n3(v*55)*.5+n3(v*20)*.5
    c[k==0]=V(.035,.036,.042) if F else V(.085,.115,.165);fade=np.exp(-((v[:,1]-.6)/.16)**2)*np.clip(-n[:,2],0,1);c[k==0]+=(fade[:,None]*V(.10,.115,.13)*(.15 if F else 1)+nz[:,None]*.022)[k==0]
    c[k==1]=V(.055,.055,.06);sole=(k==1)&(v[:,1]<.034);c[sole]=V(.72,.70,.64);r[k==1]=.6
    red=V(.50,.045,.03);dark=V(.045,.05,.06);yoke=(v[:,1]>1.335+.12*np.abs(v[:,0]));side=(q[:,0]>(.105 if F else .135))&(q[:,0]<(.17 if F else .2))&(v[:,1]<1.33);cj=np.where((yoke|side)[:,None],dark,red);band=np.abs(v[:,1]-(1.325+.12*np.abs(v[:,0])))<.011;cj[band]=V(.78,.77,.72);zip_=(np.abs(v[:,0])<.007)&(v[:,2]<0);cj[zip_]=V(.05,.05,.05);cj+=nz[:,None]*.012;c[k==2]=cj[k==2];r[k==2]=.62
    c[k==3]=V(.03,.03,.034);r[k==3]=.7;puck=(k==3)&(np.abs(((q-(J['wri']+dr*.05+V(-.034,-.026,0)))@V(-.83,-.55,0)))<.0105)&(((q-(J['wri']+dr*.05))@V(-.83,-.55,0))>.034);c[puck]=V(.65,.55,.05)
    ao=np.clip(.55+f(v+n*.05)/.05*.45,.35,1);c*=ao[:,None];si,sw=skin(v,J);print(K,len(v),len(t))
    out[K]=pack(v*Z,n,t,c=c,r=r,si=si,sw=sw)
    H=J['head']+V(0,.0,.0)
    def shell(p):
        e=ell(p,H+V(0,.035,.015),V(.133,.145,.165));ch=ell(p,H+V(0,-.055,-.06),V(.102,.088,.128));d=sm(e,ch,.04);d=np.maximum(d,-(p[...,1]-(H[1]-.128)));y=p[...,1]-H[1];zz=p[...,2]-H[2];
        a=np.maximum(np.abs(y-.022-.10*np.clip(zz+.1,-1,0)*0)-.047-.0*zz,zz+.035);d=np.maximum(d,-np.maximum(a,-d-.02)+0);vent=np.maximum(np.abs(y+.078)-.012,np.maximum(np.abs(p[...,0])-.04,zz));d=np.maximum(d,-np.maximum(vent,-d-.012));rg=.003*np.exp(-((np.abs(p[...,0])-.05)/.006)**2)*(y>.08);return d-rg
    v,n,t=mesh(shell,H-.21,H+.21,.007);c=np.tile(V(.80,.79,.75),(len(v),1));st=np.abs(v[:,0])<.034;c[st&(v[:,1]>H[1]+.075)]=V(.55,.04,.03);inn=shell(v+n*.03)<.02;c[(v[:,1]<H[1]-.105)]=V(.03,.03,.03);y=v[:,1]-H[1];sb=np.abs(y+.045-.25*np.clip(v[:,2]-H[2]+.05,0,1))<.012;c[sb&(v[:,2]>H[2]-.08)]=V(.55,.04,.03);c[(np.abs(y+.078)<.0125)&(np.abs(v[:,0])<.041)&(v[:,2]<H[2])]=V(.02,.02,.02);out['helmet_'+K]=pack(v*Z,n,t,c=c)
    vis=lambda p:np.maximum(ell(p,H+V(0,.03,.005),V(.1285,.14,.156)),np.maximum(np.abs(p[...,1]-H[1]-.022)-.06,p[...,2]-H[2]-.03));v,n,t=mesh(vis,H-.2,H+.2,.01);out['visor_'+K]=pack(v*Z,n,t)
    out['j_'+K]={k:[(a*Z).tolist() for a in b] for k,b in B.items()}
human(False,'hugo');human(True,'lena')
# ---------------- la queue de cheval ----------------
def hair():
    P=[V(0,0,0),V(0,-.03,.055),V(0,-.12,.088),V(0,-.22,.092),V(0,-.33,.080)];Rr=[.020,.034,.036,.029,.007]
    def f(p):
        d=np.full(p.shape[:-1],9.)
        for a,b,ra,rb in zip(P,P[1:],Rr,Rr[1:]):d=sm(d,cone(p*V(.82,1,1)+0,a,b,ra,rb),.02)
        an=np.arctan2(p[...,0],p[...,2]-.075);return d-.0035*np.sin(an*9+p[...,1]*22+2*n3(p*18))-.0025*n3(p*V(120,14,120))
    v,n,t=mesh(f,(-.08,-.37,-.04),(.08,.04,.15),.0062);an=np.arctan2(v[:,0],v[:,2]-.075);k=.75+.35*np.sin(an*17+v[:,1]*30+3*n3(v*25))+.25*n3(v*V(160,18,160));c=V(.115,.052,.022)*k[:,None];tie=(v[:,1]>-.030);c[tie]=V(.02,.02,.022);out['hair']=pack(v,n,t,c=c,r=np.full(len(v),.42));print('cheveux',len(t))
hair()
# ---------------- le mouton ----------------
def sheep(graze):
    hd=V(0,.42,-.78) if graze else V(0,1.02,-.66);nk=V(0,.80,-.42);M=lambda p:np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1)
    ax=(V(0,-.75,-.66) if graze else V(0,-.42,-.9));ax=ax/np.linalg.norm(ax)
    wool=lambda p:sm(ell(p,V(0,.72,0),V(.285,.33,.52)),cone(p,nk,hd-ax*.09,.20,.115),.09)-.022*n3(p*13)-.012*n3(p*29)
    def bare(p):
        q=M(p);d=cone(p,hd-ax*.07,hd+ax*.15,.088,.052);d=sm(d,ell(p,hd+ax*.15,V(.052,.045,.05)),.02);e=hd-ax*.06;d=sm(d,cone(q,e+V(.07,.015,.02),e+V(.17,-.02,.03),.028,.014),.01)
        for z in(-.30,.32):d=np.minimum(d,np.minimum(cone(q,V(.135,.55,z),V(.13,.30,z+.02),.075,.042),cone(q,V(.13,.30,z+.02),V(.13,.05,z),.040,.034)));d=np.minimum(d,ell(q,V(.13,.03,z-.01),V(.036,.04,.05)))
        return d
    f=lambda p:np.minimum(wool(p),bare(p));v,n,t=mesh(f,(-.36,-.02,-1.12),(.36,1.32,.62),.021);w=wool(v)<bare(v);c=np.where(w[:,None],V(.62,.57,.47)*(1+.22*n3(v*18))[:,None],V(.075,.06,.05));ao=np.clip(.45+f(v+n*.1)/.1*.55,.3,1);dirt=np.clip((.62-v[:,1])/.25,0,1)*w;c*=(ao*(1-.35*dirt))[:,None];print('mouton',len(v),len(t));out['sheep'+str(int(graze))]=pack(v,n,t,c=c,r=np.where(w,1,.04))
sheep(0);sheep(1)
# ---------------- les voitures ----------------
def poly(P,x,y):
    P=np.array(P,float);d=np.full(x.shape,1e9);s=np.ones(x.shape)
    for i in range(len(P)):
        a,b=P[i],P[i-1];e=b-a;wx,wy=x-a[0],y-a[1];t=np.clip((wx*e[0]+wy*e[1])/(e@e),0,1);d=np.minimum(d,(wx-e[0]*t)**2+(wy-e[1]*t)**2);c1=y>=a[1];c2=y<b[1];c3=e[0]*wy>e[1]*wx;s=np.where((c1&c2&c3)|(~c1&~c2&~c3),-s,s)
    return s*np.sqrt(d)
CAR={ # profil : z (avant negatif), y
 'hatch':dict(L=2.0,W=.87,wh=(-1.27,1.22),R=.315,belt=.93,tum=.30,prof=[(-1.98,.30),(-2.0,.55),(-1.93,.70),(-1.72,.80),(-1.05,.93),(-.36,1.40),(.05,1.475),(.75,1.45),(1.45,1.30),(1.80,.96),(1.93,.90),(1.97,.55),(1.93,.32),(1.5,.22),(-1.5,.20)],
  side=[(-.90,.95),(-.36,1.335),(.05,1.395),(.72,1.375),(1.30,1.26),(1.52,1.0),(1.2,.965)],pil=[.22,1.02],ws=(.945,1.40),rw=(1.0,1.33)),
 'van':dict(L=2.25,W=.95,wh=(-1.50,1.42),R=.335,belt=1.12,tum=.13,prof=[(-2.24,.32),(-2.26,.62),(-2.18,.86),(-2.02,.99),(-1.52,1.14),(-.92,1.80),(-.55,1.95),(.2,2.0),(1.9,1.98),(2.16,1.88),(2.23,1.1),(2.23,.42),(2.1,.30),(-1.9,.24)],
  side=[(-1.45,1.17),(-.90,1.74),(-.62,1.82),(-.02,1.82),(-.02,1.14)],pil=[.0],ws=(1.17,1.83),rw=(1.2,1.78))}
for nm,C in CAR.items():
    def body(p,g=0):
        z,y=p[...,2],p[...,1];d=poly(C['prof'],z,y);ax=np.abs(p[...,0]);up=np.clip(y-C['belt'],0,2);nose=np.clip((np.abs(z)-C['L']+.55)/.55,0,1);W=C['W']-C['tum']*up-.13*nose**2.2-.035*np.clip((.52-y)/.3,0,1)-.018*np.clip((y-.62)/.3,0,1);W=W+.012*np.exp(-((y-.70)/.03)**2);e=ax-W;r=.075;q=np.maximum(np.stack([d+r,e+r],-1),0);b=np.linalg.norm(q,axis=-1)+np.minimum(np.maximum(d,e)+r,0)-r
        for wz in C['wh']:
            w=np.hypot(z-wz,y-C['R']);b=sm(b,np.maximum(w-C['R']-.105,ax-C['W']-.018)+.0,.035);b=np.maximum(b,-np.maximum(w-C['R']-.045,.60-ax))
        return b
    def mir(p):q=np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1);z0=C['side'][0][0]+.18;return sm(ell(q,V(C['W']+.10,C['belt']+.10,z0),V(.105,.07,.05)),cone(q,V(C['W']-.06,C['belt']+.03,z0),V(C['W']+.06,C['belt']+.06,z0),.02,.018),.02)
    f=lambda p:np.minimum(body(p),mir(p));v,n,t=mesh(f,(-1.14,.12,-C['L']-.1),(1.14,2.08,C['L']+.1),.036)
    # atlas 1024 : cote en haut, avant et arriere en bas, dessus a droite
    S=1024;ZL=C['L']+.06;H=2.1;fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]);a=np.abs(fn);fy=fn[:,1]
    g=np.where((a[:,0]>=a[:,1]*.8)&(a[:,0]>=a[:,2]*.8),0,np.where((fn[:,2]<0),1,2));g=np.where((g!=0)&(a[:,1]>3.2*a[:,2]),3,g)
    key=t.ravel()*4+np.repeat(g,3);ku,inv=np.unique(key,return_inverse=True);P=v[ku//4];NN=n[ku//4];gg=ku%4;uv=np.zeros((len(P),2));
    sc=1024/(2*ZL);sy=512/H  # pixels par metre
    uv[gg==0]=np.c_[(P[:,2]+ZL)*sc,512-P[:,1]*sy][gg==0]
    uv[gg==1]=np.c_[(P[:,0]+1.05)/2.1*340,1024-P[:,1]*sy][gg==1];uv[gg==2]=np.c_[342+(P[:,0]+1.05)/2.1*340,1024-P[:,1]*sy][gg==2];uv[gg==3]=np.c_[684+(P[:,0]+1.05)/2.1*340,512+(P[:,2]+ZL)/(2*ZL)*512][gg==3]
    out[nm]=pack(P,NN,inv.reshape(-1,3),uv=uv/S);print(nm,len(t))
    # dessin : couleur (alpha = part de peinture), puis rugosite/metal
    K=2;im=np.full((S*K,S*K,3),1.);paint=np.ones((S*K,S*K));rg=np.full((S*K,S*K),.32)
    def fill(mask_pts,c,ro,pa=0,line=None):
        m=np.zeros((S*K,S*K),'u1');pts=(np.array(mask_pts)*K).round().astype(int)
        (cv2.fillPoly(m,[pts],255) if line is None else cv2.polylines(m,[pts],line[1],255,line[0],cv2.LINE_AA));mm=m/255.;im[:]=im*(1-mm[...,None])+np.array(c)*mm[...,None];paint[:]=paint*(1-mm)+pa*mm;rg[:]=rg*(1-mm)+ro*mm
    sd=lambda z,y:((z+ZL)*sc,512-y*sy);fr=lambda x,y,o=0:(o+(x+1.05)/2.1*340,1024-y*sy)
    GL=(.018,.022,.026);BK=(.03,.03,.03)
    fill([sd(-3,.0),sd(3,0),sd(3,.34),sd(-3,.34)],BK,.75)
    fill([sd(z,y) for z,y in C['side']],BK,.4);cz=np.mean([z for z,_ in C['side']]);cy=np.mean([y for _,y in C['side']]);fill([sd(cz+(z-cz)*.965,cy+(y-cy)*.90) for z,y in C['side']],GL,.05)
    for x in C['pil']:fill([sd(x-.045,C['belt']),sd(x+.045,C['belt']),sd(x+.035,1.37),sd(x-.035,1.37)],BK,.35) if nm=='hatch' else None
    D=[C['side'][0][0]+.12]+[x for x in C['pil']]
    for x in D:fill([sd(x-.10,C['belt']-.02),sd(x-.06,.75),sd(x-.02,.40)],BK,.6,0,(2*K,False))
    fill([sd(D[0]-.02,.40),sd(D[-1]-.02,.40)],BK,.6,0,(2*K,False))
    for x in D[1:]:fill([sd(x-.24,.82),sd(x-.09,.82),sd(x-.09,.795),sd(x-.24,.795)],(.10,.10,.10),.3)
    if nm=='van':fill([sd(.05,1.02),sd(2.1,1.02)],BK,.6,0,(2*K,False));fill([sd(1.0,1.92),sd(1.0,.42)],BK,.6,0,(2*K,False))
    fill([sd(-C['L']-.1,.67 if nm=='hatch' else .78),sd(-C['L']+.36,.74 if nm=='hatch' else .92),sd(-C['L']+.28,.62 if nm=='hatch' else .74),sd(-C['L']-.1,.57 if nm=='hatch' else .64)],(.34,.36,.38),.1)
    fill([sd(C['L']+.1,.93),sd(C['L']-.24,.92),sd(C['L']-.16,.72),sd(C['L']+.1,.70)],(.35,.012,.01),.15)
    B=C['belt'];w0,w1=C['ws'];Wt=C['W']-C['tum']*(w1-B)-.05;hl=(.70,.56) if nm=='hatch' else (.86,.68)
    fill([fr(-C['W']+.07,w0),fr(C['W']-.07,w0),fr(Wt,w1),fr(-Wt,w1)],BK,.4);fill([fr(-C['W']+.13,w0+.03),fr(C['W']-.13,w0+.03),fr(Wt-.05,w1-.03),fr(-Wt+.05,w1-.03)],GL,.05)
    fill([fr(-1.1,0),fr(1.1,0),fr(1.1,.34),fr(-1.1,.34)],BK,.75);fill([fr(-.52,hl[0]-.07),fr(.52,hl[0]-.07),fr(.46,hl[1]+.02),fr(-.46,hl[1]+.02)],BK,.45);fill([fr(-.6,.46),fr(.6,.46),fr(.52,.33),fr(-.52,.33)],BK,.6)
    for s_ in(-1,1):fill([fr(s_*.98,hl[0]),fr(s_*.56,hl[0]-.05),fr(s_*.60,hl[1]),fr(s_*.98,hl[1]+.01)],(.34,.36,.38),.1);fill([fr(s_*(.77+.05*np.cos(q)),(hl[0]+hl[1])/2+.05*np.sin(q)) for q in np.linspace(0,6.28,20)],(1,1,1),.05)
    fill([fr(-.26,.52),fr(.26,.52),fr(.26,.415),fr(-.26,.415)],(.82,.82,.78),.5)
    o=342;w0,w1=C['rw'];fill([fr(-C['W']+.16,w0,o),fr(C['W']-.16,w0,o),fr(Wt,w1,o),fr(-Wt,w1,o)],BK,.4);fill([fr(-C['W']+.2,w0+.03,o),fr(C['W']-.2,w0+.03,o),fr(Wt-.05,w1-.03,o),fr(-Wt+.05,w1-.03,o)],GL,.05)
    fill([fr(-1.1,0,o),fr(1.1,0,o),fr(1.1,.36,o),fr(-1.1,.36,o)],BK,.75);fill([fr(-.26,.80,o),fr(.26,.80,o),fr(.26,.69,o),fr(-.26,.69,o)],(.82,.82,.78),.5);fill([fr(-.66,.62,o),fr(.66,.62,o)],BK,.6,0,(2*K,False))
    if nm=='van':fill([fr(0,.4,o),fr(0,1.9,o)],BK,.6,0,(2*K,False))
    for s_ in(-1,1):fill([fr(s_*1.0,.93 if nm=='hatch' else 1.15,o),fr(s_*.62,.90 if nm=='hatch' else 1.12,o),fr(s_*.64,.72,o),fr(s_*1.0,.70,o)],(.42,.012,.01),.15)
    tp=lambda x,z:(684+(x+1.05)/2.1*340,512+(z+ZL)/(2*ZL)*512);zb=C['side'][0][0];zt=C['side'][2][0]-(.32 if nm=='hatch' else .25);fill([tp(-.72,zb-.1),tp(.72,zb-.1),tp(.6,zt),tp(-.6,zt)],GL,.05)
    if nm=='hatch':fill([tp(-.58,1.42),tp(.58,1.42),tp(.62,1.80),tp(-.62,1.80)],GL,.05)
    q=lambda a:cv2.resize(a.astype('f4'),(S,S),interpolation=cv2.INTER_AREA);rgb=q(im);cv2.imwrite(O+f'c_{nm}.png',(np.dstack([np.sqrt(np.clip(rgb[...,::-1],0,1))])*255).astype('u1'));cv2.imwrite(O+f'c_{nm}_m.png',(np.dstack([np.zeros((S,S)),q(rg),q(paint)])*255).astype('u1'))
def wheel():
    def tire(p):
        r=np.hypot(p[...,1],p[...,2]);d=np.stack([np.abs(p[...,0])-.075,np.abs(r-.27)-.03],-1);return np.linalg.norm(np.maximum(d,0),axis=-1)+np.minimum(d.max(-1),0)-.022
    def rim(p):
        r=np.hypot(p[...,1],p[...,2]);an=np.arctan2(p[...,1],p[...,2]);sp=np.abs(((an/(2*np.pi)*5)%1)-.5)*2*np.pi/5*r;x=p[...,0];spoke=np.maximum(np.maximum(sp-.034-.02*(r<.09),np.abs(x-.045+.10*r)-.016),r-.232);ring=np.maximum(np.abs(r-.232)-.013,np.abs(x)-.082);hub=np.maximum(r-.05,np.abs(x-.045)-.022);disc=np.maximum(r-.155,np.abs(x+.02)-.008);return np.minimum.reduce([spoke,ring,hub,disc])
    f=lambda p:np.minimum(tire(p),rim(p));v,n,t=mesh(f,(-.12,-.34,-.34),(.12,.34,.34),.018);k=tire(v)<rim(v);c=np.where(k[:,None],V(.022,.022,.023),V(.46,.47,.49));c[(v[:,0]<.0)&~k]*=.3;out['wheel']=pack(v,n,t,c=c,r=np.where(k,.9,.28));print('roue',len(t))
wheel()
# ---------------- la planche ----------------
def board():
    def deck(p):
        x,y,z=p[...,0],p[...,1],p[...,2];az=np.abs(z);w=.125-.028*np.exp(-((az-.30)/.05)**2)-.012*np.clip((az-.40)/.12,0,1)**2;con=.10*x**2/.125*4+.006*np.clip((az-.36)/.12,0,1);d=np.stack([np.sqrt((np.maximum(az-.36,0)/.13)**2+(x/w)**2)-1,np.zeros_like(x)],-1)[...,0]*.1;pl=np.maximum(d,np.abs(y-.118-con)-.0075);return pl
    def met(p):
        q=np.stack([np.abs(p[...,0]),p[...,1],np.abs(p[...,2])],-1);z0=.325;d=cone(q,V(0,.052,z0),V(.105,.052,z0),.0085,.0075);d=sm(d,cone(q,V(0,.052,z0),V(.055,.055,z0),.016,.011),.01);d=sm(d,cone(q,V(0,.055,z0),V(0,.098,z0-.02),.02,.026),.012);return np.minimum(d,rbox(q,V(0,.105,z0),(.028,.006,.045),.003))
    def wh(p):
        q=np.stack([np.abs(p[...,0]),p[...,1],np.abs(p[...,2])],-1);r=np.hypot(q[...,1]-.0385,q[...,2]-.325);d=np.stack([np.abs(q[...,0]-.105)-.018,r-.0305],-1);d=np.linalg.norm(np.maximum(d,0),axis=-1)+np.minimum(d.max(-1),0)-.0075;return np.maximum(d,-np.maximum(r-.011,.118-q[...,0]))
    f=lambda p:np.minimum.reduce([deck(p),met(p),wh(p)]);v,n,t=mesh(f,(-.145,-.005,-.51),(.145,.16,.51),.0062);k=np.argmin(np.stack([deck(v),met(v),wh(v)],1),1);c=np.zeros((len(v),3));r=np.full(len(v),.95);c[k==0]=np.where((n[:,1]>.5)[:,None],V(.022,.022,.024),V(.42,.25,.12)*(1+.2*n3(v*V(90,20,4)))[:,None])[k==0];r[(k==0)&(n[:,1]<=.5)]=.35;c[k==1]=V(.40,.41,.42);r[k==1]=.3;c[k==2]=V(1,1,1);r[k==2]=.5;out['board']=pack(v,n,t,c=c,r=r);print('planche',len(t))
board()
# ---------------- les arbres ----------------
T=json.load(open('trees_raw.json'))
for k,o in T.items():
    b,l=[{q:np.array(a[q]) for q in a} for a in(o['b'],o['l'])];vb=b['p'].reshape(-1,3);vl=l['p'].reshape(-1,3);h=vl[:,1].max();vb=vb/h;vl=vl/h
    if k=='cypress0':
        for q in(vb,vl):q[:,[0,2]]*=.62
    rad=np.hypot(vl[:,0],vl[:,2]);ys=np.linspace(0,1,17);env=np.array([np.percentile(rad[np.abs(vl[:,1]-y)<.07],92) if (np.abs(vl[:,1]-y)<.07).sum()>5 else .02 for y in ys]);e=np.interp(vl[:,1],ys,env)+.01
    con=k[:3] in('fir','lar','cyp');cen=np.c_[np.zeros(len(vl)),(vl[:,1]-(.12 if con else 0)) if con else np.full(len(vl),np.median(vl[:,1])),np.zeros(len(vl))]
    n_=(vl-cen);n_=n_*[1,.6 if con else 1,1]+[0,.10,0];n_/=np.linalg.norm(n_,axis=1,keepdims=True);ao=np.clip(.22+.78*(rad/e)**1.4,.2,1)*np.interp(vl[:,1],[0,.35,1],[.62,.85,1])
    if not con:rr=np.linalg.norm((vl-cen)/np.array([e.max(),.5*(vl[:,1].max()-vl[:,1].min()),e.max()]),axis=1);ao=np.clip(.25+.75*rr**1.5,.25,1)*np.interp(vl[:,1],[vl[:,1].min(),1],[.6,1])
    q_=np.random.default_rng(1).normal(size=len(vl)//4+1);ti=1+.10*np.repeat(q_,4)[:len(vl)]
    out['t_'+k+'_b']=pack(vb,b['n'].reshape(-1,3),b['i'].reshape(-1,3),uv=b['u'].reshape(-1,2)*[2,6],c=np.repeat(np.clip(.45+.9*np.hypot(vb[:,0],vb[:,2])/.2,.4,.9)[:,None],3,1));out['t_'+k+'_l']=pack(vl,n_,l['i'].reshape(-1,3),uv=l['u'].reshape(-1,2),c=np.clip(ao*ti,0,1)[:,None].repeat(3,1));out['t_'+k+'_w']=float(np.percentile(rad,99))
    print(k,'larg',round(out['t_'+k+'_w'],2))
# rochers
for j in range(3):
    s=np.array([[1,.7,.85],[.8,.9,1],[1.1,.55,.8]][j]);r_=np.random.default_rng(j+3);pl=[(a/np.linalg.norm(a),r_.uniform(.55,.8)) for a in r_.normal(size=(13,3))];f=lambda p:np.maximum.reduce([np.linalg.norm(p/s,axis=-1)*.8-.72]+[(p/s)@a-d for a,d in pl])-.05*n3(p*4+j*9)-.02*n3(p*11);v,n,t=mesh(f,(-1.2,-1,-1.2),(1.2,1.1,1.2),.10);a=np.abs(n);out[f'rock{j}']=pack(v,n,t);print('roc',len(t))
json.dump(out,open(O+'models.json','w'));import os;print(os.path.getsize(O+'models.json')/1e6,'Mo')
