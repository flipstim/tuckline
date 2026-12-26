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
import fast_simplification as FS
def deci(f,v,t,n):
    v2,t2=FS.simplify(v.astype('f4'),t.astype('i4'),target_count=n,agg=4);v2=v2.astype(float);e=.006;g=lambda p:np.concatenate([f(p[a:a+60000]) for a in range(0,len(p),60000)])
    for _ in range(2):  # on recolle les sommets sur la surface
        nr=np.stack([g(v2+e*np.eye(3)[i])-g(v2-e*np.eye(3)[i]) for i in range(3)],-1)/(2*e);nr/=np.maximum(np.linalg.norm(nr,axis=1,keepdims=True),1e-6);v2=v2-nr*np.clip(g(v2),-.02,.02)[:,None]
    e=.012;nr=np.stack([g(v2+e*np.eye(3)[i])-g(v2-e*np.eye(3)[i]) for i in range(3)],-1);nr/=np.maximum(np.linalg.norm(nr,axis=1,keepdims=True),1e-6)
    fn=np.cross(v2[t2[:,1]]-v2[t2[:,0]],v2[t2[:,2]]-v2[t2[:,0]]);bad=(fn*nr[t2[:,0]]).sum(1)<0;t2=t2.copy();t2[bad]=t2[bad][:,::-1];return v2,nr,t2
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
    smx=lambda a,b,k:-sm(-a,-b,k)
    HEM=.935 if F else .885;SL=.175 if F else .215
    def fold(p,sx,sy,o):return 1-1.9*np.abs(n3(p*V(sx,sy,sx)+o+n3(p*7+o)[...,None]*1.3))
    def tube(p,ys,hx,hz):  # section elliptique qui varie avec la hauteur
        y=p[...,1];X=np.interp(y,ys,hx);Z_=np.interp(y,ys,hz);k0=np.sqrt((p[...,0]/X)**2+(p[...,2]/Z_)**2);k1=np.sqrt((p[...,0]/X**2)**2+(p[...,2]/Z_**2)**2);return k0*(k0-1)/np.maximum(k1,1e-5)
    ys_=np.linspace(0,1.6,65);cub=lambda a,b:__import__('scipy.interpolate',fromlist=['x']).PchipInterpolator(a,b)(np.clip(ys_,a[0],a[-1]))
    LX=cub([.03,.12,.30,.50,.70,.86],[.086,.082,.077,.079,.089,.100]) if F else cub([.03,.12,.30,.50,.70,.86],[.090,.086,.081,.083,.094,.105])
    LZ=LX*1.10
    def legs(p):
        q=M(p);y=q[...,1];l=q-np.stack([np.interp(y,[.05,.5,.93],[.124,.131,.100]),0*y,np.interp(y,[.05,.30,.5,.93],[.004,.014,-.010,.004])],-1);d=tube(l,ys_,LX,LZ);d=smx(d,y-.90,.05)
        d=sm(d,ell(p,V(0,.965,.012),V(.166 if F else .160,.125,.125 if F else .118)),.045);d=sm(d,ell(q,V(.07,.90,.055),V(.088,.10,.080)),.04)
        if F:  # poches cargo
            po=np.maximum(np.maximum(np.abs(y-.665)-.080,np.abs(q[...,2]-.004)-.066),.13-q[...,0]);d=sm(d,smx(d-.011,po,.008),.004);fl=np.maximum(np.maximum(np.abs(y-.732)-.019,np.abs(q[...,2]-.004)-.069),.13-q[...,0]);d=sm(d,smx(d-.0065,fl,.005),.003)
        kn=np.exp(-((y-.49)/.09)**2);bas=np.exp(-((y-.10)/.10)**2);ha=np.exp(-((y-.86)/.07)**2)
        d=d-(.0085*bas+.0050*kn+.003)*fold(p,8,27,0)-(.0060*kn+.0045*ha+.002)*fold(p,17,24,5)-.0045*(1-bas*.6)*fold(p,17,4,11)-.0014*fold(p,38,46,3)
        d=smx(d+.045*np.clip((y-HEM-.015)/.05,0,1),y-(HEM+.09),.02);he=.040+.006*np.sin(q[...,0]*30);return smx(smx(d,he-y,.009),-smx(d+.0155,y-.085,.01),.005)
    def shoe(p):
        q=M(p)-J['ank'];d=cone(q,V(0,-.045,.05),V(.004,-.055,-.12),.043,.040);d=sm(d,ell(q,V(0,-.005,.03),V(.045,.055,.055)),.025);d=np.maximum(d,-(q[...,1]+.085));s=np.abs(q[...,1]+.083)-.013;pl=np.sqrt(np.square(q[...,0]/.05)+np.square((q[...,2]+.035)/.152))-1;sole=np.maximum(s,pl*.05);return np.minimum(d,sole)
    SY=[.80,.90,1.02,1.15,1.28,1.38,1.46]
    SX=cub(SY,[.176,.172,.160,.156,.164,.158,.13] if F else [.200,.197,.192,.192,.199,.192,.15]);SZ=cub(SY,[.142,.138,.122,.120,.132,.118,.09] if F else [.146,.143,.136,.138,.146,.128,.095])
    def raw(p):
        q=M(p);y=p[...,1];d=smx(tube(p,ys_,SX,SZ),y-1.405,.06)
        if F:d=sm(d,ell(q,V(.066,1.305,-.066),V(.074,.074,.062)),.05)
        d=sm(d,cone(q,V(.050,1.455,.010),J['sh']+V(-.015,.004,.004),.052*A,.066*A),.045)
        s=(q-J['sh'])@dr;a=cone(q,J['sh'],J['sh']+dr*.24,.073*A,.092*A);d=sm(d,smx(a,s-SL-.03,.01),.035)
        arm=np.clip((np.abs(q[...,0])-J['sh'][0]+.01)/.04,0,1);lo=np.clip((1.30-y)/.35,0,1)*(1-arm)
        d=d-.0125*lo*fold(p,11,2.6,2)-(.0055*np.exp(-((y-1.03)/.10)**2)*(1-arm)+.0022)*fold(p,12,21,8)-.0075*np.exp(-((q[...,0]-.155)/.06)**2-((y-1.29)/.09)**2)*fold(p*1.+q[...,:1]*V(0,1,0),24,24,4)-.0065*arm*fold(p,17,17,6)-.0012*fold(p,36,42,1)
        return d,s,y
    def jacket(p):
        d,s,y=raw(p);q=M(p);ar=(np.abs(p[...,0])>J['sh'][0]-.02)&(np.abs((q-J['sh'])[...,:2]@np.array([-dr[1],dr[0]]))<.122)&(s>.03);w=.007*np.sin(p[...,0]*17)+.006*np.cos(p[...,2]*21)
        o=smx(d,np.where(ar,-1.,HEM+w-y),.009);cut=np.where(ar,s-SL,-1.);o=smx(o,cut,.009)
        c1=smx(d+.0155,y-(HEM+.045),.01);c2=np.where(ar,smx(d+.0155,SL-.040-s,.01),1.);o=smx(o,-np.minimum(c1,c2),.005)
        nk=np.linalg.norm((p-V(0,1.50,.004))*V(1,.80,1),axis=-1)-.066;o=smx(o,-nk,.006)  # encolure
        return o
    def flesh(p):
        q=M(p);a=cone(q,J['sh']+dr*.05,J['elb'],.052*A,.041*A);t=(q-J['sh'])@dr;a=sm(a,ell(q,J['sh']+dr*.15+V(.006,.004,-.012),V(.046,.062,.047)*A),.03)
        e=J['elb'];w=J['wri'];a=sm(a,cone(q,e,e+dr*.085,.041*A,.0455*A),.02);a=sm(a,cone(q,e+dr*.085,w,.0445*A,.0285*A),.025);a=sm(a,ell(q,e+dr*.06+V(.008,.006,-.012),V(.036,.062,.036)*A),.02);a=sm(a,ell(q,e+V(.012,.010,.024)*.8,V(.022,.024,.022)),.018)
        nn=cone(p,V(0,1.40,.012),V(0,1.56,-.006),.058*(.86 if F else 1),.055*(.86 if F else 1));nn=sm(nn,cone(q,V(.012,1.432,-.050),V(.044,1.55,-.006),.010,.012),.022);return np.minimum(a,nn)
    def glove(p):
        q=M(p);h=J['wri']+dr*.05;sd=V(0,0,1);d=ell(q,h,V(.043,.05,.046));d=sm(d,cone(q,J['wri']-dr*.035,J['wri']+dr*.02,.043,.036),.012)
        for i in range(4):
            a=h+dr*.03+sd*(i-1.5)*.021;b=a+dr*(.045-.006*abs(i-1.2));c=b+V(-.030,-.018,0);d=sm(d,np.minimum(cone(q,a,b,.0125,.0115),cone(q,b,c,.0115,.010)),.006)
        t=h+sd*-.036+dr*-.005;d=sm(d,cone(q,t,t+dr*.05+sd*-.018+V(-.012,0,0),.0135,.0115),.008);puck=np.maximum(np.linalg.norm((q-(h+V(-.034,-.026,0)))-(((q-(h+V(-.034,-.026,0)))@V(-.83,-.55,0))[...,None])*V(-.83,-.55,0),axis=-1)-.032,np.abs((q-(h+V(-.034,-.026,0)))@V(-.83,-.55,0))-.009);return np.minimum(d,puck)
    parts=[legs,shoe,jacket,glove,flesh]
    f=lambda p:np.minimum.reduce([g(p) for g in parts]);v,n,t=mesh(f,(-.64,0,-.24),(.64,1.62,.2),.0066);v,n,t=deci(f,v,t,96000)
    k=np.argmin(np.stack([g(v) for g in parts],1),1);q=M(v);c=np.zeros((len(v),3));r=np.full(len(v),.85)
    nz=n3(v*55)*.5+n3(v*20)*.5
    c[k==0]=V(.035,.036,.042) if F else V(.085,.115,.165);fade=np.exp(-((v[:,1]-.6)/.16)**2)*np.clip(-n[:,2],0,1);c[k==0]+=(fade[:,None]*V(.10,.115,.13)*(.15 if F else 1)+nz[:,None]*.022)[k==0]
    c[k==1]=V(.055,.055,.06);sole=(k==1)&(v[:,1]<.034);c[sole]=V(.72,.70,.64);r[k==1]=.6
    red=V(.50,.045,.03);dark=V(.045,.05,.06);yoke=(v[:,1]>1.335+.12*np.abs(v[:,0]));side=(q[:,0]>(.105 if F else .135))&(q[:,0]<(.17 if F else .2))&(v[:,1]<1.33);cj=np.where((yoke|side)[:,None],dark,red);band=np.abs(v[:,1]-(1.325+.12*np.abs(v[:,0])))<.011;cj[band]=V(.78,.77,.72);zip_=(np.abs(v[:,0])<.007)&(v[:,2]<0);cj[zip_]=V(.05,.05,.05);cj+=nz[:,None]*.012;c[k==2]=cj[k==2];r[k==2]=.62
    c[k==3]=V(.03,.03,.034);r[k==3]=.7;puck=(k==3)&(np.abs(((q-(J['wri']+dr*.05+V(-.034,-.026,0)))@V(-.83,-.55,0)))<.0105)&(((q-(J['wri']+dr*.05))@V(-.83,-.55,0))>.034);c[puck]=V(.65,.55,.05)
    ao=np.clip(.30+.40*f(v+n*.05)/.05+.30*f(v+n*.13)/.13,.18,1);pk=puck.astype(float);c=np.c_[ao,k/4.,pk];si,sw=skin(v,J,.036)
    y=v[:,1];sa=(q-J['sh'])@dr;ar=np.clip((q[:,0]-J['sh'][0])/.04,0,1)*(np.abs((q-J['sh'])[:,:2]@np.array([-dr[1],dr[0]]))<.122);r=np.where(k==2,np.maximum(np.clip((1.32-y)/.36,0,1)**1.3*(1-ar),ar*np.clip(sa/.2,0,1)*.75),np.where(k==0,np.clip((.80-y)/.62,0,1)*.55,0));print(K,len(v),len(t))
    out[K]=pack(v*Z,n,t,c=c,r=r,si=si,sw=sw)
    H=J['head']+V(0,.0,.0)
    def shell(p):
        e=ell(p,H+V(0,.035,.015),V(.133,.145,.165));ch=ell(p,H+V(0,-.055,-.06),V(.102,.088,.128));d=sm(e,ch,.04);d=np.maximum(d,-(p[...,1]-(H[1]-.128)));y=p[...,1]-H[1];zz=p[...,2]-H[2];
        a=np.maximum(np.abs(y-.022-.10*np.clip(zz+.1,-1,0)*0)-.047-.0*zz,zz+.035);d=np.maximum(d,-np.maximum(a,-d-.02)+0);vent=np.maximum(np.abs(y+.078)-.012,np.maximum(np.abs(p[...,0])-.04,zz));d=np.maximum(d,-np.maximum(vent,-d-.012));rg=.003*np.exp(-((np.abs(p[...,0])-.05)/.006)**2)*(y>.08);return d-rg
    v,n,t=mesh(shell,H-.21,H+.21,.0052);v,n,t=deci(shell,v,t,20000);c=np.tile(V(.80,.79,.75),(len(v),1));st=np.abs(v[:,0])<.034;c[st&(v[:,1]>H[1]+.075)]=V(.55,.04,.03);inn=shell(v+n*.03)<.02;c[(v[:,1]<H[1]-.105)]=V(.03,.03,.03);y=v[:,1]-H[1];sb=np.abs(y+.045-.25*np.clip(v[:,2]-H[2]+.05,0,1))<.012;c[sb&(v[:,2]>H[2]-.08)]=V(.55,.04,.03);c[(np.abs(y+.078)<.0125)&(np.abs(v[:,0])<.041)&(v[:,2]<H[2])]=V(.02,.02,.02);out['helmet_'+K]=pack(v*Z,n,t,c=c)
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
import fast_simplification as FS
def poly(P,x,y):
    P=np.array(P,float);d=np.full(x.shape,1e9);s=np.ones(x.shape)
    for i in range(len(P)):
        a,b=P[i],P[i-1];e=b-a;wx,wy=x-a[0],y-a[1];t=np.clip((wx*e[0]+wy*e[1])/(e@e),0,1);d=np.minimum(d,(wx-e[0]*t)**2+(wy-e[1]*t)**2);c1=y>=a[1];c2=y<b[1];c3=e[0]*wy>e[1]*wx;s=np.where((c1&c2&c3)|(~c1&~c2&~c3),-s,s)
    return s*np.sqrt(d)
def spline(P,k=5):  # courbe lisse passant par les points
    P=np.array(P,float);n=len(P);o=[]
    for i in range(n):
        a,b,c,d=P[i-1],P[i],P[(i+1)%n],P[(i+2)%n];l=max(np.linalg.norm(c-b),1e-6);m1=(c-a)*l/(np.linalg.norm(b-a)+l);m2=(d-b)*l/(np.linalg.norm(d-c)+l)
        for q in range(k):t=q/k;o.append((2*t**3-3*t*t+1)*b+(t**3-2*t*t+t)*m1+(-2*t**3+3*t*t)*c+(t**3-t*t)*m2)
    return np.array(o)
CAR={'hatch':dict(L=2.04,W=.885,R=.325,wh=(-1.28,1.25),belt=.955,tum=.40,pil=[.26,1.10],hl=(.75,.60),
  low=[(-1.94,.27),(-2.02,.42),(-2.01,.60),(-1.93,.725),(-1.62,.84),(-1.05,.945),(.0,.97),(1.45,.985),(1.86,.955),(1.99,.80),(2.03,.55),(1.98,.34),(1.70,.225),(.0,.20),(-1.70,.21)],
  cab=[(-1.16,.90),(-.78,1.16),(-.40,1.375),(.02,1.465),(.62,1.485),(1.25,1.42),(1.62,1.27),(1.90,.97),(1.5,.80),(-.8,.80)]),
 'suv':dict(L=2.22,W=.93,R=.372,wh=(-1.40,1.36),belt=1.10,tum=.33,pil=[.24,1.14],hl=(.92,.76),
  low=[(-2.12,.40),(-2.20,.56),(-2.19,.80),(-2.10,.945),(-1.72,1.04),(-1.10,1.10),(.0,1.115),(1.75,1.13),(2.08,1.08),(2.18,.86),(2.21,.60),(2.12,.42),(1.80,.33),(.0,.30),(-1.80,.33)],
  cab=[(-1.22,1.04),(-.86,1.30),(-.48,1.52),(-.02,1.645),(.70,1.68),(1.50,1.64),(1.93,1.50),(2.13,1.12),(1.7,.95),(-.9,.95)]),
 'van':dict(L=2.48,W=.97,R=.350,wh=(-1.62,1.55),belt=1.235,tum=.115,pil=[],hl=(1.00,.76),
  low=[(-2.40,.36),(-2.47,.55),(-2.46,.86),(-2.36,1.03),(-2.02,1.14),(-1.55,1.21),(.0,1.25),(2.2,1.26),(2.42,1.18),(2.46,.80),(2.45,.42),(2.2,.31),(.0,.28),(-2.1,.31)],
  cab=[(-1.98,1.12),(-1.62,1.46),(-1.22,1.83),(-.78,2.02),(.1,2.09),(1.6,2.08),(2.22,2.03),(2.41,1.82),(2.45,1.2),(1.8,1.05),(-1.5,1.05)])}
ZLS={}
for nm,C in CAR.items():
    low,cab=spline(C['low']),spline(C['cab'],6);van=nm=='van';Lc=C['L']
    def body(p):
        z,y=p[...,2],p[...,1];ax=np.abs(p[...,0]);w=ax/C['W']
        nose=np.clip((-z-Lc+.62)/.62,0,1);tail=np.clip((z-Lc+.42)/.42,0,1)
        # caisse : capot bombé, face avant cintrée, flancs creusés sous une nervure
        dl=poly(low,z-(.13*w**2.6)*np.sign(z)*-1*(np.abs(z)>1.2),y+.045*w**2.4*(y>.5));W=C['W']-.15*nose**2.1-.09*tail**2-.05*np.clip((.50-y)/.3,0,1)**1.5-.030*np.exp(-((y-(C['belt']-.27))/.11)**2)-.045*np.clip((y-C['belt']+.10)/.14,0,1)**2+.012*np.exp(-((y-(C['belt']-.13))/.028)**2)
        e=ax-W;r=.085;q=np.maximum(np.stack([dl+r,e+r],-1),0);b=np.linalg.norm(q,axis=-1)+np.minimum(np.maximum(dl,e)+r,0)-r
        # cabine : posee en retrait, pare-brise cintre
        dc=poly(cab,z-(.16*w**2.4)*np.clip((.2-z),0,1)+(.08*w**2.4)*np.clip(z-.9,0,1),y+.055*w**2.6);Wc=C['W']-(.03 if van else .075)-C['tum']*np.clip(y-C['belt'],-.1,2)**1.0-.05*np.clip((z-1.2)/.9,0,1)**2*(not van)-.10*np.clip((-z-.55)/1.0,0,1)**2;e=ax-Wc;r=.07;q=np.maximum(np.stack([dc+r,e+r],-1),0);c=np.linalg.norm(q,axis=-1)+np.minimum(np.maximum(dc,e)+r,0)-r
        b=sm(b,c,.022)
        for wz in C['wh']:
            wr=np.hypot(z-wz,y-C['R']);b=sm(b,np.maximum(np.maximum(wr-C['R']-.105,ax-C['W']-.010),C['R']*.86-y),.03);b=np.maximum(b,-np.maximum(wr-C['R']-.042,.58-ax))
        # prises d'air du bouclier, logement de plaque
        b=np.maximum(b,-(rbox(p,V(0,(.40 if nm=='hatch' else .50),-Lc),(.50,.060,.075),.03)));b=np.maximum(b,-(rbox(p,V(0,.80 if nm=='hatch' else .93,Lc+.02),(.29,.075,.05),.02)))
        return b
    def mir(p):q=np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1);z0=C['cab'][0][0]+(.46 if not van else .62);h=.23 if van else .10;return sm(ell(q,V(C['W']+.095,C['belt']+h,z0),V(.10,.075 if not van else .15,.055)),cone(q,V(C['W']-.07,C['belt']+.03,z0),V(C['W']+.05,C['belt']+h-.03,z0),.024,.02),.03)
    def ext(p):  # barres de toit, poignees, antenne
        q=np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1);d=np.full(p.shape[:-1],9.)
        for x in [C['cab'][0][0]+.46]+C['pil']:d=np.minimum(d,rbox(q,V(C['W']-.012,C['belt']-.135,x+(.62 if not van else .75)),(.022,.014,.085),.011))
        if nm=='suv':y=1.70;d=np.minimum(d,np.minimum(cone(q,V(.60,y,-.25),V(.60,y+.005,1.55),.017,.017),np.minimum(cone(q,V(.60,1.60,-.25),V(.60,y,-.25),.02,.016),cone(q,V(.60,1.58,1.55),V(.60,y,1.55),.02,.016))))
        return d
    f=lambda p:np.minimum(np.minimum(body(p),mir(p)),ext(p));v,n,t=mesh(f,(-1.14,.14,-Lc-.12),(1.14,2.2,Lc+.12),.020);v,n,t=deci(f,v,t,24000)
    S=2048;ZL=Lc+.06;H=2.15;fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]);a=np.abs(fn);cz=v[t].mean(1)
    g=np.where((a[:,0]>=a[:,1]*.85)&(a[:,0]>=a[:,2]*.75),0,np.where(fn[:,2]<0,1,2));g=np.where((g!=0)&(a[:,1]>2.6*a[:,2])&(cz[:,1]>.5),3,g)
    key=t.ravel()*4+np.repeat(g,3);ku,inv=np.unique(key,return_inverse=True);P=v[ku//4];NN=n[ku//4];gg=ku%4;uv=np.zeros((len(P),2));sc=S/(2*ZL);sy=1024/H;kx=680/2.1;kz=1024/(2*ZL)
    uv[gg==0]=np.c_[(P[:,2]+ZL)*sc,1024-P[:,1]*sy][gg==0]
    for q_,o in((1,0),(2,684)):uv[gg==q_]=np.c_[o+(P[:,0]*(-1 if q_==1 else 1)+1.05)*kx,2048-P[:,1]*sy][gg==q_]
    uv[gg==3]=np.c_[1368+(P[:,0]+1.05)*kx,1024+(P[:,2]+ZL)*kz][gg==3]
    out[nm]=pack(P,NN,inv.reshape(-1,3),uv=uv/S);print(nm,len(t))
    # ---- dessin de l'habillage : couleur, rugosite, part de peinture, lampes, relief
    im=np.ones((S,S,3),'f4');paint=np.ones((S,S),'f4');rg=np.full((S,S),.30,'f4');lum_=np.zeros((S,S),'f4');bp=np.full((S,S),.5,'f4')
    pz=np.arange(S)/sc-ZL;py=(1024-np.arange(1024))/sy;Zs,Ys=np.meshgrid(pz,py);px=np.arange(680)/kx-1.05;Xf,Yf=np.meshgrid(px,(2048-np.arange(1024,2048))/sy);pt=(np.arange(1024))/kz-ZL;Xt,Zt=np.meshgrid(px,pt)
    side=(slice(0,1024),slice(0,S));fro=(slice(1024,2048),slice(0,680));bac=(slice(1024,2048),slice(684,1364));top=(slice(1024,2048),slice(1368,2048))
    def put(reg,d,c=None,ro=None,pa=0,h=None,l=None,w=.004,al=1):
        m=np.clip(.5-d/w,0,1).astype('f4')*al
        if c is not None:im[reg]=im[reg]*(1-m[...,None])+np.array(c,'f4')*m[...,None];paint[reg]=paint[reg]*(1-m)+pa*m
        if ro is not None:rg[reg]=rg[reg]*(1-m)+ro*m
        if h is not None:bp[reg]=bp[reg]*(1-m)+h*m
        if l is not None:lum_[reg]=lum_[reg]*(1-m)+l*m
    bx=lambda X,Y,cx,cy,hx,hy,r=.01:(lambda a,b:np.hypot(np.maximum(a,0),np.maximum(b,0))+np.minimum(np.maximum(a,b),0)-r)(np.abs(X-cx)-hx+r,np.abs(Y-cy)-hy+r)
    sgm=lambda X,Y,a,b:(lambda ab,t:np.hypot(X-a[0]-t*ab[0],Y-a[1]-t*ab[1]))(np.subtract(b,a),np.clip(((X-a[0])*(b[0]-a[0])+(Y-a[1])*(b[1]-a[1]))/np.dot(np.subtract(b,a),np.subtract(b,a)),0,1))
    pline=lambda X,Y,P:np.minimum.reduce([sgm(X,Y,a,b) for a,b in zip(P,P[1:])])
    GL=(.012,.016,.019);BK=(.022,.022,.024);CH=(.52,.53,.55);B=C['belt']
    # bas de caisse et passages de roues
    put(side,Ys-(.34 if nm!='suv' else .47),BK,.7)
    for wz in C['wh']:put(side,np.hypot(Zs-wz,Ys-C['R'])-C['R']-(.062 if nm!='suv' else .105),BK,.7)
    # vitres laterales : la cabine, retrecie
    dc=poly(cab,Zs,Ys);gl=np.maximum(dc+(.070 if not van else .115),B+.045-Ys)
    if van:gl=np.maximum(gl,Zs+.10)
    put(side,gl-.022,BK,.35,h=.42);put(side,gl,GL,.04)
    put(side,np.maximum(np.maximum(dc+.05,np.abs(Ys-B-.028)-.010),(Zs+.10) if van else -9),CH,.2)
    for x in C['pil']:put(side,np.maximum(np.abs(Zs-x-.10*(Ys-B))-.036,np.maximum(gl-.02,-9)),BK,.3)
    if not van:  # habitacle devine derriere les vitres
        for x in(-.02,.92):put(side,np.maximum(np.minimum(bx(Zs,Ys,x,B+.13,.10,.17,.05),bx(Zs,Ys,x+.02,B+.33,.06,.055,.03)),gl+.02),(.05,.052,.056),.10,al=.75)
    z0=C['cab'][0][0]+.40 if not van else C['cab'][0][0]+.62;ydn=.42 if nm=='hatch' else .54 if nm=='suv' else .44;D=[z0]+C['pil'] if not van else [z0,-.05]
    seam=lambda P,w=.0035:(put(side,pline(Zs,Ys,P)-w,(.012,.012,.014),.8,h=.12))
    for i_,x in enumerate(D):seam([(x-.02,B+.03),(x-.02,B-.20),(x+(.0 if i_ else -.03),ydn)])
    xe=D[-1]+(.72 if not van else 0)
    if not van:seam([(xe+.06,B+.03),(xe-.02,B-.22),(xe-.20,ydn+.12),(xe-.30,ydn)]);seam([(D[0]-.03,ydn),(xe-.30,ydn)])
    else:seam([(D[0]-.03,ydn),(-.05,ydn)]);seam([(-.05,1.93),(-.05,ydn)]);seam([(1.12,1.93),(1.12,ydn),(-.05,ydn)]);seam([(1.14,B-.19),(2.3,B-.19)]);put(side,bx(Zs,Ys,.54,1.57,.42,.17,.05),None,None,h=.40);put(side,bx(Zs,Ys,1.72,1.57,.42,.17,.05),None,None,h=.40)
    seam([(-Lc+.42,B-.10 if nm!='hatch' else .82),(-Lc+.36,.60 if nm=='hatch' else .72)]);put(side,np.abs(np.hypot(Zs-1.52,Ys-(B-.16))-.075)-.0035,(.012,.012,.014),.8,h=.12)
    # optiques
    h1,h0=C['hl'];hz=-Lc
    hp=[(hz-.1,h1-.02),(hz+.30,h1+.055),(hz+.44,h1+.05),(hz+.26,h0+.015),(hz-.1,h0)];d=poly(hp,Zs,Ys);put(side,d-.008,BK,.3,h=.35);put(side,d,(.30,.32,.34),.06);put(side,np.maximum(np.abs(d+.016)-.007,-9),(.95,.96,1),.08,l=1)
    tl=[(Lc+.1,h1+.16),(Lc-.30,h1+.17),(Lc-.20,h1+.00),(Lc+.1,h1-.02)] if not van else [(Lc+.1,1.55),(Lc-.10,1.55),(Lc-.10,.86),(Lc+.1,.86)];d=poly(tl,Zs,Ys);put(side,d-.006,BK,.3);put(side,d,(.30,.008,.008),.08);put(side,np.abs(d+.022)-.009,(.75,.02,.015),.08,l=.5)
    # face avant
    Wf=C['W'];put(fro,Yf-(.33 if nm=='hatch' else .45),BK,.7)
    cy0,cy1=B+(.05 if not van else .10),C['cab'][3][1]-(.045 if not van else .10);wx=lambda Y:Wf-(.03 if van else .075)-C['tum']*(Y-B)-.10
    ws=np.maximum(np.maximum(np.abs(Xf)-wx(Yf),cy0-Yf-.02*(Xf/.7)**2),Yf-cy1+.03*(Xf/.7)**2);put(fro,ws-.028,BK,.35);put(fro,ws,GL,.035)
    for s_ in(-.36,.36):put(fro,np.maximum(np.minimum(bx(Xf,Yf,s_,B+.18,.15,.16,.06),bx(Xf,Yf,s_,B+.37,.075,.05,.03)),ws+.02),(.045,.047,.05),.10,al=.8)
    put(fro,np.maximum(np.abs(np.hypot(Xf-.36,(Yf-B-.12)*1.5)-.13)-.010,ws+.02),(.06,.06,.062),.10);put(fro,bx(Xf,Yf,0,cy1-.05,.09,.035,.02),(.03,.03,.032),.2)
    for a,b in(((-.62,cy0+.015),(-.02,cy0+.075)),((.02,cy0+.015),(.60,cy0+.07))):put(fro,sgm(Xf,Yf,a,b)-.006,(.01,.01,.01),.6,h=.7)
    for s_ in(-1,1):
        hp=[(s_*(Wf+.1),h1+.035),(s_*.50,h1-.015),(s_*.55,h0+.02),(s_*(Wf+.1),h0-.005)];d=poly(hp,Xf,Yf);put(fro,d-.009,BK,.3,h=.35);put(fro,d,(.16,.17,.18),.05)
        for cx in(.66,.79):r=np.hypot(Xf-s_*cx,Yf-(h0+h1)/2-.012);put(fro,r-.052,(.42,.43,.45),.12);put(fro,r-.040,(.05,.055,.06),.04);put(fro,r-.022,(.8,.82,.85),.03,l=1)
        put(fro,np.maximum(d+.006,h0+.028+.03*np.abs(Xf)-.02-Yf)*-1 if False else np.maximum(np.abs(d+.015)-.007,Yf-(h0+.055)),(.95,.96,1),.08,l=1)
        put(fro,bx(Xf,Yf,s_*.70,.42 if nm=='hatch' else .55,.10,.045,.02),BK,.5,h=.35);put(fro,np.hypot(Xf-s_*.70,Yf-(.42 if nm=='hatch' else .55))-.032,(.55,.56,.58),.08)
    gy=(h0+h1)/2-.01;gr=bx(Xf,Yf,0,gy,.47,.065 if nm=='hatch' else .10,.03);put(fro,gr-.014,CH,.18,h=.65);put(fro,gr,(.012,.012,.013),.5,h=.3)
    for k_ in range(-3,4):put(fro,np.maximum(np.abs(Yf-gy-k_*.028)-.005,gr+.008),(.10,.10,.105),.25,h=.6)
    put(fro,np.hypot(Xf*.8,Yf-gy)-.046,CH,.15,h=.75);put(fro,np.hypot(Xf*.8,Yf-gy)-.036,(.05,.05,.055),.2);put(fro,bx(Xf,Yf,0,gy,.022,.022,.012),CH,.15)
    lw=bx(Xf,Yf,0,.40 if nm=='hatch' else .50,.50,.062,.03);put(fro,lw,(.010,.010,.011),.6);
    for k_ in range(-14,15):put(fro,np.maximum(np.abs(((Xf+Yf*(1 if k_%2 else -1))-k_*.045))-.004,lw+.008),(.05,.05,.052),.4)
    put(fro,np.abs(np.abs(Xf)-.74+.10*(Yf-h1))-.003+9*((Yf<h1+.05)|(Yf>B-.03)),(.012,.012,.014),.8,h=.12)
    def plate(reg,X,Y,cy,rear):
        d=bx(X,Y,0,cy,.26,.056,.008);put(reg,d-.006,BK,.5);put(reg,d,(.74,.74,.72),.45)
        for q in(-1,1):put(reg,np.maximum(bx(X,Y,q*.238,cy,.022,.056,.004),d),(.01,.05,.30),.45)
        tx=np.zeros(X.shape,'u1');u=int((0-X[0,0])*kx);w_=int((Y[0,0]-cy)*sy);cv2.putText(tx,'TK-117-LN',(u-62,w_+13),cv2.FONT_HERSHEY_DUPLEX,.80,255,2,cv2.LINE_AA);m=(tx/255.)[...,None].astype('f4');im[reg]=im[reg]*(1-m)+.02*m
    plate(fro,Xf,Yf,.40 if nm=='hatch' else .50,0)
    # face arriere
    put(bac,Yf-(.40 if nm=='hatch' else .54),BK,.7);cy0,cy1=B+(.05 if not van else .16),C['cab'][5][1]-(.03 if not van else .22)
    wr=np.maximum(np.maximum(np.abs(Xf)-wx(Yf)+(.05 if not van else .06),cy0-Yf),Yf-cy1);put(bac,wr-.024,BK,.35);put(bac,wr,GL,.04)
    if van:put(bac,np.abs(Xf)-.030+9*(Yf<.45),None,None,pa=1);put(bac,np.maximum(np.abs(Xf)-.05,wr-.03),(1,1,1),.3,pa=1);put(bac,np.abs(Xf)-.0035,(.012,.012,.014),.8,h=.12);[put(bac,bx(Xf,Yf,s_*(Wf-.03),y_,.02,.045,.01),BK,.5,h=.75) for s_ in(-1,1) for y_ in(.62,1.75)]
    else:
        put(bac,sgm(Xf,Yf,(-.02,cy0+.02),(.40,cy0+.05))-.007,(.01,.01,.01),.6);put(bac,np.abs(bx(Xf,Yf,0,(B+.62)/2+.02,.66,(B-.60)/2+.05,.06))-.0035,(.012,.012,.014),.8,h=.12);put(bac,bx(Xf,Yf,0,B-.06,.30,.013,.008),CH,.18,h=.7)
    for s_ in(-1,1):
        tp=[(s_*(Wf+.1),h1+.17),(s_*.56,h1+.14),(s_*.60,h1+.02),(s_*(Wf+.1),h1-.03)] if not van else [(s_*(Wf+.1),1.55),(s_*.80,1.55),(s_*.80,.86),(s_*(Wf+.1),.86)];d=poly(tp,Xf,Yf);put(bac,d-.006,BK,.3,h=.38);put(bac,d,(.28,.008,.008),.08);put(bac,np.abs(d+.026)-.010,(.75,.02,.015),.08,l=.5)
        put(bac,bx(Xf,Yf,s_*.72,h1+.065 if not van else .96,.045,.018 if not van else .05,.01),(.55,.55,.55),.1);put(bac,bx(Xf,Yf,s_*.70,.47 if nm=='hatch' else .60,.09,.016,.01),(.35,.01,.01),.15)
    plate(bac,Xf,Yf,.80 if nm=='hatch' else .93,1)
    # dessus : pare-brise, capot, hayon
    za=C['cab'][0][0];zb=C['cab'][2][0]+(.10 if not van else .16);wt=np.maximum(np.maximum(np.abs(Xt)-(Wf-.17-.10*np.clip(Zt-za,0,1)),za-.03+.16*(Xt/.75)**2-Zt+.05),Zt-zb-.12*(Xt/.75)**2);put(top,wt-.024,BK,.35);put(top,wt,GL,.035)
    for s_ in(-.36,.36):put(top,np.maximum(bx(Xt,Zt,s_,zb-.05,.15,.16,.06),wt+.02),(.045,.047,.05),.1,al=.7)
    put(top,np.abs(np.abs(Xt)-(.70+.05*(Zt+Lc)))-.0035+9*((Zt>za-.02)|(Zt<-Lc+.10)),(.012,.012,.014),.8,h=.12);put(top,np.abs(Zt-(za-.045+.16*(Xt/.75)**2))-.030+9*(np.abs(Xt)>.74),BK,.6)
    for s_ in(-1,1):put(top,np.abs(np.abs(Xt)-(.42+.10*(Zt+Lc)))-.012+9*((Zt>za-.10)|(Zt<-Lc+.22)),None,None,h=.60)
    if not van:
        zr=C['cab'][5][0]+.16;rw=np.maximum(np.maximum(np.abs(Xt)-.60,zr-Zt),Zt-(C['cab'][7][0]-.02));put(top,rw-.02,BK,.35);put(top,rw,GL,.04)
        if nm=='suv':put(top,bx(Xt,Zt,0,.42,.44,.52,.05)-.0,GL,.04)
    else:
        for k_ in range(6):put(top,np.maximum(np.abs(Xt-(-.5+k_*.2))-.018,np.maximum(-.4-Zt,Zt-2.0)),None,None,h=.62)
    # poussiere de route au bas de caisse
    for reg,Y in((side,Ys),(fro,Yf),(bac,Yf)):dn=np.clip((.75-Y)/.55,0,1)*.38*np.clip(.75+.5*n3(np.stack([Y*9,np.broadcast_to(np.arange(Y.shape[1])/40.,Y.shape),Y*0],-1)),0,1);rg[reg]=np.maximum(rg[reg],.25+dn*.9)*(dn>.02)+rg[reg]*(dn<=.02);im[reg]=im[reg]*(1-dn[...,None]*.6)+np.array((.20,.17,.13),'f4')*dn[...,None]*.6;paint[reg]*=1-dn*.35
    cv2.imwrite(O+f'c_{nm}.jpg',(np.sqrt(np.clip(im[...,::-1],0,1))*255).astype('u1'),[cv2.IMWRITE_JPEG_QUALITY,90]);cv2.imwrite(O+f'c_{nm}_m.png',cv2.resize((np.dstack([lum_,rg,paint])*255).astype('u1'),(1024,1024),interpolation=cv2.INTER_AREA));cv2.imwrite(O+f'c_{nm}_b.jpg',(cv2.GaussianBlur(bp,(0,0),.9)*255).astype('u1'),[cv2.IMWRITE_JPEG_QUALITY,88])
def wheel():
    def tire(p):
        r=np.hypot(p[...,1],p[...,2]);d=np.stack([np.abs(p[...,0])-.080+.006*(np.abs(((np.arctan2(p[...,1],p[...,2])*22)%1)-.5)<.12)*(r>.295),np.abs(r-.272)-.03+.006*(np.abs(np.abs(p[...,0])-.035)<.007)],-1);return np.linalg.norm(np.maximum(d,0),axis=-1)+np.minimum(d.max(-1),0)-.022
    def rim(p):
        r=np.hypot(p[...,1],p[...,2]);an=np.arctan2(p[...,1],p[...,2]);sp=np.abs(((an/(2*np.pi)*5)%1)-.5)*2*np.pi/5*r;x=p[...,0];spoke=np.maximum(np.maximum(np.abs(sp-.030*np.clip(r/.2,0,1))-.0165-.010*(r<.09),np.abs(x-.045+.10*r)-.015),r-.232);ring=np.maximum(np.abs(r-.232)-.013,np.abs(x)-.082);hub=np.maximum(r-.05,np.abs(x-.045)-.022);disc=np.maximum(r-.155,np.abs(x+.02)-.008);return np.minimum.reduce([spoke,ring,hub,disc])
    f=lambda p:np.minimum(tire(p),rim(p));v,n,t=mesh(f,(-.12,-.34,-.34),(.12,.34,.34),.0095);v,n,t=deci(f,v,t,7000);k=tire(v)<rim(v);c=np.where(k[:,None],V(.022,.022,.023),V(.27,.28,.30));c[(v[:,0]<.0)&~k]*=.25;out['wheel']=pack(v,n,t,c=c,r=np.where(k,.9,.28));print('roue',len(t))
wheel()
# ---------------- la planche ----------------
def board():
    def deck(p):
        x,y,z=p[...,0],p[...,1],p[...,2];az=np.abs(z);w=.125-.028*np.exp(-((az-.30)/.05)**2)-.012*np.clip((az-.40)/.12,0,1)**2;con=.10*x**2/.125*4+.006*np.clip((az-.36)/.12,0,1);d=np.stack([np.sqrt((np.maximum(az-.36,0)/.13)**2+(x/w)**2)-1,np.zeros_like(x)],-1)[...,0]*.1;pl=np.maximum(d,np.abs(y-.118-con)-.0075);return pl
    def met(p):
        q=np.stack([np.abs(p[...,0]),p[...,1],np.abs(p[...,2])],-1);z0=.325;d=cone(q,V(0,.052,z0),V(.105,.052,z0),.0085,.0075);d=sm(d,cone(q,V(0,.052,z0),V(.055,.055,z0),.016,.011),.01);d=sm(d,cone(q,V(0,.055,z0),V(0,.098,z0-.02),.02,.026),.012);return np.minimum(d,rbox(q,V(0,.105,z0),(.028,.006,.045),.003))
    def wh(p):
        q=np.stack([np.abs(p[...,0]),p[...,1],np.abs(p[...,2])],-1);r=np.hypot(q[...,1]-.0385,q[...,2]-.325);d=np.stack([np.abs(q[...,0]-.105)-.018,r-.0305],-1);d=np.linalg.norm(np.maximum(d,0),axis=-1)+np.minimum(d.max(-1),0)-.0075;return np.maximum(d,-np.maximum(r-.011,.118-q[...,0]))
    f=lambda p:np.minimum.reduce([deck(p),met(p),wh(p)]);v,n,t=mesh(f,(-.145,-.005,-.51),(.145,.16,.51),.0062);v,n,t=deci(f,v,t,14000);k=np.argmin(np.stack([deck(v),met(v),wh(v)],1),1);c=np.zeros((len(v),3));r=np.full(len(v),.95);c[k==0]=np.where((n[:,1]>.5)[:,None],V(.022,.022,.024),V(.42,.25,.12)*(1+.2*n3(v*V(90,20,4)))[:,None])[k==0];r[(k==0)&(n[:,1]<=.5)]=.35;c[k==1]=V(.40,.41,.42);r[k==1]=.3;c[k==2]=V(1,1,1);r[k==2]=.5;out['board']=pack(v,n,t,c=c,r=r);print('planche',len(t))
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
json.dump(out,open('/home/claude/build/models_raw.json','w'))  # puis lancer pack.py
