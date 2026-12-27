"""Planche : plateau tracé par sections (bords nets, plis de bois), essieux et roues par champ de distance. Ajoute « board » à riders.json"""
import sys,json
sys.argv=['x','']
src=open('/home/claude/build/bodies.py').read();exec(src.split("human(False,'hugo')")[0])
i=src.index('def board():');ns=dict(globals());b=src[i:src.index('board()\n',i+12)]
exec('\n'.join(l[4:] for l in b.split('\n')[1:7] if not l.strip().startswith('f=')).split('f=lambda p')[0],ns);met,wh=ns['met'],ns['wh']
ph=np.linspace(-1,1,45)*np.pi/2;Zs=np.concatenate([-.36+.13*np.sin(ph[:22]),np.linspace(-.36,.36,53),.36+.13*np.sin(ph[23:])]);az=np.abs(Zs)
W=(.125-.028*np.exp(-((az-.30)/.05)**2)-.012*np.clip((az-.40)/.12,0,1)**2)*np.sqrt(np.clip(1-(np.maximum(az-.36,0)/.13)**2,0,1));W=np.maximum(W,.0004)
hy=lambda x,z:.118+.08*x**2/.025*.25+.10*x**2/.125*4*.0+.006*np.clip((np.abs(z)-.36)/.12,0,1)+.10*x**2/.125*4
P,T,C,Rg=[],[],[],[];nv=0
def grid(X,Y,Z_,col,ro,flip):
    global nv
    a,b_=X.shape;P.append(np.stack([X,Y,Z_],-1).reshape(-1,3));I=np.arange(a*b_).reshape(a,b_)+nv;q=np.stack([I[:-1,:-1],I[1:,:-1],I[:-1,1:],I[:-1,1:],I[1:,:-1],I[1:,1:]],-1).reshape(-1,3);T.append(q[:,::-1] if flip else q);c=np.broadcast_to(col,(a*b_,3)) if np.ndim(col)==1 else col.reshape(-1,3);C.append(c);Rg.append(np.full(a*b_,ro));nv+=a*b_
u=np.linspace(-1,1,17);X=W[:,None]*u;Z2=np.repeat(Zs[:,None],17,1);h=.0075;bev=.0022
sx=np.sign(X);Xi=np.sign(X)*np.maximum(np.abs(X)-bev*(np.abs(u)>.99),0)
grid(Xi,hy(Xi,Z2)+h,Z2,V(.022,.022,.024),.95,False)
wood=V(.42,.25,.12);gr=1+.22*n3(np.stack([X,0*X,Z2],-1).reshape(-1,3)*V(90,20,4))
grid(Xi,hy(Xi,Z2)-h,Z2,(wood*gr[:,None]).reshape(X.shape+(3,)),.35,True)
# chant : sept plis, arrondi en haut et en bas
for s in(-1,1):
    x=s*W;xi=s*np.maximum(W-bev,0);y0=hy(x,Zs);L=np.linspace(-h,h,8)
    prof=lambda k:np.where(abs(k)>h-1e-6,xi,x)
    for a,b_,c in zip(L[:-1],L[1:],[V(.42,.25,.12),V(.50,.33,.18),V(.20,.11,.055),V(.52,.35,.19),V(.20,.11,.055),V(.50,.33,.18),V(.022,.022,.024)]):
        A=np.stack([prof(a),prof(b_)],1);Yy=np.stack([y0+a,y0+b_],1);grid(A,Yy,np.stack([Zs,Zs],1),c,.5,s>0)
f=lambda p:np.minimum(met(p),wh(p));v,n,t=mesh(f,(-.145,-.005,-.40),(.145,.116,.40),.0048);v,n,t=deci(f,v,t,10000);k=wh(v)<met(v);P.append(v);T.append(t+nv);C.append(np.where(k[:,None],V(1,1,1),V(.40,.41,.42)));Rg.append(np.where(k,.5,.3))
v=np.concatenate(P);t=np.concatenate(T);c=np.concatenate(C);r=np.concatenate(Rg)
# orientation du plateau : normale moyenne vers le haut
fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]);m=len(T[0]);print('haut',fn[:m,1].mean()>0,'bas',fn[m:2*m,1].mean()<0,'chant g/d',[(fn[2*m+i*len(T[2]):2*m+(i+1)*len(T[2]),0]).mean()>0 for i in(3,10)],len(v),len(t))
if fn[:m,1].mean()<0:t[:len(t)-len(T[-1])]=t[:len(t)-len(T[-1]),::-1]
E_=lambda a,d:b64(a.astype(d));J=json.load(open('/home/claude/build/riders.json'));J['board']=dict(nv=len(v),i=E_(t,'<u4'),p=E_(v,'<f4'),o=E_(v,'<f4'),c=E_(np.round(np.clip(c,0,1)*255),'<f4'),r=E_(np.round(r*255),'<f4'),a=[['p',3,2],['c',3,1],['r',1,1]]);json.dump(J,open('/home/claude/build/riders.json','w'))
