"""Ciels HDR : hémisphère haut des panoramiques Poly Haven (CC0), codés en racine 2,6 sur 8 bits."""
import cv2,numpy as np,sys
from PIL import Image
D='/home/claude/hdri/t/examples/textures/equirectangular/';O='/home/claude/real/a/'
for f,o,cut in(('blouberg_sunrise_2_1k','sky_dawn',5),('quarry_01_1k','sky_clear',4)):
    a=cv2.imread(D+f+'.hdr',-1)[:,:,::-1].astype('f4');h,w=a.shape[:2];lu=a@[.3,.59,.11]
    b=cv2.GaussianBlur(np.minimum(lu,60),(0,0),6);iy,ix=np.unravel_index(b[:h//2].argmax(),(h//2,w));print(o,'soleil u',ix/w,'élévation',90-iy/h*180)
    if o=='sky_dawn':  # deux immeubles à effacer
        L=np.log(np.minimum(a,60)+1e-3);l0,l1=L.min(),L.max();g=((L-l0)/(l1-l0)*255).astype('u1');k=np.zeros((h,w),'u1')
        for u0,u1,e in((.170,.240,19),(.895,.965,14)):k[int(h/2-e/180*h):h//2+4,int(u0*w):int(u1*w)]=1
        g=cv2.inpaint(g,k,9,cv2.INPAINT_TELEA);f_=np.exp(g.astype('f4')/255*(l1-l0)+l0);r=cv2.GaussianBlur(k.astype('f4'),(0,0),1.5)[...,None];a=a*(1-r)+f_*r;a[k>0]=f_[k>0]
    s=a[:h//2].copy();n=int(cut/180*h);s[-n:]=s[-2*n:-n][::-1]  # l'horizon photographié (immeubles, arbres) est remplacé par le ciel juste au-dessus
    ho=s[-3*n:].copy();s[-3*n:]=cv2.GaussianBlur(np.hstack([ho]*3),(0,0),2.2)[:,w:2*w] if o=='sky_clear' else ho
    m=np.exp(np.log(np.minimum(s@np.array([.3,.59,.11],'f4'),8)+1e-4).mean());s/=m;s=np.clip(s,0,14)
    s=cv2.resize(np.hstack([s[:,-16:],s,s[:,:16]]),None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC)[:,32:-32];s=np.clip(s,0,14)
    e=(s/14)**(1/2.6)*255+np.random.default_rng(1).uniform(-.5,.5,s.shape);Image.fromarray(np.clip(np.round(e),0,255).astype('u1')).save(O+o+'.webp',quality=93,method=6)
    import os;print(os.path.getsize(O+o+'.webp'),'moyenne',s.reshape(-1,3).mean(0),'zénith',s[:40].reshape(-1,3).mean(0))
# Forme et modelé des nuages réels, séparés de la lumière : R = présence du nuage, G = éclairement local
a=cv2.imread(D+'blouberg_sunrise_2_1k.hdr',-1)[:,:,::-1].astype('f4');h,w=a.shape[:2];s=np.minimum(a[:h//2],60);n=int(5/180*h)
L=np.log(s+1e-3);l0,l1=L.min(),L.max();q=((L-l0)/(l1-l0)*255).astype('u1');k=np.zeros(q.shape[:2],'u1')
for u0,u1,e in((.170,.240,19),(.895,.965,14)):k[int(h/2-e/180*h):,int(u0*w):int(u1*w)]=1
f=np.exp(cv2.inpaint(q,k,9,cv2.INPAINT_TELEA).astype('f4')/255*(l1-l0)+l0);s[k>0]=f[k>0];s[-n:]=s[-2*n:-n][::-1]
s=cv2.resize(np.hstack([s[:,-32:],s,s[:,:32]]),None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC);s=np.maximum(s,1e-3);lu=np.log(s@np.array([.3,.59,.11],'f4'));wr=np.log(s[...,0]/s[...,2])
G=lambda x,r:cv2.GaussianBlur(x,(0,0),r)
lo=G(lu,60);wl=G(wr,150);y=(lu-lo)/np.sqrt(G((lu-lo)**2,90)+.004);c=(wr-wl)/np.sqrt(G((wr-wl)**2,150)+.002)
m=1/(1+np.exp(-(c*.9+y*.9-.15)*2.0));g=np.clip(.5+.24*y+.10*(lu-G(lu,6))/.05,0,1)
o=np.dstack([m,g,0*m])[:,64:-64];o=(np.clip(o,0,1)*255).astype('u1');Image.fromarray(o).save(O+'sky_cloud.webp',quality=90,method=6);print('nuages',os.path.getsize(O+'sky_cloud.webp'),o[...,0].mean())
