"""Compacte models_raw.json (écrit par bodies.py) en a/models.json : ordre spatial, écarts entre voisins, puis deflate."""
import json,base64,zlib,numpy as np
d=json.load(open('/home/claude/build/models_raw.json'));O='/home/claude/real/a/models.json'
B=lambda s,t:np.frombuffer(base64.b64decode(s),t)
H={};S=[]
def planes(a,by):  # écarts, zigzag, octets séparés
    a=a.astype('i8');D=np.diff(a,axis=0,prepend=np.zeros((1,a.shape[1]),'i8'));m=1<<(8*by);D=(D+m//2)%m-m//2;z=np.where(D>=0,2*D,-2*D-1).astype('u4')
    for c in range(a.shape[1]):
        for b in range(by):S.append(((z[:,c]>>(8*b))&255).astype('u1').tobytes())
for k,m in d.items():
    if not isinstance(m,dict) or k.startswith('j_'):H[k]=m;continue
    soft='uv' not in m and not k.startswith(('t_','rock'))  # surface lisse : normales recalculées au chargement
    nv=m['nv'];t=B(m['i'],'<u4' if nv>65535 else '<u2').reshape(-1,3).astype(int);p=B(m['p'],'<u2').reshape(-1,3).astype(int);bits=15 if k in('hatch','suv','van') else 14 if soft else 13;p=np.round(p/65535*(2**bits-1)).astype(int)
    A={'p':(p,2)}
    if not soft:A['n']=(B(m['n'],'i1').reshape(-1,3),1)
    for q,c in(('c',3),('r',1),('si',4),('sw',4)):
        if q in m:A[q]=(B(m[q],'u1').reshape(-1,c),1)
    h=dict(lo=m['lo'],sc=m['sc']/(2**bits-1),nv=nv)
    if 'uv' in m:
        uv=B(m['uv'],'<f4').reshape(-1,2);l=uv.min(0);s=np.maximum(uv.max(0)-l,1e-9);A['uv']=(np.round((uv-l)/s*8191),2);h['ul']=l.tolist();h['us']=(s/8191).tolist()
    if not k.startswith('t_'):
        c=p[t].mean(1).astype(int)>>(bits-10);z=np.zeros(len(c),'i8')
        for b in range(10):
            for a in range(3):z|=((c[:,a]>>b)&1)<<(3*b+a)
        t=t[np.argsort(z,kind='stable')]
    u,first=np.unique(t.ravel(),return_index=True);o=u[np.argsort(first)];nm=np.full(nv,-1);nm[o]=np.arange(len(o));t=nm[t];h['nv']=len(o);h['nt']=len(t)
    f=t.ravel();hw=np.maximum.accumulate(np.r_[-1,f[:-1]])+1;e=(hw-f).reshape(-1,3);assert e.min()>=0 and e.max()<65536
    for c in range(3):
        for b in range(2):S.append(((e[:,c]>>(8*b))&255).astype('u1').tobytes())
    h['a']=[]
    for q,(a,by) in A.items():planes(a[o],by);h['a'].append([q,a.shape[1],by])
    H[k]=h
z=zlib.compress(b''.join(S),9);json.dump(dict(v=2,h=H,z=base64.b64encode(z).decode()),open(O,'w'),separators=(',',':'))
import os;print(os.path.getsize(O)/1e6,'Mo')
