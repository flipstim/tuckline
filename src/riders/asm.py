"""Assemble le skateur : vêtements drapés ramenés au repos, ourlets, chaussures, gants, peau, occlusion. Écrit riders.json pour lod.mjs"""
import sys,os,pickle;ARG=sys.argv[1:];sys.argv=['x','']
exec(open('/home/claude/build/cl/garm.py').read().split("if __name__=='__main__'")[0])
import trimesh;from trimesh.ray.ray_pyembree import RayMeshIntersector as RI
def loops(t):
    e=np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]);S=set(map(tuple,e));return np.array([x for x in S if (x[1],x[0]) not in S])
def fair(x,t,k,b):  # adoucit les plis trop serrés (k passes) et lisse les bords le long de l'ourlet (b passes)
    e=loops(t);B=np.unique(e);x0=x.copy();y=relax(x,t,k,.5) if k else x.copy();y[B]=x0[B]
    for i in range(b*2):
        s=np.zeros_like(y);c=np.zeros(len(y))
        for p,q in((0,1),(1,0)):np.add.at(s,e[:,p],y[e[:,q]]);np.add.at(c,e[:,p],1)
        y[B]+=(.55 if i%2==0 else -.57)*(s[B]/c[B,None]-y[B])
    # les rangs voisins suivent le bord
    d=np.zeros_like(y);d[B]=y[B]-x0[B]
    for _ in range(6):d2=relax(d,t,1,.6);d2[B]=d[B];d=d2
    I=np.ones(len(y),bool);I[B]=False;y[I]+=d[I];return y
def make(K):
    F=K=='lena';Z=.955 if F else 1.;A=.87 if F else 1.
    fn=f'{K}.pkl'
    if not os.path.exists(fn) or 'sim' in ARG:pickle.dump(garments(K)[0],open(fn,'wb'))
    res=pickle.load(open(fn,'rb'));cols,J,dr=body(F,Z);rig=Rig(K,Z);HEM=.838;SL=.175 if F else .215;Mx=lambda p:np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1)
    JJ=dict(bones={n:(V(*POSE[K]['j'][n][0]),V(*POSE[K]['j'][n][1])) for n in NAMES},rs={'chest':.75,'pelvis':.8})
    out_=dict(z=[],zn=[],v=[],x=[],n=[],o=[],t=[],c=[],r=[],ix=[],w=[],k=[]);nv=[0]
    def put(o,x,n,t,k,ix,w,r,pk=None,u=1.,z=None,zn=None):  # x, n : dans la pose u ; z, zn : dans le schuss
        M,T=rig.mats(u,ix,w);Mi=np.linalg.inv(M);v=np.einsum('vij,vj->vi',Mi,x-T);n0=np.einsum('vij,vj->vi',np.transpose(M,(0,2,1)),n);n0/=np.maximum(np.linalg.norm(n0,axis=1,keepdims=True),1e-9)
        if z is None:z=v.copy();zn=n0.copy()
        elif zn is not None:
            M,T=rig.mats(2.,ix,w);z=np.einsum('vij,vj->vi',np.linalg.inv(M),z-T);zn=np.einsum('vij,vj->vi',np.transpose(M,(0,2,1)),zn);zn/=np.maximum(np.linalg.norm(zn,axis=1,keepdims=True),1e-9)
        M,T=rig.mats(1.,ix,w);x=np.einsum('vij,vj->vi',M,v)+T;n=np.einsum('vij,vj->vi',M,n0);n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
        for a,b in dict(z=z,zn=zn,v=v,x=x,n=n0,o=o,t=t+nv[0],r=r,ix=ix,w=w,k=np.full(len(x),k),c=np.zeros(len(x)) if pk is None else pk).items():out_[a].append(b)
        out_.setdefault('nx',[]).append(n);nv[0]+=len(x)
    move=lambda x,ix,w,u,u2:(lambda a,b:np.einsum('vij,vj->vi',b[0],np.einsum('vij,vj->vi',np.linalg.inv(a[0]),x-a[1]))+b[1])(rig.mats(u,ix,w),rig.mats(u2,ix,w))
    for g,k_ in(('pant',0),('shirt',3)):
        r=list(res[g]);r[2]=fair(r[2],r[1],k_,14);r[5]=fair(r[5],r[1],max(k_-1,0),14);res[g]=tuple(r)
    so,st,sx,six,sw,sx2=res['shirt'];sn2=relax(vnorm(sx2,st),st,4);sn=relax(vnorm(sx,st),st,4);po_=res['pant'];q0=tuck(move(po_[2],po_[3],po_[4],UP,US),sx,sn,.013,po_[0][:,1]/Z>.80);kz=po_[0][:,1]/Z>.80;pb=move(q0,po_[3],po_[4],US,UP);po_[2][kz]=pb[kz];po_[5][:]=tuck(po_[5],sx2,sn2,.013,po_[0][:,1]/Z>.74,rad=.07)
    for g,k in(('pant',0),('shirt',2)):
        o,t,x,ix,w,x2=res[g];uu=UP if k==0 else US;n=vnorm(x,t);u=o/Z;q=Mx(u);y=u[:,1]
        if k==0:
            if F:
                po=np.maximum(np.maximum(np.abs(y-.655)-.082,np.abs(q[:,2]-.004)-.068),.12-q[:,0]);x=x+n*(.0075*np.clip(-po/.006,0,1))[:,None];fl=np.maximum(np.maximum(np.abs(y-.722)-.02,np.abs(q[:,2]-.004)-.071),.12-q[:,0]);x=x+n*(.0045*np.clip(-fl/.005,0,1))[:,None];n=vnorm(x,t)
            r=np.clip((.80-y)/.62,0,1)*.45
        else:
            s=(q-J['sh'])@dr;ar=np.clip((q[:,0]-J['sh'][0])/.04,0,1)*(np.abs((q-J['sh'])[:,:2]@np.array([-dr[1],dr[0]]))<.122);r=np.maximum(np.clip((1.32-y)/.36,0,1)**1.3*(1-ar),ar*np.clip(s/.2,0,1)*.6)
        n2=vnorm(x2,t);put(o,x,n,t,k,ix,w,r,u=uu,z=x2,zn=n2)
        # revers : une bande vers l'intérieur, normales retournées, le long des bords
        e=loops(t);bv=np.unique(e);nb={i:[] for i in bv}
        for a,b,c in t:
            for i,j_,l in((a,b,c),(b,c,a),(c,a,b)):
                if i in nb:nb[i]+= [j_,l]
        B=set(bv.tolist());cx=np.array([x[[j_ for j_ in nb[i] if j_ not in B] or nb[i]].mean(0) for i in bv]);inn=cx-x[bv];inn/=np.maximum(np.linalg.norm(inn,axis=1,keepdims=True),1e-9);m={i:j_ for j_,i in enumerate(bv)};inn2=np.array([x2[[j_ for j_ in nb[i] if j_ not in B] or nb[i]].mean(0) for i in bv])-x2[bv];inn2/=np.maximum(np.linalg.norm(inn2,axis=1,keepdims=True),1e-9)
        for _ in range(3):
            s=np.zeros_like(inn);np.add.at(s,[m[a] for a,b in e],inn[[m[b] for a,b in e]]);np.add.at(s,[m[b] for a,b in e],inn[[m[a] for a,b in e]]);inn=inn+s;inn/=np.linalg.norm(inn,axis=1,keepdims=True)
        nn=n[bv];n2b=n2[bv];Z2=np.concatenate([x2[bv],x2[bv]-n2b*.0028+inn2*.0015,x2[bv]-n2b*.0040+inn2*.040]);ZN=np.concatenate([n2b-inn2,-n2b-inn2*.2,-n2b]);ZN/=np.maximum(np.linalg.norm(ZN,axis=1,keepdims=True),1e-9);L=len(bv);R_=[x[bv],x[bv]-nn*.0028+inn*.0015,x[bv]-nn*.0040+inn*.045];N_=[nn-inn,-nn-inn*.2,-nn];T=[]
        for a,b in e:
            a,b=m[a],m[b]
            for h in range(2):T+= [(a+h*L,a+(h+1)*L,b+h*L),(b+h*L,a+(h+1)*L,b+(h+1)*L)]
        T=np.array(T);X=np.concatenate(R_);Nn=np.concatenate(N_);Nn/=np.linalg.norm(Nn,axis=1,keepdims=True);fnn=np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]])
        if (fnn*Nn[T[:,0]]).sum()<0:T=T[:,::-1]
        put(np.concatenate([o[bv]]*3),X,Nn,T,k,np.concatenate([ix[bv]]*3),np.concatenate([w[bv]]*3),np.concatenate([r[bv]]*3),u=uu,z=Z2,zn=ZN)
    # pièces rigides : repos -> pose
    def rigid(f,k,lo,hi,st,cut=None,nt=None,relief=0,puck=None,under=None):
        v,n,t=mesh(f,lo,hi,st)
        if nt and len(t)>nt:v,n,t=deci(f,v,t,nt)
        if cut is not None:
            v,t=clip(v,t,cut(v));e=.004;n=np.stack([f(v+e*np.eye(3)[i])-f(v-e*np.eye(3)[i]) for i in range(3)],-1);n/=np.linalg.norm(n,axis=1,keepdims=True)
        pk=puck(v) if puck else None;o=v*Z;ix,w=skin(o,JJ,.022);U=US if under else 1.
        if under:  # la peau cachée suit exactement le tissu qui la couvre
            dd,i=cKDTree(so).query(o);s_=(Mx(v)-J['sh'])@dr;b=np.where(o[:,1]>.5,np.clip((SL+.05-s_)/.05,0,1)*np.clip((.09-dd)/.04,0,1),0);W=np.zeros((len(o),15));np.put_along_axis(W,ix,w,1);S_=np.zeros_like(W);np.put_along_axis(S_,six[i],sw[i],1);W=W*(1-b[:,None])+S_*b[:,None];ix=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,ix,1);w/=w.sum(1,keepdims=True)
        M,T=rig.mats(U,ix,w);x=np.einsum('vij,vj->vi',M,o)+T;nn=np.einsum('vij,vj->vi',M,n);nn/=np.linalg.norm(nn,axis=1,keepdims=True)
        if under:x=tuck(x,sx,sn,.006,(o[:,1]>.5)&((Mx(v)-J['sh'])@dr<SL),rad=.05)
        zz=zn=None
        if under:
            M,T=rig.mats(2.,ix,w);z0=np.einsum('vij,vj->vi',M,o)+T;zn=np.einsum('vij,vj->vi',M,n);zn/=np.linalg.norm(zn,axis=1,keepdims=True);zz=tuck(z0,sx2,sn2,.006,(o[:,1]>.5)&((Mx(v)-J['sh'])@dr<SL),rad=.06)
        put(o,x,nn,t,k,ix,w,np.zeros(len(o)),pk,u=U,z=zz,zn=zn);print('   pièce',k,len(t))
    JJb=J
    def shoe(p):
        q=Mx(p)-J['ank'];d=cone(q,V(0,-.045,.05),V(.004,-.055,-.12),.043,.040);d=sm(d,ell(q,V(0,-.005,.03),V(.042,.050,.052)),.025);d=np.maximum(d,-(q[...,1]+.085));tg=ell(q,V(0,.012,-.045),V(.026,.016,.045),rx(.55));d=sm(d,tg,.014);s=np.abs(q[...,1]+.083)-.013;pl=np.sqrt(np.square(q[...,0]/.05)+np.square((q[...,2]+.035)/.152))-1;sole=np.maximum(s,pl*.05);cap=np.abs(np.sqrt(np.square(q[...,0]/.044)+np.square((q[...,2]+.155)/.062))-1)*.04;d=d+.0012*np.exp(-(cap/.0025)**2);return np.minimum(d,sole)
    def flesh(p):
        q=Mx(p);a=cone(q,J['sh']+dr*.02,J['elb'],.050*A,.0395*A);bi=J['sh']+dr*.155
        a=sm(a,ell(q,bi+V(.004,.004,-.018),V(.040,.070,.036)*A,rz(.585)),.022);a=sm(a,ell(q,bi+V(.010,.0,.022),V(.036,.080,.032)*A,rz(.585)),.024)  # biceps, triceps
        e=J['elb'];w=J['wri'];a=sm(a,cone(q,e,e+dr*.085,.0385*A,.043*A),.016);a=sm(a,cone(q,e+dr*.085,w,.042*A,.0265*A),.022);a=sm(a,ell(q,e+dr*.055+V(.012,.012,-.014),V(.030,.070,.030)*A,rz(.585)),.018);a=sm(a,ell(q,e+dr*.07+V(-.012,-.006,.008),V(.026,.075,.030)*A,rz(.585)),.018);a=sm(a,ell(q,e+V(.010,.008,.028)*.9,V(.017,.020,.017)),.014)
        g=(q-e)@dr;a=a+.0016*np.exp(-((g)/.010)**2)*(q[...,2]<e[2])  # pli du coude
        nn=cone(p,V(0,1.40,.012),V(0,1.56,-.006),.058*(.86 if F else 1),.055*(.86 if F else 1));nn=sm(nn,cone(q,V(.012,1.432,-.050),V(.044,1.55,-.006),.010,.012),.018);nn=sm(nn,ell(p,V(0,1.50,-.048),V(.012 if F else .016,.020,.014)),.014);leg=cone(q,J['ank']+V(0,.0,.012),J['ank']+V(.003,.16,.008),.037*A,.047*A);return np.minimum(np.minimum(a,nn),leg)
    src_=src[src.index('    def glove(p):'):src.index('    parts=[legs')];ns=dict(globals(),J=J,dr=dr,M=Mx,A=A,F=F);exec('\n'.join(l[4:] for l in src_.split('\n')),ns);glove=ns['glove']
    def gl2(p):
        d=glove(p);q=Mx(p);g=(q-J['wri'])@dr;return d-.0022*np.exp(-((g+.012)/.006)**2)-.0014*np.exp(-((g-.052)/.007)**2)*(q[...,0]>0)
    rigid(shoe,1,(-.17,-.01,-.13),(.17,.19,.12),.0052,nt=9000)
    rigid(gl2,3,(-.64,.72,-.09),(.64,1.02,.09),.0046,nt=15000,puck=lambda v:((np.abs(((Mx(v)-(J['wri']+dr*.05+V(-.034,-.026,0)))@V(-.83,-.55,0)))<.0105)&(((Mx(v)-(J['wri']+dr*.05))@V(-.83,-.55,0))>.034)).astype(float))
    def cutf(v):
        q=Mx(v);s=(q-J['sh'])@dr;arm=q[:,0]>.21*A;return np.where(q[:,1]<.4,.165-q[:,1],np.where(arm,s-(SL-.05),-1.))  # le cou vient avec la tête (head.py)
    rigid(flesh,4,(-.56,.0,-.13),(.56,1.60,.13),.0062,cut=cutf,under=1)
    O={a:np.concatenate(b) for a,b in out_.items()};t=O['t'];x=O['x'];nx=O['nx']
    R=RI(trimesh.Trimesh(x,t,process=False));rg=np.random.default_rng(2);H=80;u=(np.arange(H)+.5)/H;ph=np.arange(H)*2.39996;occ=np.zeros(len(x));tn=np.cross(nx,np.where(np.abs(nx[:,:1])<.7,V(1,0,0),V(0,1,0)));tn/=np.linalg.norm(tn,axis=1,keepdims=True);bn=np.cross(nx,tn)
    for i in range(H):
        d=nx*np.sqrt(1-u[i])+tn*(np.sqrt(u[i])*np.cos(ph[i]))+bn*(np.sqrt(u[i])*np.sin(ph[i]));o_=x+nx*.003;loc,ray,_=R.intersects_location(o_,d,multiple_hits=False);l=np.linalg.norm(loc-o_[ray],axis=1);np.add.at(occ,ray,np.clip(1-l/.30,0,1)**.7)
    ao=np.clip(1-occ/H*1.05,.08,1);ao=np.where((O['k']==0)|(O['k']==2),.38+.62*ao,.2+.8*ao);c=np.c_[ao,O['k']/4.,O['c']]
    print('  écart schuss',np.linalg.norm(O['z']-O['v'],axis=1).max().round(3));print(K,len(x),len(t),'ao',ao.min().round(2),ao.mean().round(2),'|v|max',np.abs(O['v']).max().round(2),'décalage max',np.linalg.norm(O['v']-O['o'],axis=1).max().round(3))
    E_=lambda a,d:b64(a.astype(d));return dict(nv=len(x),i=E_(t,'<u4'),p=E_(O['v'],'<f4'),n=E_(O['n'],'<f4'),z=E_(O['z'],'<f4'),zn=E_(O['zn'],'<f4'),o=E_(O['o'],'<f4'),c=E_(np.round(c*255),'<f4'),r=E_(np.round(O['r']*255),'<f4'),si=E_(O['ix'],'<f4'),sw=E_(np.round(O['w']*255),'<f4')),O
if __name__=='__main__':
    J_={}
    from collections import OrderedDict
    for K in('hugo','lena'):
        J_[K],O=make(K);rr=pickle.load(open(f'{K}.pkl','rb'));rg_=Rig(K,1);view({k:(r[0],r[1],r[5]) for k,r in rr.items()},f'w_{K}.png',cols=body(K=='lena',.955 if K=='lena' else 1.)[0],rig=rg_,u=2.);json.dump(J_,open('/home/claude/build/riders.json','w'))
