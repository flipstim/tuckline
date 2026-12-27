"""Vêtements drapés sur le corps en position de descente, puis ramenés au repos. Écrit models_full.json (hugo, lena, casques)."""
import sys,json,ctypes,numpy as np,time
sys.argv+=['']
src=open('/home/claude/build/bodies.py').read()
exec(src.split("human(False,'hugo')")[0])
import pymeshlab as ML
from scipy.spatial.transform import Rotation as Ro,Slerp
from scipy.interpolate import PchipInterpolator as Pc
LIB=ctypes.CDLL('/home/claude/build/cl/cloth.so');fp=lambda a:a.ctypes.data_as(ctypes.POINTER(ctypes.c_float));ip=lambda a:a.ctypes.data_as(ctypes.POINTER(ctypes.c_int))
POSE=json.load(open('/home/claude/build/pose.json'))
def clip(v,t,s):  # garde s>0, coupe net les triangles à cheval
    v=list(map(tuple,v));s=list(s);E={};out=[]
    def cut(a,b):
        k=(min(a,b),max(a,b))
        if k not in E:
            u=s[a]/(s[a]-s[b]);E[k]=len(v);v.append(tuple(np.array(v[a])*(1-u)+np.array(v[b])*u));s.append(0.)
        return E[k]
    for tr in t:
        q=[s[i]>0 for i in tr];n=sum(q)
        if n==3:out.append(tr)
        elif n:
            r=[]
            for i in range(3):
                a,b=tr[i],tr[(i+1)%3]
                if q[i]:r.append(a)
                if q[i]!=q[(i+1)%3]:r.append(cut(a,b))
            for i in range(1,len(r)-1):out.append((r[0],r[i],r[i+1]))
    v=np.array(v);t=np.array(out);u,ix=np.unique(t,return_inverse=True);return v[u],ix.reshape(-1,3)
def remesh(v,t,L,it=8):
    m=ML.MeshSet();m.add_mesh(ML.Mesh(v,t));m.meshing_merge_close_vertices(threshold=ML.PureValue(.0008));m.meshing_isotropic_explicit_remeshing(targetlen=ML.PureValue(L),iterations=it,featuredeg=60);m.meshing_remove_unreferenced_vertices();c=m.current_mesh();return c.vertex_matrix().copy(),c.face_matrix().copy()
def iso(f,lo,hi,st):v,n,t=mesh(f,lo,hi,st);return v,t
def edges(t):
    e=np.sort(np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]),1);u,ix,ct=np.unique(e,axis=0,return_inverse=True,return_counts=True);return u,ix.ravel(),ct
def bends(t):
    n=len(t);e=np.sort(np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]),1);op=np.concatenate([t[:,2],t[:,0],t[:,1]]);o=np.lexsort((e[:,1],e[:,0]));e=e[o];op=op[o];k=np.where((e[1:]==e[:-1]).all(1))[0];return np.stack([op[k],op[k+1]],1)
def vnorm(v,t):
    f=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]);n=np.zeros_like(v)
    for i in range(3):np.add.at(n,t[:,i],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
class Rig:
    def __init__(s,K,Z):
        s.j=np.array([POSE[K]['j'][n][0] for n in NAMES]);a=np.array(POSE[K]['ride']);s.p=a[:,:3];s.q=a[:,3:];a=np.array(POSE[K]['tuck']);s.p2=a[:,:3];s.q2=a[:,3:]
    def at(s,u):  # u : 0 repos, 1 position de descente, 2 schuss
        if u>1:return s.path(s.q,s.p,s.q2,s.p2,u-1)
        return s.path(np.tile([0,0,0,1.],(15,1)),s.j,s.q,s.p,u)
    def path(s,qa,pa,qb,pb,u):
        q=np.array([Slerp([0,1],Ro.from_quat([y,x]))(u).as_quat() for y,x in zip(qa,qb)]);P=np.zeros((15,3));R=Ro.from_quat(q).as_matrix();R1=Ro.from_quat(qb).as_matrix();R0=Ro.from_quat(qa).as_matrix()
        # positions : on suit la chaîne pour garder la longueur des membres
        par={1:0,2:1,3:0,4:3,5:4,6:0,7:6,8:7,9:1,10:9,11:10,12:1,13:12,14:13};P[0]=pa[0]*(1-u)+pb[0]*u
        for b in range(1,15):
            a=par[b];l1=R1[a].T@(pb[b]-pb[a]);l0=R0[a].T@(pa[b]-pa[a]);P[b]=P[a]+R[a]@(l0*(1-u)+l1*u)
        return R,P
    def mats(s,u,ix,w):
        R,P=s.at(u);M=np.einsum('vk,vkij->vij',w,R[ix]);T=np.einsum('vk,vki->vi',w,P[ix]-np.einsum('kij,kj->ki',R,s.j)[ix]);return M,T
def drape(v,t,rig,ix,w,cols,pk,Lk,wind,under=None,h=.0085,frames=(14,75,110),bend=6e-4,stretch=2e-8,selfd=.0065,hem=None,u1=1.,u0=0.,x0=None):
    nv=len(v);fr=np.concatenate([np.full(frames[0],u0),np.linspace(u0,u1,frames[1]),np.full(frames[2],u1)]);cache={}
    C=np.zeros((len(fr),len(cols),8),'f4');Pn=np.zeros((len(fr),nv,3),'f4')
    for k,u in enumerate(fr):
        if u not in cache:
            R,P=rig.at(u);X=lambda b,a:R[b]@(np.array(a)-rig.j[b])+P[b];M,T=rig.mats(u,ix,w)
            cache[u]=(np.array([[*X(ba,a),*X(bb,b),ra+.004,rb+.004] for ba,a,bb,b,ra,rb in cols],'f4'),(np.einsum('vij,vj->vi',M,v)+T).astype('f4'))
        C[k],Pn[k]=cache[u]
    E,_,_=edges(t);B=bends(t);l=lambda e:np.linalg.norm(v[e[:,0]]-v[e[:,1]],axis=1);mid=(v[E[:,0]]+v[E[:,1]])/2;d=np.abs(v[E[:,0]]-v[E[:,1]]);d/=np.linalg.norm(d,axis=1,keepdims=True)
    LE=l(E)*Lk(mid,d);LB=l(B)*.97;EE=np.concatenate([E,B]).astype('i4');LL=np.concatenate([LE,LB]).astype('f4');CA=np.concatenate([np.full(len(E),stretch),np.where(hem((v[B[:,0]]+v[B[:,1]])/2),2e-5,bend) if hem else np.full(len(B),bend)]).astype('f4');o=np.random.default_rng(1).permutation(len(E));o=np.concatenate([o,len(E)+np.random.default_rng(2).permutation(len(B))]);EE=EE[o].copy();LL=LL[o].copy();CA=CA[o].copy()
    x=np.ascontiguousarray(Pn[0].copy() if x0 is None else x0.astype('f4'));r0=np.ascontiguousarray(v.astype('f4'));cp,cn=(np.ascontiguousarray(a.astype('f4')) for a in (under if under else (np.zeros((1,3)),np.zeros((1,3)))))
    t0=time.time();LIB.run(nv,fp(x),fp(r0),len(EE),ip(EE),fp(LL),fp(CA),len(fr),len(cols),fp(C),fp(Pn),fp(np.ascontiguousarray(pk.astype('f4'))),len(cp) if under else 0,fp(cp),fp(cn),frames[0]+frames[1]-6,ctypes.c_float(wind),ctypes.c_float(selfd),22);print('  drapé',nv,round(time.time()-t0,1),'s',np.isfinite(x).all(),flush=True);return x.astype(float)
def relax(v,t,k=1,lam=.5):
    E,_,_=edges(t)
    for _ in range(k):
        s=np.zeros_like(v);c=np.zeros(len(v))
        for a,b in((0,1),(1,0)):np.add.at(s,E[:,a],v[E[:,b]]);np.add.at(c,E[:,a],1)
        v=v+lam*(s/c[:,None]-v)
    return v
def smoothw(ix,w,t,n=5):  # poids lissés le long du tissu
    W=np.zeros((len(ix),15));np.put_along_axis(W,ix,w,1);W=relax(W,t,n,.6);ix=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,ix,1);return ix,w/w.sum(1,keepdims=True)

from scipy.spatial import cKDTree
def tuck(px,x,sn,g,mask,rad=.05,it=3):  # ramène px sous la surface x
    T_=cKDTree(x);px=px.copy()
    for _ in range(it):
        dd,i=T_.query(px);h=((px-x[i])*sn[i]).sum(1);k=mask&(dd<rad)&(h>-g);px[k]-=sn[i[k]]*(h[k]+g)[:,None]
    return px
