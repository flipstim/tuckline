import numpy as np,cv2
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt as edt
O='/home/claude/real/a/';A='/home/claude/assets/node_modules/@dgreenheck/ez-tree/src/'
R=np.random.default_rng(3)
def fbm(n,beta=1.6,lo=1,hi=1e9,seed=0,ax=1,ay=1):
    r=np.random.default_rng(seed);f=np.fft.fft2(r.normal(size=(n,n)));k=np.fft.fftfreq(n)*n;X,Y=np.meshgrid(k*ax,k*ay);K=np.hypot(X,Y);K[0,0]=1
    f*=K**-beta*(K>=lo)*(K<=hi);f[0,0]=0;a=np.fft.ifft2(f).real;return a/a.std()
def voro(n,N,seed,jx=1.,jy=1.,pts=None):
    r=np.random.default_rng(seed);p=r.random((N,2)) if pts is None else pts%1
    P=p*[jx,jy];t=cKDTree(P,boxsize=[jx,jy]);g=(np.arange(n)+.5)/n;X,Y=np.meshgrid(g*jx,g*jy);d,i=t.query(np.c_[X.ravel(),Y.ravel()],k=2,workers=-1);return d[:,0].reshape(n,n),d[:,1].reshape(n,n),i[:,0].reshape(n,n)
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;n=np.dstack([-dx,dy,np.ones_like(h)]);n/=np.linalg.norm(n,axis=2,keepdims=True);return n*.5+.5
def save(name,rgb,q=86):cv2.imwrite(O+name,cv2.cvtColor((np.clip(rgb,0,1)*255).astype('uint8'),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,q])
def col(m,*st):
    xs=[s[0] for s in st];return np.dstack([np.interp(m,xs,[s[1][c]/255 for s in st]) for c in range(3)])
n=1024
# asphalte : gravillons dans le bitume, dalle de 2,5 m
a,b,i=voro(n,30000,1);h=np.clip((b-a)*n/3.2,0,1);v=R.random(30000)[i];keep=R.random(30000)[i]>.22
st=h*keep;hue=R.normal(size=30000)[i]
base=.30+fbm(n,1.2,2,60,5)*.012;c=np.dstack([base]*3)*(1-st[...,None]*.85)+st[...,None]*.85*(np.dstack([.44+.2*(v-.5)+.02*hue,.43+.2*(v-.5),.415+.2*(v-.5)-.02*hue]))
c*=(1+fbm(n,1.3,1,14,8)*.035)[...,None];save('asphalt.jpg',c,84)
save('asphalt_n.jpg',normal(gf(st*(.5+v*.5),.6,mode='wrap'),1.1),84)
# usure de la route : R fissures, V rapiecages, B taches
k1=np.abs(fbm(n,1.9,2,200,21,1,1));crack=np.exp(-(k1/.018)**2)*np.clip(fbm(n,1.8,1,8,22)*1.6-.9,0,1)
a,b,i=voro(n,60,9);crack=np.maximum(crack,np.exp(-((b-a)*n/1.6)**2)*np.clip(fbm(n,1.8,1,6,23)*1.7-1.5,0,1))
pat=np.zeros((n,n));
for _ in range(9):
    x,y,w,hh=R.integers(0,n-260),R.integers(0,n-300),R.integers(50,220),R.integers(60,280);pat[y:y+hh,x:x+w]=R.uniform(.35,1)
save('wear.jpg',np.dstack([gf(crack,.6),gf(pat,1.2),np.clip(.5+.17*fbm(n,1.7,1,90,31),0,1)]),88)
# roche stratifiee
w=fbm(n,1.7,2,300,41);g=np.linspace(0,1,n,endpoint=False)[:,None]*np.ones((1,n));strat=np.sin(2*np.pi*(g*9+.10*fbm(n,2,1,20,42)))+.6*np.sin(2*np.pi*(g*23+.16*fbm(n,2,1,20,43)))
q=np.clip(np.abs(fbm(n,1.9,2,200,44)),0,1.2);a,b,i=voro(n,260,45,1,2.2);wa=[(np.arange(n)[None if q_ else slice(None),slice(None) if q_ else None]*np.ones((n,n))+fbm(n,1.8,2,200,90+q_)*26).astype('f4')%n for q_ in(1,0)];a,b,i=[cv2.remap(z_.astype('f4'),wa[0],wa[1],cv2.INTER_NEAREST) for z_ in(a,b,i)];i=i.astype(int);cr=np.clip((b-a)*n/26,0,1);cr=gf(cr,1,mode='wrap')
h=.30*w*.5+.35*strat*.4+.5*q+.75*cr**.5+.10*fbm(n,.9,40,500,46)+.25*R.normal(size=260)[i];h=(h-h.min())/(h.max()-h.min())
m=np.clip((h-h.mean())/h.std()*.17+.5,0,1);c=col(m,(0,(48,44,40)),(.35,(104,98,90)),(.6,(146,139,128)),(1,(196,189,176)));c*=(1+.07*fbm(n,1.5,1,30,47))[...,None]*np.array([1.02,1,.97]);lic=np.clip(fbm(n,1.5,2,80,48)-1.1,0,1)[...,None];c=c*(1-lic*.6)+lic*.6*np.array([.45,.44,.30]);save('rock.jpg',c,84);save('rock_n.jpg',normal(h,9),84)
# mur en pierres seches (dalle 2 m x 2 m)
rows=[];y=0;pts=[]
yy=np.cumsum(np.r_[0,R.uniform(.7,1.3,11)]);yy/=yy[-1]
for r in range(11):
    x=R.random()*.1
    xs=np.cumsum(R.uniform(.07,.2,9));xs=xs/xs[-1]
    for q_ in xs:pts.append((q_+x,(yy[r]+yy[r+1])/2+R.normal()*.006))
pts=np.array(pts)%1;a,b,i=voro(n,len(pts),1,1,1.9,pts);e=np.clip((b-a)*n/17+fbm(n,1.5,6,120,52)*.10,0,1);e=e*e*(3-2*e);L=R.random(len(pts))[i];T=R.normal(size=len(pts))[i]
h=e*(.8+.35*L)+.05*fbm(n,1.3,6,400,53);c=col(np.clip(.25+L*.55+.09*fbm(n,1.2,4,400,54),0,1),(0,(94,86,76)),(.5,(150,140,124)),(1,(200,190,170)))*np.dstack([1+T*.03,np.ones_like(T),1-T*.04]);c*=(.25+.75*e)[...,None];save('stone.jpg',c,84);save('stone_n.jpg',normal(gf(h,1,mode='wrap'),5),84)
# tuiles canal (dalle 2 m)
X,Y=np.meshgrid(np.arange(n)/n,np.arange(n)/n);nx,ny=10,6;cx=X*nx;cy=Y*ny;ix=cx.astype(int);iy=cy.astype(int);u=(cx%1)*2-1;ov=cy%1;sh=np.sqrt(np.clip(1-u*u,0,1));r1=R.random((nx,ny))[ix%nx,iy%ny]
h=sh*.9+ov*.35;c=col(np.clip(r1*.8+.1+.08*fbm(n,1.3,3,300,61),0,1),(0,(120,66,46)),(.5,(176,102,70)),(1,(212,150,112)));c*=(.35+.65*sh**.6)[...,None]*(1-.55*np.exp(-ov/.05))[...,None];mo=np.clip(fbm(n,1.5,2,60,62)-.8,0,1)[...,None]*.6;c=c*(1-mo)+mo*np.array([.33,.32,.26]);save('tile.jpg',c,84);save('tile_n.jpg',normal(gf(h,1,mode='wrap'),14),84)
# crepi
c=np.array([.84,.77,.65])*(1+.05*fbm(n,1.5,1,40,71)+.03*fbm(n,.4,30,400,72))[...,None];save('plaster.jpg',cv2.resize(c,(512,512)),84)
# sol : versions 1024 des photos
for f in('grass','dirt_color'):
    im=cv2.resize(cv2.imread(A+f'app/public/{f}.jpg'),(1024,1024),interpolation=cv2.INTER_AREA);li=(im/255.)**2.2;li=li/li.mean((0,1))*.42;im=(np.clip(li,0,1)*255).astype('u1');cv2.imwrite(O+f.replace('_color','')+'.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,82])
# bruit RGB tuile
save('noise.png',np.dstack([np.clip(.5+.17*fbm(256,1.9,1,40,81),0,1),np.clip(.5+.17*fbm(256,1.0,2,120,82),0,1),R.random((256,256))]))
def leaf(img,name,fn=None,size=512):
    im=cv2.imread(img,-1).astype('f4')/255;im=cv2.resize(im,(size,size),interpolation=cv2.INTER_AREA);al=im[...,3];c=im[...,:3]
    ix=edt(al<.6,return_distances=False,return_indices=True);c=c[ix[0],ix[1]]
    if fn is not None:c=fn(c[...,::-1])[...,::-1]
    cv2.imwrite(O+name,(np.dstack([np.clip(c,0,1),np.clip(al*1.15,0,1)])*255).astype('uint8'))
def lum(c):return c@np.array([.3,.59,.11])
L=A+'lib/assets/leaves/'
leaf(L+'pine_color.png','l_fir.png',lambda c:c*np.array([.62,.74,.66]))
leaf(L+'pine_color.png','l_larch.png',lambda c:np.clip(lum(c)*1.75,0,1.1)[...,None]*np.array([1.0,.66,.17]))
leaf(L+'aspen_color.png','l_aspen.png',lambda c:c*np.array([.95,.88,.8]))
leaf(L+'oak_color.png','l_oak.png',lambda c:c*np.array([.62,.68,.55]))
leaf(L+'ash_color.png','l_olive.png',lambda c:(lum(c)[...,None]*np.array([.95,1.05,.82])*.75+c*.25)*1.05)
for s,t in(('pine','pine'),('oak','oak'),('birch','birch')):
    cv2.imwrite(O+f'b_{t}.jpg',cv2.resize(cv2.imread(A+f'lib/assets/bark/{s}_color_1k.jpg'),(512,512),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,82])
# touffes : herbe et lavande, brins dessines un a un
import cairocffi as cairo
def tuft(name,kind,W=512,H=512):
    s=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H);x=cairo.Context(s);r=np.random.default_rng(7);x.set_line_cap(1)
    N={'grass':230,'lav':120,'dry':190}[kind]
    for j in range(N):
        d=j/N;bx=W/2+r.normal()*W*.13;lean=(bx-W/2)/W*1.5+r.normal()*.22;ht=H*r.uniform(.35,.95)*(1-abs(lean)*.35);tx=np.clip(bx+lean*ht*.75,14,W-14);ty=H-ht;w=r.uniform(3,7);t=.45+.55*d
        if kind=='grass':c=np.array([.42,.52,.22])*r.uniform(.6,1.25)+(r.random()<.2)*np.array([.22,.12,.05])
        elif kind=='dry':c=np.array([.68,.58,.34])*r.uniform(.65,1.2)
        else:c=np.array([.40,.47,.36])*r.uniform(.7,1.1);w=2.6
        mx,my=bx+lean*ht*.18,H-ht*.55
        P=[(1-u)**2*np.array([bx,H])+2*u*(1-u)*np.array([mx,my])+u*u*np.array([tx,ty]) for u in np.linspace(0,1,13)]
        for q in range(12):
            u=q/12;k=t*(.4+.75*u);x.set_source_rgb(*np.clip(c*k,0,1)[[0,1,2]]);x.set_line_width(max(1.2,w*(1-u**1.6)));x.move_to(*P[q]);x.line_to(*P[q+1]);x.stroke()
        if kind=='lav':
            D=np.array(P[-1])-np.array(P[-3]);D/=np.linalg.norm(D);
            for m in range(15):
                p=np.array(P[-1])-D*(m*5.2-6);ww=5.5*np.sin((m+2)/17*np.pi)+2.5
                for sd in(-1,1):
                    cc=np.array([.44,.31,.66])*t*r.uniform(.65,1.35)+r.uniform(0,.05);x.set_source_rgb(*np.clip(cc,0,1));x.arc(p[0]+sd*ww*.6+r.normal(),p[1]+r.normal(),r.uniform(2.2,4.2),0,7);x.fill()
    a=np.frombuffer(bytes(s.get_data()),'uint8').reshape(H,W,4).astype('f4')/255;al=a[...,3];c=a[...,:3]/np.maximum(al,1e-3)[...,None];ix=edt(al<.5,return_distances=False,return_indices=True);cv2.imwrite(O+name,(np.dstack([c[ix[0],ix[1]],al])*255).astype('uint8'))
def tall(name,seed,cols,seeds,W=1024,H=1024):
    s=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H);x=cairo.Context(s);r=np.random.default_rng(seed);x.set_line_cap(1);N=300
    for j in range(N):
        d=j/N;bx=np.clip(W*(.5+.40*(2*r.random()-1)*r.random()**.35),40,W-40);ht=H*r.uniform(.25,.93)*(1-.30*abs(bx/W-.5)*2)*(.62+.38*d);lean=r.normal()*.20+(bx/W-.5)*.55;c=np.array(cols[r.integers(len(cols))])*r.uniform(.75,1.2)*(.55+.45*d);hd=r.random()<seeds and ht>H*.45;w=r.uniform(3.2,5.2) if hd else r.uniform(5,10)
        bend=lean*r.uniform(1.0,2.4);p=[];n_=16
        for u in np.linspace(0,1,n_):p.append((np.clip(bx+ht*(lean*.35*u+bend*.42*u**2.6),8,W-8),H-ht*(u-.10*abs(bend)*u**3)))
        for q in range(n_-1):
            u=q/(n_-1);k=.40+.75*u;x.set_source_rgb(*np.clip(c*k,0,1));x.set_line_width(max(2.0,w*(1-.55*u if hd else 1-u**2)));x.move_to(*p[q]);x.line_to(*p[q+1]);x.stroke()
        if hd:
            D=np.array(p[-1])-np.array(p[-4]);D/=np.linalg.norm(D)+1e-6;Pn=np.array([-D[1],D[0]]);L=r.uniform(70,150);sc=np.array(cols[0])*r.uniform(1.0,1.35)
            for m_ in range(46):
                u=m_/46;b0=np.array(p[-1])+D*(L*(.45-u));wd=(10+9*r.random())*np.sin(np.pi*(u*.9+.08));sd=r.choice([-1,1]);e_=b0+Pn*sd*wd+D*r.uniform(6,18);x.set_source_rgb(*np.clip(sc*r.uniform(.75,1.2),0,1));x.set_line_width(r.uniform(2.2,4.2));x.move_to(*b0);x.line_to(*e_);x.stroke()
    a=np.frombuffer(bytes(s.get_data()),'uint8').reshape(H,W,4).astype('f4')/255;al=a[...,3];c=a[...,:3]/np.maximum(al,1e-3)[...,None];ix=edt(al<.5,return_distances=False,return_indices=True);cv2.imwrite(O+name,(np.dstack([c[ix[0],ix[1]],al])*255).astype('uint8'))
tall('t_dry.png',3,[(.86,.70,.42),(.78,.60,.33),(.66,.52,.28),(.58,.54,.27)],.42);tall('t_grass.png',5,[(.50,.56,.24),(.42,.50,.19),(.62,.60,.30),(.36,.45,.17)],.16)
tuft('t_lav.png','lav')

# bois de facade : planches verticales, 2 m
X,Y=np.meshgrid(np.arange(n)/n,np.arange(n)/n);nb=11;ib=(X*nb).astype(int);u=(X*nb)%1;of=R.random(nb)[ib];gr=fbm(n,1.5,3,500,101,.06,1);kn=fbm(n,1.9,2,60,103,.35,1)
gx=np.clip(.5+.16*gr+.10*np.sin((X*nb*7+kn*1.2+of*40)*2*np.pi)*.5,0,1);j_=np.minimum(u,1-u)*(1/nb)*n;sh=np.clip(j_/5,0,1)
h=.8*sh**.6+.10*gx;c=col(np.clip(gx*.7+of*.35-.02,0,1),(0,(58,34,20)),(.5,(118,74,44)),(1,(166,116,76)));gy_=np.clip(fbm(n,1.4,1,40,104,.25,1)*.3+.25,0,.7)[...,None];c=c*(1-gy_)+gy_*c.mean(2,keepdims=True)*np.array([1.05,1.02,.98]);c*=(.25+.75*sh)[...,None];save('wood.jpg',c,85);save('wood_n.jpg',normal(gf(h,.8,mode='wrap'),7),85)
# lauzes / ardoises, 2 m
ny=14;iy=(Y*ny).astype(int);v_=(Y*ny)%1;wv=.02*fbm(n,1.6,2,40,105);offs=R.random(ny)[iy];nx=8;cx=(X+offs+wv*.6)%1*nx;ix=cx.astype(int);u=cx%1;r1=R.random((nx,ny))[ix%nx,iy];r2=R.normal(size=(nx,ny))[ix%nx,iy];ed=np.clip(np.minimum(np.minimum(u,1-u)/nx,(1-v_)/ny)*n/3.5,0,1);lip=v_+.10*(r1-.5)+wv*2
h=.9*v_*ed+.25*r1+.05*fbm(n,1.2,8,300,106);c=col(np.clip(.2+.6*r1+.10*fbm(n,1.2,3,300,107),0,1),(0,(62,64,68)),(.5,(104,106,108)),(1,(150,148,142)));c*=(.35+.65*ed)[...,None]*(1-.6*np.exp(-np.clip(v_,0,1)/.07))[...,None]*(1+.03*r2)[...,None];mo=np.clip(fbm(n,1.6,2,60,108)-.7,0,1)[...,None]*.65;c=c*(1-mo)+mo*np.array([.40,.39,.22]);save('slate.jpg',c,85);save('slate_n.jpg',normal(gf(h,.9,mode='wrap'),11),85)
# crepi taloche avec relief
pl=.05*fbm(n,1.2,20,500,111)+.05*fbm(n,1.8,2,60,112);c=np.array([.80,.72,.58])*(1+pl+.03*fbm(n,1.7,1,12,113))[...,None];save('plaster.jpg',c,85);save('plaster_n.jpg',normal(gf(pl,.8,mode='wrap'),16),82)
