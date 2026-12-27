import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {Pass,FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {tr} from './text.js';
import {houses} from './houses.js';
import {clamp,mix,smooth,rng,hash,noise,makeTrack,ST,PRE} from './track.js';

/* Uniforms partagés par tous les matériaux : temps, soleil en repère caméra, brume */
export const NI={value:0};
export const U={uT:{value:0},uSunV:{value:new T.Vector3(0,1,0)},uFogC:{value:new T.Color},uFogS:{value:new T.Color},uFogD:{value:.001},uCam:{value:new T.Vector3},uLod:{value:80},uSunC:{value:new T.Color},uUpV:{value:new T.Vector3(0,1,0)},uMist:{value:new T.Vector2(0,0)},uWet:{value:0},
 tNoise:{value:null},tGrass:{value:null},tDirt:{value:null},tRock:{value:null},tRockN:{value:null},gA:{value:new T.Color},gB:{value:new T.Color},gD:{value:new T.Color},gR:{value:new T.Color},gF:{value:new T.Color},gH:{value:new T.Color},gSnow:{value:new T.Vector2(1e5,1)},tAsph:{value:null},tAsphN:{value:null},tWear:{value:null}};
const FOGP=`varying vec3 vFP;uniform vec3 uSunV,uFogC,uFogS,uSunC;uniform float uFogD,uT,uLod;uniform vec3 uUpV;uniform vec2 uMist;
vec3 aerial(vec3 c,vec3 p){float d=length(p),f=1.-exp(-pow(d*uFogD,1.12));float s=max(dot(p/max(d,.01),uSunV),0.);vec3 fc=mix(uFogC*mix(vec3(.66,.80,1.02),vec3(1.),smoothstep(-.5,.7,dot(p/max(d,.01),uSunV))),uFogS,pow(s,3.5)*.85);/* brume qui stagne dans le fond de la vallée */f=max(f,uMist.x*(1.-exp(-d*.0032))*smoothstep(6.,-95.,dot(p,uUpV)+uMist.y));return mix(c,fc,f);}`;
/* chaque matériau passe ici : brume commune + ses ajouts */
let pid=0;
export function P(m,o={}){const id='p'+(pid++);m.customProgramCacheKey=()=>id;m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,o.u||{});
 let v=s.vertexShader,f=s.fragmentShader;
 v='varying vec3 vFP;uniform float uT,uLod;uniform vec3 uCam;\n'+(o.vp||'')+'\n'+v.replace('#include <fog_vertex>','vFP=mvPosition.xyz;');
 for(const[a,b]of o.v||[])v=v.replace(a,b);
 f=FOGP+(o.fp||'')+'\n'+f.replace('#include <fog_fragment>','gl_FragColor.rgb=aerial(gl_FragColor.rgb,vFP);/* un pixel invalide ferait un trou noir dans les flous */if(!(dot(gl_FragColor.rgb,vec3(1.))<1e4&&dot(gl_FragColor.rgb,vec3(1.))>=0.))gl_FragColor.rgb=uFogC*.3;'+(o.mask?'gl_FragColor.a=0.;':''));
 for(const[a,b]of o.f||[])f=f.replace(a,b);
 s.vertexShader=v;s.fragmentShader=f};m.fog=false;return m}
/* les creux sombres d'une texture sont plus mats, les arêtes claires plus lisses */
const RGH=(k=.5)=>['#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor-(dot(diffuseColor.rgb,vec3(.3,.59,.11))-.28)*${k.toFixed(2)},.22,1.);`];
const std=o=>new T.MeshStandardMaterial({roughness:.85,metalness:0,...o});

/* sol : herbe, terre, roche selon la pente, forêt et neige au loin */
const GROUND=`uniform sampler2D tNoise,tGrass,tDirt,tRock,tRockN;uniform vec3 gA,gB,gD,gR,gF,gH;uniform vec2 gSnow;
vec3 ground(vec3 w,vec3 n,float dist,out float ro,out vec3 bump){
 vec3 z1=texture2D(tNoise,w.xz*.0061).rgb,z2=texture2D(tNoise,w.xz*.041+.3).rgb,z3=texture2D(tNoise,w.zx*.0013+.7).rgb;
 float far=smoothstep(30.,160.,dist);
 vec3 g=mix(texture2D(tGrass,w.xz*.43).rgb,texture2D(tGrass,w.zx*.071).rgb,.35+.45*far)*2.4;
 vec3 d=mix(texture2D(tDirt,w.xz*.37).rgb,texture2D(tDirt,w.zx*.063).rgb,.3+.5*far)*2.4;
 vec3 z4=texture2D(tNoise,w.xz*.0137+.11).rgb;float m=smoothstep(.50,.72,z1.r*.7+z2.r*.45);vec3 c=g*mix(gA,gB,smoothstep(.34,.66,z2.r*.45+z4.r*.6));c*=.72+.62*z4.g*mix(1.,z2.g*1.6,.5);c=mix(c,gH*(.45+1.1*z2.b)*(.6+.9*g.r),smoothstep(.56,.70,z4.r*.55+z2.r*.5)*.70*(1.-.6*far));c=mix(c,d*gD,m*.55);
 float st=1.-n.y,rk=smoothstep(.235,.33,st+(z2.g-.5)*.16+(z1.r-.5)*.10);vec3 r=vec3(0.);bump=vec3(0.);ro=.96;
 /* roche projetée selon les trois axes : plus d'étirement sur les pentes */if(rk>.01){vec3 tw=pow(abs(n),vec3(3.));tw/=tw.x+tw.y+tw.z;float lf=.35+.4*far;
  if(tw.x>.02){r+=tw.x*mix(texture2D(tRock,w.zy*.10).rgb,texture2D(tRock,w.zy*.021).rgb,lf);vec2 q=texture2D(tRockN,w.zy*.10).xy*2.-1.;bump+=tw.x*vec3(0.,q.y,q.x);}
  if(tw.y>.02){r+=tw.y*mix(texture2D(tRock,w.xz*.10).rgb,texture2D(tRock,w.xz*.021).rgb,lf);vec2 q=texture2D(tRockN,w.xz*.10).xy*2.-1.;bump+=tw.y*vec3(q.x,0.,q.y);}
  if(tw.z>.02){r+=tw.z*mix(texture2D(tRock,w.xy*.10).rgb,texture2D(tRock,w.xy*.021).rgb,lf);vec2 q=texture2D(tRockN,w.xy*.10).xy*2.-1.;bump+=tw.z*vec3(q.x,q.y,0.);}
  r*=gR;bump*=rk*1.1*(1.-far*.6);}
 bump.xz+=(vec2(texture2D(tDirt,w.xz*.37+.004).r-texture2D(tDirt,w.xz*.37).r,texture2D(tDirt,w.xz*.37+vec2(0.,.004)).g-texture2D(tDirt,w.xz*.37).g))*.9*(1.-far)*(1.-rk);
 /* relief fin des versants, invisible dans la géométrie */{float a=texture2D(tNoise,w.xz*.0047).r+.45*texture2D(tNoise,w.xz*.019).g,b=texture2D(tNoise,w.xz*.0047+vec2(.004,0.)).r+.45*texture2D(tNoise,w.xz*.019+vec2(.004,0.)).g,q=texture2D(tNoise,w.xz*.0047+vec2(0.,.004)).r+.45*texture2D(tNoise,w.xz*.019+vec2(0.,.004)).g;bump.xz+=vec2(a-b,a-q)*(2.+9.*smoothstep(120.,700.,dist))*(.35+st*2.);}
 float fo=smoothstep(900.,1500.,dist)*smoothstep(.40,.56,z3.r*.65+z1.g*.45)*(1.-smoothstep(.3,.45,st));c=mix(c,gF*(.55+.9*texture2D(tNoise,w.xz*.021).b),fo*.9);
 c=mix(c,r,rk);float sn=smoothstep(gSnow.x,gSnow.x+gSnow.y,w.y+(z1.r-.5)*90.)*(1.-smoothstep(.34,.5,st));c=mix(c,vec3(.80,.84,.90),sn);ro=mix(ro,.7,sn);
 return c;}`;
const WPV=[['#include <fog_pars_vertex>','varying vec3 vW,vWN;'],['#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);']];
const BUMP='#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(normalize(wn+wb),0.)).xyz);';
const mGround=P(std({}),{vp:'',v:WPV,fp:'varying vec3 vW,vWN;'+GROUND,f:[['#include <map_fragment>','float gro;vec3 wb;vec3 wn=normalize(vWN);diffuseColor.rgb=ground(vW,wn,length(vFP),gro,wb)*vColor.r*mix(1.,.36+.64*vColor.g,smoothstep(uLod*.70,uLod*1.05,length(vFP)));'],['#include <color_fragment>',''],['#include <roughnessmap_fragment>','float roughnessFactor=gro;'],['#include <normal_fragment_maps>',BUMP]]});mGround.vertexColors=true;
const mRoad=P(std({}),{v:[...WPV,['#include <uv_vertex>','vRd=rd;'],],vp:'attribute vec2 rd;varying vec2 vRd;',fp:'varying vec3 vW,vWN;varying vec2 vRd;uniform sampler2D tAsph,tAsphN,tWear;uniform float uWet;'+GROUND,f:[['#include <map_fragment>',`
 float gro;vec3 wb,wn=normalize(vWN);float D=length(vFP),ad=abs(vRd.x);vec3 gc=ground(vW,wn,D,gro,wb);
 vec3 nz=texture2D(tNoise,vW.xz*.11).rgb,nf=texture2D(tNoise,vW.xz*.9).rgb;vec2 au=vRd/2.5;
 vec3 a=mix(texture2D(tAsph,au).rgb,texture2D(tAsph,au.yx*.31+.2).rgb,.35);vec4 we=texture2D(tWear,vec2(vRd.x/12.6+.5,vRd.y/31.));vec4 we2=texture2D(tWear,vec2(vRd.x/12.6+.3,vRd.y/47.+.4));
 a*=vec3(1.02,1.10,1.20)*(.80+.42*we.b)*(1.-.30*we.g)*(1.-.75*we.r*(1.-smoothstep(25.,80.,D)))*(1.-.5*we2.r*(1.-smoothstep(25.,70.,D)));
 a*=1.-.17*exp(-pow((abs(ad-2.6)-.78)/.30,2.));a=mix(a,a*vec3(1.10,1.04,.95),smoothstep(3.6,5.4,ad));
 float e=ad+(nz.r-.5)*.55+(nf.r-.5)*.22;
 float aw=fwidth(vRd.x)*.8+.004,sw=fwidth(vRd.y)*.8+.01;
 float L1=(1.-smoothstep(.055-aw,.055+aw,ad)),k1=fract(vRd.y/9.)*9.;L1*=smoothstep(0.,sw,k1)*(1.-smoothstep(3.-sw,3.,k1));
 float L2=1.-smoothstep(.06-aw,.06+aw,abs(ad-4.95)),k2=fract(vRd.y/6.5)*6.5;L2*=smoothstep(0.,sw,k2)*(1.-smoothstep(3.-sw,3.,k2));
 float pt=max(L1,L2)*(.72+.28*smoothstep(.30,.52,nf.g*.6+we.b*.5))*(1.-.7*we.r);a=mix(a,vec3(.60,.59,.55)*(.8+.3*nf.b),pt);
 vec3 gv=texture2D(tDirt,vW.xz*.61).rgb*2.3*mix(gD,vec3(.30,.27,.23),.6);float v1=smoothstep(5.30,5.52,e),v2=smoothstep(6.0,6.9,e);
 vec3 rc=mix(mix(a,gv,v1),gc,v2);float pn=we.b*.40+nz.r*.38+nz.g*.22+.05*exp(-pow((abs(ad-2.6)-.78)/.34,2.)),wt=smoothstep(.60-.20*uWet,.70-.13*uWet,pn)*step(.01,uWet)*(1.-v1),dp=step(.01,uWet)*smoothstep(.55-.20*uWet,.68-.18*uWet,pn)*(1.-v2);rc*=(1.-.42*dp)*(1.-.30*wt);diffuseColor.rgb=rc*mix(1.,vColor.r,v2)*mix(1.,.36+.64*vColor.g,smoothstep(uLod*.70,uLod*1.05,D));float rr=mix(mix(mix(.74-.16*pt-.10*we.g-.10*exp(-pow((abs(ad-2.6)-.78)/.34,2.)),.05,wt),.97,v1),gro,v2);rr=mix(rr,min(rr,.55),dp*(1.-wt)*(1.-v1));float rfl=(wt*.97+dp*(1.-wt)*.22)*(1.-v1)*(1.-.5*pt);
 vec3 an=(texture2D(tAsphN,au).xyz*2.-1.)*(1.-smoothstep(12.,45.,D))*.55*(1.-v1)*(1.-.6*pt)*(1.-.93*wt);`],['#include <aomap_fragment>','/* le soleil rasant ne doit pas blanchir la route */reflectedLight.directSpecular=min(reflectedLight.directSpecular*mix(.42,.8,wt),vec3(3.));\n#include <aomap_fragment>'],['#include <dithering_fragment>','gl_FragColor.a=1.+rfl;'],['#include <color_fragment>',''],['#include <roughnessmap_fragment>','float roughnessFactor=rr;'],['#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(normalize(wn+vec3(an.x,0.,-an.y)+wb*v1),0.)).xyz);']]});mRoad.vertexColors=true;

/* feuillage : normales sphériques non retournées, lumière qui traverse les feuilles */
const LEAF=[['#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);'],['#include <emissivemap_fragment>','float bk=pow(max(dot(normalize(vFP),uSunV),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*uSunC*(.02+.065*bk);'],['#include <aomap_fragment>','reflectedLight.directSpecular*=.08;reflectedLight.indirectSpecular*=.3;\n#include <aomap_fragment>']];
const SWAY=`#include <begin_vertex>\nvec3 ip=instanceMatrix[3].xyz;float wv=sin(uT*1.4+ip.x*.3+transformed.y*5.)*.5+sin(uT*3.1+ip.z+transformed.x*14.)*.25;transformed.x+=wv*.006*transformed.y;transformed.z+=wv*.004*transformed.y;`;
const mLeaf=(t,al=.42)=>P(std({map:t,alphaTest:al,side:T.DoubleSide,vertexColors:true,roughness:.75,envMapIntensity:.75,alphaToCoverage:true}),{v:[['#include <begin_vertex>',SWAY]],f:LEAF});
const mBill=t=>P(std({map:t,alphaTest:.33,roughness:.9,envMapIntensity:.75,alphaToCoverage:true}),{v:[['#include <beginnormal_vertex>',`vec3 ip=instanceMatrix[3].xyz;vec3 tc=vec3(uCam.x-ip.x,0.,uCam.z-ip.z);float cd=length(tc);tc/=cd;vec3 rt=vec3(tc.z,0.,-tc.x);vec3 objectNormal=normalize(rt*position.x*2.6+tc*.75+vec3(0.,(position.y-.35)*1.1+.2,0.));`],['#include <begin_vertex>','vec3 transformed=(rt*position.x+vec3(0.,position.y,0.))*step(uLod,cd);']],f:LEAF});
/* brins fins : l'opacité est renforcée au loin puis lissée sur un pixel, sinon l'herbe disparaît ou scintille */
const FINE=['#include <alphatest_fragment>','{vec2 ts=vec2(textureSize(map,0)),dx=dFdx(vMapUv*ts),dy=dFdy(vMapUv*ts);float ml=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));float a=diffuseColor.a*(1.+ml*.20);a=(a-alphaTest)/max(fwidth(a),1e-3)+.5;if(a<.04)discard;diffuseColor.a=clamp(a,0.,1.);}'];
const GLOW=['#include <emissivemap_fragment>','float bk=pow(max(dot(normalize(vFP),uSunV),0.),2.2),gh=smoothstep(.05,.75,vMapUv.y);diffuseColor.rgb*=mix(.38,1.05,gh);totalEmissiveRadiance+=diffuseColor.rgb*uSunC*(.012+.10*bk)*gh;'];
const FARTUFT=`#include <begin_vertex>\nvec3 ip=instanceMatrix[3].xyz;float cd=distance(ip.xz,uCam.xz);transformed*=smoothstep(uLod*.55,uLod*.78,cd)*(1.-smoothstep(120.,225.,cd));`;
const TUFT=`#include <begin_vertex>\nvec3 ip=instanceMatrix[3].xyz;float cd=distance(ip.xz,uCam.xz);transformed*=1.-smoothstep(uLod*.62,uLod*.80,cd);float wv=sin(uT*2.1+ip.x*.6+ip.z*.4)+.5*sin(uT*4.3+ip.z*1.7);transformed.x+=wv*.05*uv.y*uv.y;transformed.z+=wv*.03*uv.y*uv.y;`;

/* ---- Chaîne de rendu d'une image ----
   scène HDR décalée d'une fraction de pixel -> vélocité des objets mobiles -> occlusion, ombres de contact, rayons -> réflexions
   -> assemblage -> anticrénelage temporel -> flou de mouvement ou de profondeur -> bloom -> exposition, courbe cinéma, étalonnage.
   Canal alpha de la scène : 0 = skateur (toujours net), 1 = décor, 1 à 2 = surface qui réfléchit. */
const VS='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const COM=`varying vec2 v;uniform sampler2D tD,tV;uniform mat4 uPI,uP,uPn,uRP;uniform vec2 px;uniform vec3 sun,sc,uSunV,uUpV;uniform float on,foc,dof,asp,sh,uT,fr;
 /* lecture calée au centre du pixel : à cheval sur deux, l'arrondi faisait des bandes */vec3 vp(vec2 u){u=(floor(u/px+.25)+.5)*px;vec4 p=uPI*vec4(vec3(u,textureLod(tD,u,0.).r)*2.-1.,1.);return p.xyz/p.w;}
 float ign(vec2 p){return fract(52.9829189*fract(dot(p+fr*5.588238,vec2(.06711056,.00583715))));}
 vec2 pj(vec3 p){vec4 q=uP*vec4(p,1.);return q.xy/q.w*.5+.5;}
 /* vitesse à l'écran : objet mobile s'il y en a un ici, sinon mouvement de la caméra */
 vec2 velo(vec2 u,vec3 P){vec4 o=textureLod(tV,u,0.);if(o.a>.5&&abs(o.z+P.z)<.12-P.z*.03)return o.xy;vec4 a=uPn*vec4(P,1.),b=uRP*vec4(P,1.);return b.w>.05?(a.xy/a.w-b.xy/b.w)*.5:vec2(0.);}
`;
/* niveau de détail choisi juste avant chaque dessin : complet de près, allégé au loin, dans les ombres et pour la vitesse */
const lv=new T.Vector3,range=(g,lo)=>{const L=g.userData.lod;lo?g.setDrawRange(L[0],L[1]):g.setDrawRange(0,L[0])};
export function lod(o,far){const g=o.geometry;if(!g.userData.lod)return o;o.onBeforeRender=(r,s,k,q,m)=>{let d;if(o.isInstancedMesh){const b=o.boundingSphere;d=b?b.center.distanceTo(cam.position)-b.radius:0}else d=lv.setFromMatrixPosition(o.matrixWorld).distanceTo(cam.position);range(g,d>far)};o.onBeforeShadow=()=>range(g,true);return o}
const dynamic=[];/* objets qui ont leur propre mouvement : skateurs, planches, voitures */
let velM;
export function moving(o){dynamic.push(o);o.traverse(c=>{if(c.isMesh){c.layers.enable(1);const f=c.onBeforeRender;c.onBeforeRender=(r,s,k,q,m,z)=>{if(m===velM){m.uniforms.pm.value.copy(c.userData.pm||c.matrixWorld);m.uniforms.uTk.value=c.userData.tk?c.userData.tk.value:0;m.uniformsNeedUpdate=true}f?.call(c,r,s,k,q,m,z)}}});return o}
class Shot extends Pass{constructor(q){super();this.q=q;const HF={type:T.HalfFloatType,depthBuffer:false},RT=(o=HF)=>new T.WebGLRenderTarget(4,4,o);
  this.rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:q.msaa});this.rt.depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);
  this.half=RT({depthBuffer:false});this.vel=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter});this.ref=RT();this.mid=RT();this.hist=[RT(),RT()];this.lum=[RT(),RT()];
  this.n=0;this.pv=new T.Matrix4;this.pc=new T.Vector3(1e9,0,0);this.dt=.016;this.mb=0;this.cut=true;
  const V=x=>({value:x}),u=this.u={tD:V(this.rt.depthTexture),tC:V(this.rt.texture),tH:V(this.half.texture),tV:V(this.vel.texture),tR:V(this.ref.texture),tM:V(null),tP:V(null),tL:V(null),uPI:V(new T.Matrix4),uP:V(new T.Matrix4),uPn:V(new T.Matrix4),uRP:V(new T.Matrix4),px:V(new T.Vector2),sun:V(new T.Vector3),sc:V(new T.Color),on:V(q.ao),foc:V(5),dof:V(0),asp:V(1),sh:V(0),uT:U.uT,fr:V(0),uSunV:U.uSunV,uUpV:U.uUpV,uFogC:U.uFogC,cut:V(1),cs:V(1),ref:V(q.ssr),ad:V(0)};
  const Q=f=>new FullScreenQuad(new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,vertexShader:VS,fragmentShader:COM+f}));
  velM??=new T.ShaderMaterial({uniforms:{pm:V(new T.Matrix4),uTk:V(0),uPn:u.uPn,uPV:V(new T.Matrix4)},vertexShader:`#include <common>
   #include <skinning_pars_vertex>
   attribute vec3 tkP;uniform float uTk;uniform mat4 pm,uPn,uPV;varying vec4 a,b;void main(){vec3 transformed=position+tkP*uTk;
   #include <skinbase_vertex>
   #include <skinning_vertex>
   vec4 p=modelViewMatrix*vec4(transformed,1.);gl_Position=projectionMatrix*p;a=uPn*p;b=uPV*pm*vec4(transformed,1.);}`,fragmentShader:'varying vec4 a,b;void main(){gl_FragColor=vec4(clamp((a.xy/a.w-b.xy/b.w)*.5,-.25,.25),a.w,1.);}'});velM.uniforms.uPn=u.uPn;
  /* occlusion ambiante, rayons de soleil, ombres de contact */
  this.qA=Q(`void main(){float d0=texture2D(tD,v).r;vec3 p=vp(v);float j=ign(gl_FragCoord.xy),o=0.,k=0.;if(d0<1.&&-p.z<140.){vec3 a=vp(v+vec2(px.x,0.))-p,a2=p-vp(v-vec2(px.x,0.)),b=vp(v+vec2(0.,px.y))-p,b2=p-vp(v-vec2(0.,px.y));if(abs(a2.z)<abs(a.z))a=a2;if(abs(b2.z)<abs(b.z))b=b2;vec3 n=normalize(cross(a,b));
     /* deux échelles : contact des pieds et des roues, puis masses */for(int i=0;i<12;i++){float f=(float(i)+j)/12.,an=f*23.+j*6.283,R=(i%2==0?.22:1.25)*(1.-p.z*.012);vec2 e=vec2(cos(an),sin(an))*sqrt(f)*R*vec2(uP[0][0],uP[1][1])*.5/-p.z;e=clamp(e,-.12,.12);vec3 s=vp(v+e)-p;float l=length(s);o+=max(dot(n,s)/l-.12,0.)*(1.-smoothstep(R*.6,R*1.5,l));}o=clamp(1.-o/12.*2.7,0.,1.);o=mix(o,1.,smoothstep(80.,140.,-p.z));
     /* ombre de contact : on marche vers le soleil dans la profondeur, là où l'ombre portée manque de finesse */if(-p.z<60.&&dot(n,uSunV)>.02){float L=.42-p.z*.030;vec3 q0=p+n*(.006-p.z*.0016);for(int i=0;i<12;i++){float t=(float(i)+j)/12.;vec3 q=q0+uSunV*L*t*t;vec2 w=pj(q);if(w.x<0.||w.x>1.||w.y<0.||w.y>1.)break;float h=vp(w).z-q.z;if(h>.012-q.z*.0015&&h<.10+L*.5){k=1.-t*t*.6;break;}}k*=1.-smoothstep(35.,60.,-p.z);}}else o=1.;
    float g=0.;if(sun.z>0.){vec2 dv=(sun.xy-v)/22.;vec2 u=v+dv*j;float w=1.;for(int i=0;i<22;i++){if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec2 q=(u-sun.xy)*vec2(asp,1.);g+=step(.99999,texture2D(tD,u).r)*w*exp(-dot(q,q)*7.);}u+=dv;w*=.96;}g/=14.6;}
    gl_FragColor=vec4(o,g,k,1.);}`);
  /* réflexions : le rayon réfléchi est suivi dans l'image ; ce qu'il ne trouve pas vient de la sonde d'environnement du matériau */
  this.qR=Q(`uniform sampler2D tC,tNoise;void main(){vec4 c0=texture2D(tC,v);float k=c0.a-1.;gl_FragColor=vec4(0.);if(k<.03)return;vec3 p=vp(v);float j=ign(gl_FragCoord.xy);
    vec2 g=px*3.;vec3 a=vp(v+vec2(g.x,0.))-p,a2=p-vp(v-vec2(g.x,0.)),b=vp(v+vec2(0.,g.y))-p,b2=p-vp(v-vec2(0.,g.y));if(abs(a2.z)<abs(a.z))a=a2;if(abs(b2.z)<abs(b.z))b=b2;vec3 n=normalize(cross(a,b));if(dot(n,uUpV)<.9)n=uUpV;p+=n*(.015-p.z*.004);
    vec3 V0=normalize(p);float ro=(1.-k);vec3 rj=vec3(ign(gl_FragCoord.yx+17.),j,ign(gl_FragCoord.xy+41.))-.5;vec3 ng=n;n=normalize(n+rj*(.006+.10*ro*ro));vec3 r=reflect(V0,n);float up=dot(r,ng);if(up<.02)r=normalize(r+ng*(.04-up));float cs=clamp(-dot(V0,n),0.,1.),F=.025+.975*pow(1.-cs,5.);
    float t=.12,dt=.16;vec3 q;bool hit=false;for(int i=0;i<30;i++){t+=dt*(.6+.8*j);q=p+r*t;vec2 w=pj(q);if(w.x<0.||w.x>1.||w.y<0.||w.y>1.||q.z>-.1)break;float h=vp(w).z-q.z;if(h>.01-q.z*.002){if(h<dt*1.6+.25){hit=true;break;}}dt*=1.17;}
    if(hit){vec3 lo=p+r*(t-dt),hi=q;for(int i=0;i<5;i++){vec3 md=(lo+hi)*.5;if(vp(pj(md)).z-md.z>0.)hi=md;else lo=md;}vec2 w=pj(hi);vec4 h=textureLod(tC,w,0.);vec2 e=smoothstep(vec2(0.),vec2(.08,.06),min(w,1.-w));gl_FragColor=vec4(min(h.rgb,vec3(7.)),e.x*e.y*F*smoothstep(.03,.35,k));}
    }`);
  /* assemblage */
  this.qC=Q(`uniform sampler2D tC,tH,tR;uniform float cs,ref;void main(){vec4 c=texture2D(tC,v);float z=-vp(v).z,o=0.,k=0.,W=0.;for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){vec2 u=v+(vec2(x,y)-.5)*px*2.;float zz=-vp(u).z,w=exp(-abs(zz-z)/(z*.04+.03));vec4 h=texture2D(tH,u);o+=h.r*w;k+=h.b*w;W+=w;}o=(o+2e-3)/(W+2e-3);k/=W+2e-3;
    float l=dot(c.rgb,vec3(.3,.59,.11));o=mix(o,1.,smoothstep(1.2,4.,l));c.rgb*=mix(vec3(o),pow(vec3(o),vec3(.82,.94,1.)),.85)*(1.-k*cs*mix(vec3(.50,.47,.42),vec3(.2),smoothstep(1.5,5.,l)));
    if(ref>.5&&c.a>1.03){vec4 r=vec4(0.);for(int i=0;i<5;i++){vec2 e=i==0?vec2(0.):vec2(i==1?1.:i==2?-1.:0.,i==3?1.:i==4?-1.:0.);vec4 t=texture2D(tR,v+e*px*2.2);r+=vec4(t.rgb*t.a,t.a);}r/=5.;c.rgb=c.rgb*(1.-r.a)+r.rgb;}
    gl_FragColor=c;}`);
  /* anticrénelage temporel : l'historique suit la vélocité, borné par le voisinage pour éviter les traînées */
  this.qT=Q(`uniform sampler2D tM,tP;uniform float cut;vec3 yc(vec3 c){c/=1.+max(c.r,max(c.g,c.b));return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,c.g-.5*(c.r+c.b));}vec3 cy(vec3 y){float t=y.x-y.z*.5,g=y.z+t,b=t-y.y*.5,r=b+y.y;vec3 c=max(vec3(r,g,b),0.);return c/max(1.-max(c.r,max(c.g,c.b)),2e-3);}
    void main(){vec4 c=texture2D(tM,v);if(cut>.5){gl_FragColor=c;return;}vec3 m=vec3(0.),m2=m,y0=yc(c.rgb);float zb=1.;vec2 ub=v;float am=c.a,aM=c.a;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 u=v+vec2(x,y)*px;vec4 t=texture2D(tM,u);vec3 q=yc(t.rgb);m+=q;m2+=q*q;am=min(am,t.a);aM=max(aM,t.a);float d=texture2D(tD,u).r;if(d<zb){zb=d;ub=u;}}
     m/=9.;vec3 sg=sqrt(max(m2/9.-m*m,0.));vec2 vl=velo(ub,vp(ub)),u=v-vl;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){gl_FragColor=c;return;}
     /* lecture bicubique de l'historique : reste net en mouvement */vec2 sz=1./px,sp=u*sz,t1=floor(sp-.5)+.5,f=sp-t1,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2,t0=(t1-1.)*px,t3=(t1+2.)*px,t12=(t1+w2/w12)*px;
     vec4 h=texture2D(tP,vec2(t12.x,t0.y))*w12.x*w0.y+texture2D(tP,vec2(t0.x,t12.y))*w0.x*w12.y+texture2D(tP,t12)*w12.x*w12.y+texture2D(tP,vec2(t3.x,t12.y))*w3.x*w12.y+texture2D(tP,vec2(t12.x,t3.y))*w12.x*w3.y;h/=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
     vec3 hy=yc(max(h.rgb,0.)),lo=m-sg*1.15,hi=m+sg*1.15;hy=clamp(hy,lo,hi);float mv=length(vl*sz),k=mix(.09,.22,smoothstep(1.,24.,mv));k=mix(k,.24,1.-clamp(am,0.,1.));vec3 r=cy(mix(hy,y0,k));if(!(dot(r,vec3(1.))<1e4))r=c.rgb;gl_FragColor=vec4(r,mix(clamp(h.a,am,aM),c.a,k));}`);
  this.qM=Q(`uniform sampler2D tM,tH;
   float coc(float z){float c=(z-foc)/z;return clamp(sign(c)*max(abs(c)-.24,0.)*1.5,-1.,1.);}
   void main(){vec4 c=texture2D(tM,v);vec3 P=vp(v);float z=-P.z,j=ign(gl_FragCoord.xy);
    if(dof>.01){float r=abs(coc(z)),mx=dof*.0125,W=1.;j*=6.283;vec3 s=c.rgb;for(int i=1;i<34;i++){float f=sqrt(float(i)/34.),an=float(i)*2.39996+j;vec2 u=v+vec2(cos(an)/asp,sin(an))*f*mx;float zz=-vp(u).z,rr=abs(coc(zz));float w=smoothstep(f-.12,f+.02,zz<z-.3?rr:min(rr,r+.02));vec3 t=min(texture2D(tM,u).rgb,vec3(9.));if(t.r>=0.&&t.g>=0.&&t.b>=0.){s+=t*w;W+=w;}}c.rgb=s/W;}
    else if(sh>.001&&c.a>.04){vec2 vel=velo(v,P)*sh;float l=length(vel*vec2(asp,1.));vel*=min(1.,.085/max(l,1e-5));if(l>px.y*.7){float w0=.5*smoothstep(.6,1.,c.a)+1e-3;vec3 s=c.rgb*w0;float W=w0;for(int i=0;i<14;i++){vec2 u=v+vel*((float(i)+j)/14.-.5);if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)continue;vec4 t=texture2D(tM,u);/* ce qui est nettement devant et immobile à l'écran ne bave pas */float w=smoothstep(.45,.95,t.a);if(t.r>=0.&&t.g>=0.&&t.b>=0.){s+=min(t.rgb,vec3(14.))*w;W+=w;}}c.rgb=mix(c.rgb,s/W,clamp(c.a,0.,1.));}}
    if(on>.5){float g=0.;for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++)g+=texture2D(tH,v+(vec2(x,y)-.5)*px*2.).g;g/=16.;c.rgb+=sc*g*g*g*1.5;
     /* reflets d'objectif, discrets */if(sun.z>0.){float vis=texture2D(tH,clamp(sun.xy,.01,.99)).g*step(0.,sun.x)*step(sun.x,1.)*step(0.,sun.y)*step(sun.y,1.);vec2 q=v-.5,s=sun.xy-.5;vec2 A=vec2(asp,1.);c.rgb+=sc*vis*(.020*smoothstep(.075,.0,abs(length((q+s*.55)*A)-.09))*vec3(.5,.9,1.)+.030*smoothstep(.055,.02,length((q+s*.28)*A))*vec3(1.,.6,.3)+.05*exp(-abs(v.y-sun.y)*150.)*exp(-abs(v.x-sun.x)*4.5)*vec3(.6,.8,1.));}}
    gl_FragColor=vec4(c.rgb,1.);}`);
  /* luminance moyenne de l'image, lissée dans le temps : sert à l'exposition automatique */
  this.qL=Q(`uniform sampler2D tM,tL;uniform float ad;void main(){float s=0.,W=0.;for(int y=0;y<8;y++)for(int x=0;x<6;x++){vec2 u=(vec2(x,y)+.5)/vec2(6.,8.);float w=1.2-length(u-.5);s+=log(clamp(dot(texture2D(tM,u).rgb,vec3(.3,.59,.11)),.003,6.))*w;W+=w;}gl_FragColor=vec4(mix(s/W,texture2D(tL,vec2(.5)).r,ad));}`)}
 setSize(w,h){this.w=w;this.h=h;for(const k of['rt','mid'])this[k].setSize(w,h);this.hist.forEach(t=>t.setSize(w,h));for(const k of['half','vel','ref'])this[k].setSize(w>>1,h>>1);this.lum.forEach(t=>t.setSize(1,1));this.u.px.value.set(1/w,1/h);this.u.asp.value=w/h;this.cut=true}
 render(r,wb){const u=this.u,q=this.q,P=cam.projectionMatrix,e=P.elements,n=++this.n,e8=e[8],e9=e[9];
  const mv=this.pc.distanceTo(cam.position);if(mv>4)this.cut=true;u.uPn.value.copy(P);u.fr.value=q.taa?n%16:0;
  /* décalage d'une fraction de pixel (suite de Halton) */if(q.taa){const H=(i,b)=>{let f=1,x=0;for(;i;i=i/b|0){f/=b;x+=f*(i%b)}return x-.5},i=n%8+1;e[8]+=H(i,2)*2/this.w;e[9]+=H(i,3)*2/this.h;cam.projectionMatrixInverse.copy(P).invert()}
  r.setRenderTarget(this.rt);r.clear();r.render(scene,cam);u.uPI.value.copy(cam.projectionMatrixInverse);u.uP.value.copy(P);u.uRP.value.copy(this.pv).multiply(cam.matrixWorld);
  velM.uniforms.uPV.value.copy(this.pv);{const sa=r.shadowMap.autoUpdate,cl=r.getClearAlpha();r.shadowMap.autoUpdate=false;scene.overrideMaterial=velM;cam.layers.set(1);r.setRenderTarget(this.vel);r.setClearAlpha(0);r.clear();r.render(scene,cam);r.setClearAlpha(cl);cam.layers.set(0);scene.overrideMaterial=null;r.shadowMap.autoUpdate=sa;for(const o of dynamic)o.traverse(c=>{if(c.isMesh)(c.userData.pm??=new T.Matrix4).copy(c.matrixWorld)})}
  /* obturateur : 1/66 s, quelle que soit la cadence ; rien après une coupe de caméra */u.sh.value=this.cut?0:this.mb*Math.min(3,.015/Math.max(this.dt,.002));u.cut.value=this.cut?1:0;this.pc.copy(cam.position);this.pv.copy(u.uPn.value).multiply(cam.matrixWorldInverse);
  const s=u.sun.value.copy(U.uSunV.value).multiplyScalar(1000),b=s.z<0;s.applyMatrix4(P);s.set(s.x*.5+.5,s.y*.5+.5,b&&Math.abs(s.x)<2.2&&Math.abs(s.y)<2.2?1:0);
  const go=(p,t)=>{r.setRenderTarget(t);p.render(r)};u.tM.value=this.rt.texture;
  if(q.ao){go(this.qA,this.half);if(q.ssr&&U.uWet.value>0)go(this.qR,this.ref);u.ref.value=q.ssr&&U.uWet.value>0?1:0;go(this.qC,this.mid);u.tM.value=this.mid.texture}
  if(q.taa){const[a,b]=this.hist;u.tP.value=b.texture;go(this.qT,a);u.tM.value=a.texture;this.hist.reverse()}
  {const[a,b]=this.lum;u.tL.value=b.texture;u.ad.value=this.cut?0:Math.exp(-this.dt*1.6);go(this.qL,a);this.lum.reverse();fin.uniforms.tL.value=a.texture}
  go(this.qM,this.renderToScreen?null:wb);if(q.taa){e[8]=e8;e[9]=e9;cam.projectionMatrixInverse.copy(P).invert()}this.cut=false}
 dispose(){this.rt.depthTexture.dispose();for(const k of['rt','half','vel','ref','mid','qA','qR','qC','qT','qM','qL'])this[k].dispose();for(const t of[...this.hist,...this.lum])t.dispose()}}
export const focus=(d,k)=>{if(shot){shot.u.foc.value=d;shot.u.dof.value+=(k-shot.u.dof.value)*.12}};
export const focusNow=(d,k)=>{if(shot){shot.u.foc.value=d;shot.u.dof.value=k}};

/* ---- moteur ---- */
export const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.2,12000);
let shot,ren,comp,bloom,fin,tier,tex={},GM={},J={},TR={},pm,skyScene,sky,sun,lamp,spots=[],world,trk,R,chunks=[],list=[],hiAt=-1e9,houseM,wallM;
export const gfx={get tier(){return tier},get ratio(){return ratio},get ren(){return ren}};
const TIERS={haute:{ratio:1.5,lod:60,shadow:4096,fur:16,grass:1,msaa:4,box:46,ao:1,ssr:1,taa:1,probes:6},legere:{ratio:1.35,lod:42,shadow:2048,fur:5,grass:.6,msaa:2,box:32,ao:1,ssr:1,taa:1,probes:3}};
let ratio=1;
export function fit(){const w=innerWidth,h=innerHeight;ren.setPixelRatio(ratio);ren.setSize(w,h,false);comp.setPixelRatio(ratio);comp.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix()}
/* la définition remonte quand la machine suit de nouveau, dans l'ordre inverse de lower() */
export function raise(){const q=TIERS[tier],m=Math.min(devicePixelRatio||1,q.ratio);if(q.ssr&&!shot.q.ssr&&ratio>.6){shot.q={...shot.q,ssr:q.ssr,ao:q.ao};shot.u.on.value=1;return true}if(ratio<m-.01){ratio=Math.min(m,ratio/.82);fit();return true}return false}
/* prépare tout ce qui apparaîtra plus tard (moutons, voitures, poussière, traces) : une image complète, objets cachés compris */
export function warm(s=20){const L=[];scene.traverse(o=>{if(!o.isLight)L.push([o,o.visible,o.frustumCulled])});for(const[o]of L){o.visible=true;o.frustumCulled=false}
 try{trk.pos(s,0,cam.position);cam.position.y+=1.5;trk.pos(s+8,0,v);cam.lookAt(v);render(.016,s,0,10)}finally{for(const[o,a,b]of L){o.visible=a;o.frustumCulled=b}}shot.cut=true}
/* machine à la peine : définition d'abord, puis effets coûteux, puis définition encore */
export function lower(){const eco=tier==='legere'&&shot.q.ssr;if(ratio>(eco?.95:.62)){ratio*=.82;fit();return true}if(eco){shot.q={...shot.q,ssr:0,ao:0};shot.u.on.value=0;return true}return false}
export function setTier(n){tier=n;const q=TIERS[n];ratio=Math.min(devicePixelRatio||1,q.ratio);U.uLod.value=q.lod;sun.shadow.mapSize.set(q.shadow,q.shadow);sun.shadow.map?.dispose();sun.shadow.map=null;const c=sun.shadow.camera;c.left=c.bottom=-q.box;c.right=c.top=q.box;c.updateProjectionMatrix();
 comp?.dispose();shot?.dispose();const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType});comp=new EffectComposer(ren,rt);shot=new Shot(q);comp.addPass(shot);bloom=new UnrealBloomPass(new T.Vector2(4,4),.16,.7,1.05);comp.addPass(bloom);
 fin=new ShaderPass({uniforms:{tDiffuse:{value:null},tL:{value:null},ak:{value:0},gs:{value:new T.Color(0,0,0)},gh:{value:new T.Color(0,0,0)},ex:{value:1},sp:{value:0},t:U.uT,ni:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tDiffuse,tL;uniform vec3 gs,gh;uniform float ex,sp,t,ni,ak;
 vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
 void main(){vec2 q=v-vec2(.5,.46);float r=length(q);vec3 c=vec3(0.);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);float k=sp*smoothstep(.18,.75,r);
 for(int i=0;i<6;i++){c+=texture2D(tDiffuse,v-q*k*(float(i)+n)/6.).rgb;}c/=6.;
 vec2 e=vec2(1.)/vec2(textureSize(tDiffuse,0));vec3 bl=(texture2D(tDiffuse,v+vec2(e.x,0.)).rgb+texture2D(tDiffuse,v-vec2(e.x,0.)).rgb+texture2D(tDiffuse,v+vec2(0.,e.y)).rgb+texture2D(tDiffuse,v-vec2(0.,e.y)).rgb)*.25;c=max(c+clamp(c-bl,-.25,.25)*.45*(1.-smoothstep(0.,.01,k)),0.);
 /* exposition automatique, courbe cinéma ACES, puis étalonnage ombres/lumières propre à chaque route */float av=exp(texture2D(tL,vec2(.5)).r)*ex;c=aces(c*ex*clamp(pow(.20/max(av,.01),ak),.66,1.30));c=pow(c,vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.30);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.24);c+=gs*(1.-l)*(1.-l)+gh*l;c*=1.-.40*pow(r*1.25,2.5);c+=(n-.5)*.018;gl_FragColor=vec4(c,1.);}`});comp.addPass(fin);fit();if(world){hiAt=-1e9;grade()}setFur()}
/* réglages d'image propres à la route : à reposer à chaque changement de route ou de qualité */
function grade(){const H=R.look,f=fin.uniforms;f.ex.value=H.ex;f.ak.value=R.night?0:.38;f.gs.value.setRGB(...H.gs);f.gh.value.setRGB(...H.gh);shot.u.cs.value=R.night?.6:1;shot.u.sc.value.setRGB(...H.sun).multiplyScalar(H.shaft);bloom.strength=R.night?.35:.13;shot.cut=true}

export async function load(cb){
 ren=new T.WebGLRenderer({canvas:document.getElementById('c'),antialias:false,powerPreference:'high-performance'});ren.shadowMap.enabled=true;ren.shadowMap.type=T.PCFSoftShadowMap;ren.toneMapping=T.NoToneMapping;
 const L=new T.TextureLoader,an=Math.min(8,ren.capabilities.getMaxAnisotropy()),raw=['sky_cloud.webp','sky_dawn.webp','sky_clear.webp','grass.jpg','dirt.jpg','noise.png','wear.jpg','asphalt_n.jpg','rock_n.jpg','stone_n.jpg','tile_n.jpg',...['hatch','suv','van'].flatMap(k=>[`c_${k}_m.png`,`c_${k}_b.jpg`]),'wood_n.jpg','slate_n.jpg','plaster_n.jpg'];
 const F=['grass.jpg','dirt.jpg','noise.png','rock.jpg','rock_n.jpg','asphalt.jpg','asphalt_n.jpg','wear.jpg','stone.jpg','stone_n.jpg','tile.jpg','tile_n.jpg','plaster.jpg','l_fir.webp','l_larch.webp','l_aspen.webp','l_oak.webp','l_olive.webp','b_pine.jpg','b_oak.jpg','b_birch.jpg','t_grass.webp','t_dry.webp','t_lav.webp','sky_dawn.webp','sky_clear.webp','sky_cloud.webp','c_hatch.jpg','c_suv.jpg','c_van.jpg','wood.jpg','slate.jpg',...['hatch','suv','van'].flatMap(k=>[`c_${k}_m.png`,`c_${k}_b.jpg`]),'wood_n.jpg','slate_n.jpg','plaster_n.jpg'];
 const MB=3.72e6,W=20;let done=0,big=0;const tick=()=>cb((++done+big*W)/(F.length+W));
 const[md]=await Promise.all([fetch('./a/models.json').then(async r=>{if(!r.ok)throw Error('models '+r.status);/* gros fichier : on suit les octets reçus */const rd=r.body.getReader(),P=[];let n=0;for(;;){const{done:e,value}=await rd.read();if(e)break;P.push(value);n+=value.length;big=Math.min(1,n/MB);cb((done+big*W)/(F.length+W))}return JSON.parse(await new Blob(P).text())}),...F.map(async f=>{const t=await L.loadAsync('./a/'+f);t.colorSpace=raw.includes(f)?T.NoColorSpace:T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=an;if(f[0]==='c')t.flipY=false;if(/^[lt]_/.test(f))t.wrapS=t.wrapT=T.ClampToEdgeWrapping;tex[f.split('.')[0]]=t;tick()})]);
 tex.tile.flipY=true;
 /* modèles compactés par build/pack.py : écarts entre voisins, octets séparés, deflate */
 {const raw=Uint8Array.from(atob(md.z),c=>c.charCodeAt(0)),D=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());let at=0,lod2=null;
 const take=n=>D.subarray(at,at+=n),TY={p:[Uint16Array],n:[Int8Array,'normal'],c:[Uint8Array,'color'],r:[Uint8Array,'ro'],si:[Uint8Array,'skinIndex'],sw:[Uint8Array,'skinWeight'],uv:[Uint16Array],d:[Uint16Array],z:[Uint16Array],zn:[Int8Array]};
 for(const k in md.h){const m=md.h[k];if(k.startsWith('j_')){J[k]=m;continue}if(typeof m==='number'){GM[k]=m;continue}
  const g=new T.BufferGeometry,ix=new(m.nv>65535?Uint32Array:Uint16Array)(m.nt*3),I=[0,1,2,3,4,5].map(()=>take(m.nt));let hw=0;
  for(let t=0;t<m.nt;t++)for(let c=0;c<3;c++){const v=hw-(I[c*2][t]|I[c*2+1][t]<<8);ix[t*3+c]=v;if(v===hw)hw++}g.setIndex(new T.BufferAttribute(ix,1));
  for(const[q,n,by]of m.a){const o=new TY[q][0](m.nv*n);for(let c=0;c<n;c++){const a=take(m.nv),b=by>1?take(m.nv):null;let v=0;for(let i=0;i<m.nv;i++){const z=a[i]|(b?b[i]<<8:0);v+=z&1?-(z+1)/2:z/2;o[i*n+c]=v}}
   if(q==='p'||q==='uv'){const f=new Float32Array(o.length),l=q==='p'?m.lo:m.ul;for(let i=0;i<f.length;i++)f[i]=o[i]*(q==='p'?m.sc:m.us[i%2])+l[i%n];g.setAttribute(q==='p'?'position':'uv',new T.BufferAttribute(f,n))}
   else if(q==='d'){/* position du tissu à plat : les coutures et motifs suivent la fibre */const P=g.attributes.position.array,f=new Float32Array(o.length);for(let i=0;i<f.length;i++)f[i]=P[i]+(o[i]-1000)*.0005;g.setAttribute('flat0',new T.BufferAttribute(f,3))}
   else if(q==='z'){/* forme du tissu en schuss : écart avec la position normale */const f=new Float32Array(o.length);for(let i=0;i<f.length;i++)f[i]=(o[i]-1000)*.0005;g.setAttribute('tkP',new T.BufferAttribute(f,3))}else if(q==='zn')g.setAttribute('tkN',new T.BufferAttribute(o,3,true));
   else g.setAttribute(TY[q][1],new T.BufferAttribute(o,n,q!=='si'))}
  /* second niveau de détail : mêmes sommets, index allégé rangé à la suite */if(m.l){const J6=[0,1,2,3,4,5].map(()=>take(m.l)),lo=new ix.constructor(m.l*3);for(let t=0;t<m.l;t++)for(let c=0;c<3;c++)lo[t*3+c]=J6[c*2][t]|J6[c*2+1][t]<<8;lod2=lo}else lod2=null;
  if(!g.attributes.normal)g.computeVertexNormals();if(lod2){const a=new ix.constructor(ix.length+lod2.length);a.set(ix);a.set(lod2,ix.length);g.setIndex(new T.BufferAttribute(a,1));g.userData.lod=[ix.length,lod2.length];g.setDrawRange(0,ix.length)}GM[k]=g}}
 Object.assign(U.tNoise,{value:tex.noise});U.tGrass.value=tex.grass;U.tDirt.value=tex.dirt;U.tRock.value=tex.rock;U.tRockN.value=tex.rock_n;U.tAsph.value=tex.asphalt;U.tAsphN.value=tex.asphalt_n;U.tWear.value=tex.wear;
 sun=new T.DirectionalLight('#fff',4);sun.castShadow=true;Object.assign(sun.shadow.camera,{near:1,far:420});sun.shadow.bias=-.0004;sun.shadow.normalBias=.07;scene.add(sun,sun.target);
 lamp=new T.SpotLight('#fff2d8',0,95,.80,.9,1.2);scene.add(lamp,lamp.target);for(let i=0;i<3;i++){const p=new T.PointLight('#ffd29a',0,26,1.6);spots.push(p);scene.add(p)}
 makeSky();setTierLater();makeTrees();makeProps()}
let setTierLater=()=>{};
export const init=n=>setTier(n);

/* ---- ciel ---- */
function makeSky(){const m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,uniforms:{...U,z:{value:new T.Color},h:{value:new T.Color},s:{value:new T.Vector3},sc:{value:new T.Color},cc:{value:new T.Color},cs:{value:new T.Color},g:{value:new T.Color},cov:{value:.5},night:{value:0},env:{value:0},tSky:{value:null},tCl:{value:null},cs2:{value:0},hd:{value:0},hu:{value:0},hk:{value:new T.Color}},
 vertexShader:'varying vec3 p;void main(){p=position;vec4 q=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=q.xyww;}',
 fragmentShader:`varying vec3 p;uniform vec3 z,h,s,sc,cc,cs,g,uFogC,uFogS;uniform float cov,night,uT,env,hd,hu;uniform vec3 hk;uniform float cs2;uniform sampler2D tNoise,tSky,tCl;
 float fb(vec2 q){float a=0.;a+=texture2D(tNoise,q).r*.52;a+=texture2D(tNoise,q*2.13+.17).r*.26;a+=texture2D(tNoise,q*4.7+.41).g*.13;a+=texture2D(tNoise,q*10.3+.63).g*.07;return a/.98;}
 float hs(vec3 q){return fract(sin(dot(q,vec3(12.98,78.23,37.7)))*43758.5);}
 void main(){vec3 d=normalize(p),S=normalize(s);float ks=0.;float y=max(d.y,0.),mu=max(dot(d,S),0.);float aw=smoothstep(-.7,.85,dot(d,S));vec3 c=mix(h*mix(vec3(.46,.66,1.02),vec3(1.),aw),z*mix(.62,1.12,aw),1.-exp(-y*3.4));
 float az=(atan(d.z,d.x)-atan(S.z,S.x))/6.28318+hu;vec2 su=vec2(fract(az),asin(clamp(d.y,0.,1.))/1.5708);
 /* éclairage : la vraie image HDR, tournée pour que son soleil soit celui du jeu */if(hd>.5&&env>.5){c=pow(textureLod(tSky,su,0.).rgb,vec3(2.6))*14.*hk;float L=dot(c,vec3(.3,.59,.11));c=max(mix(vec3(L),c,1.2),0.)*pow(L/.55,.28)/(1.+L*.55)*1.7;}
 c+=sc*(pow(mu,6.)*.045+pow(mu,48.)*.13+pow(mu,420.)*.8)*(1.-.75*night);
 if(night>.5){vec3 q=d*230.,f=floor(q);float r=hs(f);float st=step(.9955,r)*smoothstep(.5,.1,length(fract(q)-.5));c+=st*vec3(.8,.9,1.)*(.3+1.6*hs(f+7.))*smoothstep(.04,.3,d.y);
  float a=acos(clamp(dot(d,S),-1.,1.));float md=smoothstep(.0225,.0215,a);vec3 rt=normalize(cross(S,vec3(0.,1.,0.)));vec2 mu2=vec2(dot(d,rt),dot(d,cross(rt,S)))/.022;c=mix(c,vec3(2.6,2.7,2.9)*(.55+.6*texture2D(tNoise,mu2*.13+.3).r),md);}
 if(d.y>.0&&hd>.5&&env<.5){/* à l'écran : la forme et le modelé des nuages photographiés, aux couleurs de la route */vec2 q=d.xz/(d.y+.16);float w1=fb(q*.09+uT*.0003)-.5,w2=fb(q*.31+3.)-.5;vec2 cu=su+vec2(w1,w2*.6)*.012;vec4 t=textureLod(tCl,vec2(fract(cu.x+cs2),cu.y),0.);float k=smoothstep(cov-.22,cov+.26,t.r+w2*.55+w1*.35)*smoothstep(.13,.36,d.y+w1*.10),li=clamp(t.g+w2*.7,0.,1.);
  vec3 cl=mix(cs*mix(vec3(.70,.80,1.),vec3(1.),aw),cc,li*li*(3.-2.*li))*mix(.78,1.08,aw)+sc*(pow(mu,5.)*.10+pow(mu,30.)*.25)*(.35+li)*(1.-k*.45);c=mix(c,cl,k*.92);ks=k;}
 if(d.y>.0&&hd<.5){vec2 q=d.xz/(d.y+.11)*.052+uT*.00022;float n=fb(q),k=smoothstep(cov,cov+.20,n),n2=fb(q+S.xz*.011);float li=clamp((n-n2)*6.+.62-(n-cov)*1.1,0.,1.);
  vec3 cl=mix(cs*mix(vec3(.62,.74,.95),vec3(1.),aw),cc,li*li*(3.-2.*li))*mix(.72,1.,aw)+sc*pow(mu,9.)*.26*(1.-k*.6);float ha=smoothstep(.015,.16,d.y);c=mix(c,cl,k*ha*.93);ks=k*ha;
  float ci=smoothstep(.48,.80,fb(q.yx*vec2(.35,1.5)+.5))*.32*smoothstep(.1,.45,d.y);c=mix(c,cc*.95,ci*(1.-k));}
 /* soleil : cœur éblouissant sans bord net, voilé par les nuages */if(night<.5&&env<.5){float a=acos(min(mu,.9999999)),o=1.-ks;c+=sc*(26.*o*o*o*smoothstep(.017,.008,a)+2.4*exp(-a*a*1500.)*(.35+.65*o)+.35*exp(-a*13.)*(.5+.5*o));}
 vec3 fo=mix(uFogC*mix(vec3(.66,.80,1.02),vec3(1.),smoothstep(-.5,.7,dot(d,S))),uFogS,pow(mu,3.5)*.85);c=mix(fo,c,smoothstep(-.01,.13,d.y));if(env>.5&&d.y<0.)c=mix(fo,g,smoothstep(0.,-.12,d.y));if(env>.5&&hd>.5){float L=dot(c,vec3(.3,.59,.11));c=mix(c,L*vec3(1.05,1.,.95),.30);}gl_FragColor=vec4(c,1.);}`});
 sky=new T.Mesh(new T.SphereGeometry(50,48,24),m);sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);pm=new T.PMREMGenerator(ren)}
function bakeEnv(){const s=new T.Scene,m=new T.Mesh(sky.geometry,sky.material);sky.material.uniforms.env.value=1;const keep=sky.material.uniforms.sc.value.clone();sky.material.uniforms.sc.value.multiplyScalar(.55);/* lumière d'ambiance moins bleue que le ciel : le sol renvoie du chaud */const zk=sky.material.uniforms.z.value,z0=zk.clone(),lz=(z0.r*.3+z0.g*.59+z0.b*.11)*2.5;if(!R.night)zk.lerp(new T.Color(lz*1.08,lz,lz*.95),.62);s.add(m);const rt=pm.fromScene(s,0,.1,200);sky.material.uniforms.sc.value.copy(keep);zk.copy(z0);sky.material.uniforms.env.value=0;skyEnv?.dispose();skyEnv=rt;scene.environment=rt.texture}
let skyEnv,probes=[];
scene.onBeforeRender=(r,s,c)=>{U.uSunV.value.copy(sd).transformDirection(c.matrixWorldInverse);U.uUpV.value.set(0,1,0).transformDirection(c.matrixWorldInverse)};
/* Sondes HDR le long de la route : chaque tronçon est éclairé par l'image à 360° de son propre décor (ciel, arbres, talus, mur). */
function bakeProbes(){probes.forEach(p=>p.rt.dispose());probes=[];const n=TIERS[tier].probes,cu=new T.WebGLCubeRenderTarget(256,{type:T.HalfFloatType}),cc=new T.CubeCamera(.3,9000,cu),hid=[...dynamic,mote,marks].filter(o=>o?.visible);hid.forEach(o=>o.visible=false);const k=sky.material.uniforms.env,lod=U.uLod.value,cp=U.uCam.value.clone();sd.set(...R.sun).normalize();k.value=1;ren.shadowMap.autoUpdate=false;
 for(let i=0;i<n;i++){const s=(i+.5)/n*R.len;trk.pos(s,0,cc.position);cc.position.y+=2.4;U.uCam.value.copy(cc.position);U.uMist.value.y=6;grass(s);hiAt=-1e9;trees(s,cc.position.x,cc.position.z);sunAt(s);ren.shadowMap.needsUpdate=true;cc.updateMatrixWorld();cc.update(ren,scene);probes.push({s,rt:pm.fromCubemap(cu.texture)})}
 k.value=0;ren.shadowMap.autoUpdate=true;hid.forEach(o=>o.visible=true);cu.dispose();hiAt=-1e9;U.uCam.value.copy(cp)}

/* ---- arbres : géométrie de près, photo du même arbre au loin ---- */
const SP={fir:{v:['fir0','fir1'],l:'l_fir',b:'b_pine',h:[13,24]},larch:{v:['larch0','larch1'],l:'l_larch',b:'b_pine',h:[12,22]},aspen:{v:['aspen0'],l:'l_aspen',b:'b_birch',h:[9,15]},oak:{v:['oak0'],l:'l_oak',b:'b_oak',h:[8,14]},olive:{v:['olive0'],l:'l_olive',b:'b_oak',h:[4.5,7.5]},cypress:{v:['cypress0'],l:'l_fir',b:'b_pine',h:[11,18]},bush:{v:['bush0'],l:'l_olive',b:'b_oak',h:[1,2.2]}};
/* une forêt n'a jamais une seule couleur */const TINT={larch:[[1,1,1],[1.05,1.0,.72],[.66,.92,.36],[1.06,.74,.42],[.95,.80,.9]],fir:[[1,1,1],[.80,.92,.95],[1.12,1.12,.72]],aspen:[[1,1,1],[1.1,.85,.6],[.85,1.05,.6]],def:[[1,1,1],[1.12,1.06,.82],[.86,.95,.95]]};
const cols={fir:'#6a8a5a',larch:'#a86a18',aspen:'#b98a22',oak:'#55703a',olive:'#7c8a66',cypress:'#3f5a36',bush:'#6f7c50'};
function makeTrees(){const NM=90;const oc=new T.OrthographicCamera(-.5,.5,1.02,-.02,.1,10);oc.position.set(0,0,4);
 for(const k in SP)for(const v of SP[k].v){const S=SP[k],w=Math.min(.75,GM['t_'+v+'_w']*1.12),gb=GM['t_'+v+'_b'],gl=GM['t_'+v+'_l'],t=tex[S.l],bt=tex[S.b];
  const rt=new T.WebGLRenderTarget(k==='cypress'?256:512,1024,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,anisotropy:4});oc.left=-w;oc.right=w;oc.updateProjectionMatrix();
  const s=new T.Scene;s.add(new T.Mesh(gb,new T.MeshBasicMaterial({map:bt,vertexColors:true})),new T.Mesh(gl,new T.MeshBasicMaterial({map:t,vertexColors:true,alphaTest:.3,side:T.DoubleSide})));
  ren.setRenderTarget(rt);ren.setClearColor(new T.Color(cols[k]).multiplyScalar(.5),0);ren.clear();ren.render(s,oc);ren.setRenderTarget(null);
  const pg=new T.PlaneGeometry(2*w,1.04).translate(0,.5,0);
  const hb=new T.InstancedMesh(gb,P(std({map:bt,bumpMap:bt,bumpScale:2.2,vertexColors:true,roughness:.92}),{f:[RGH(.7)],v:[['#include <begin_vertex>',SWAY]]}),NM),hl=new T.InstancedMesh(gl,mLeaf(t),NM);for(const m of[hb,hl]){m.castShadow=m.receiveShadow=true;m.frustumCulled=false;m.count=0;m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(NM*3).fill(1),3);scene.add(m)}
  TR[v]={hb,hl,pg,bm:mBill(rt.texture)}}
 ren.setClearColor(0,1)}

/* ---- murs, maisons, bornes ---- */
const uvBox=(x,y,z,s=.5)=>{const g=new T.BoxGeometry(x,y,z),p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv;for(let i=0;i<p.count;i++){const a=Math.abs(n.getX(i)),b=Math.abs(n.getY(i));u.setXY(i,(a>.5?p.getZ(i):p.getX(i))*s,(b>.5?p.getZ(i):p.getY(i))*s)}return g};
function join(L){let n=0,m=0;const G=L.map(g=>g.index?g.toNonIndexed():g);G.forEach(g=>n+=g.attributes.position.count);const o=new T.BufferGeometry;for(const[k,c]of[['position',3],['normal',3],['uv',2],['color',3]]){if(!G.every(g=>g.attributes[k]))continue;const a=new Float32Array(n*c);m=0;for(const g of G){a.set(g.attributes[k].array,m);m+=g.attributes[k].array.length}o.setAttribute(k,new T.BufferAttribute(a,c))}return o}
const tint=(g,c)=>{const q=new T.Color(c),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([q.r,q.g,q.b],i*3);g.setAttribute('color',new T.BufferAttribute(a,3));return g};
let PR={};
function makeProps(){
 wallM=P(std({map:tex.stone,normalMap:tex.stone_n,normalScale:new T.Vector2(1.6,1.6),roughness:.92}),{f:[RGH(.8)]});
 const mV=P(std({vertexColors:true,roughness:.6}));
 /* murs salis : pied humide, coulures sous le toit */
 const WX={vp:'varying vec3 vO;',v:[['#include <begin_vertex>','#include <begin_vertex>\nvO=position;']],fp:'varying vec3 vO;uniform sampler2D tNoise;',f:[['#include <map_fragment>',`#include <map_fragment>
  {float a=texture2D(tNoise,vec2(vO.x+vO.z,vO.y*.12)*.21).r,b=texture2D(tNoise,(vO.xy+vO.zz)*.045).r;diffuseColor.rgb*=.80+.40*b;diffuseColor.rgb*=1.-.42*smoothstep(1.3,-.3,vO.y-b*1.2);diffuseColor.rgb*=1.-.22*smoothstep(.45,.75,a)*smoothstep(1.,4.,vO.y);}`]]};
 const nm=(k,n,r,o)=>P(std({map:tex[k],normalMap:tex[k+'_n'],normalScale:new T.Vector2(n,n),roughness:r}),{...o,f:[...(o?.f||[]),RGH(.45)]}),gm=new T.MeshPhysicalMaterial({color:'#0a0e12',roughness:.05,metalness:.25,envMapIntensity:1.5,vertexColors:true});
 Object.assign(PR,houses({plaster:nm('plaster',.8,.95,WX),stone:nm('stone',1.3,.95,WX),wood:nm('wood',1,.8,WX),tile:nm('tile',1.2,.85),slate:nm('slate',1.2,.8),det:PR.detM=P(std({vertexColors:true,roughness:.6})),
  glass:P(gm,{u:{uNi:NI},fp:'uniform float uNi;',f:[['#include <color_fragment>',''],['#include <emissivemap_fragment>','totalEmissiveRadiance+=uNi*step(.42,vColor.r)*vec3(3.4,1.9,.75)*(.6+.6*fract(vColor.r*7.));']]})}));
 const cy=(a,b,h,y,c)=>tint(new T.CylinderGeometry(a,b,h,20).translate(0,y,0),c);
 PR.post=[[join([cy(.065,.07,.95,.47,'#d9d7d0'),cy(.0665,.0665,.17,.76,'#a3150e'),tint(new T.SphereGeometry(.065,16,8,0,7,0,1.57).translate(0,.945,0),'#d9d7d0')]),mV]];
 const arch=new T.Shape;arch.moveTo(-.26,0);arch.lineTo(.26,0);arch.lineTo(.26,.5);arch.absarc(0,.5,.26,0,Math.PI);const e1=new T.ExtrudeGeometry(arch,{depth:.2,bevelSize:.02,bevelThickness:.02,bevelSegments:2,curveSegments:20}).translate(0,0,-.1);{const p=e1.attributes.position,a=new Float32Array(p.count*3),w=new T.Color('#d3cfc4'),y=new T.Color('#c98f08');for(let i=0;i<p.count;i+=3){const my=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3,c=my>.5?y:w;for(let j=0;j<3;j++)a.set([c.r,c.g,c.b],(i+j)*3)}e1.setAttribute('color',new T.BufferAttribute(a,3))}
 PR.borne=[[e1,mV]];
 {const cv=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'));const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
  /* plaque : seule la face avant porte le dessin */const plate=(w,h,y,tx,ex=[])=>{const f=P(std({map:tx,roughness:.45,emissiveMap:tx,emissive:new T.Color(.10,.10,.10)})),bk=[tint(new T.BoxGeometry(w,h,.03).translate(0,y,-.02),'#8b9094'),tint(new T.CylinderGeometry(.035,.035,y,8).translate(0,y/2,-.05),'#8b9094'),...ex];return[[new T.PlaneGeometry(w,h).translate(0,y,.002),f],[join(bk.map(g=>{const q=g.index?g.toNonIndexed():g;return q})),mV]]};
  for(const s of[1,-1])PR[s>0?'chevR':'chevL']=plate(.95,.95,1.45,cv(256,256,x=>{x.fillStyle='#123a86';x.fillRect(0,0,256,256);x.strokeStyle='#f3f1ea';x.lineWidth=10;x.strokeRect(9,9,238,238);x.translate(128,128);x.scale(s,1);x.beginPath();x.moveTo(-62,-88);x.lineTo(8,-88);x.lineTo(74,0);x.lineTo(8,88);x.lineTo(-62,88);x.lineTo(4,0);x.closePath();x.fillStyle='#f3f1ea';x.fill()}));
  const cn=[tint(new T.CylinderGeometry(.03,.135,.62,18).translate(0,.35,0),'#d2420c'),tint(new T.CylinderGeometry(.075,.100,.13,18).translate(0,.40,0),'#e6e3da'),tint(new T.BoxGeometry(.36,.04,.36).translate(0,.02,0),'#c23a0a')];PR.cone=[join(cn),mV];
  const bt=cv(512,64,x=>{x.fillStyle='#f0ede4';x.fillRect(0,0,512,64);x.fillStyle='#c5160f';for(let i=-1;i<9;i++){x.beginPath();x.moveTo(i*64,64);x.lineTo(i*64+32,64);x.lineTo(i*64+64,0);x.lineTo(i*64+32,0);x.fill()}});
  {const a=[uvBox(3.5,.22,.04).translate(0,.92,0),uvBox(3.5,.22,.04).translate(0,.55,0)];for(const q of a){const p=q.attributes.position,u=q.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/3.5+.5,(p.getY(i)%.37)*2)}for(const x of[-1.45,1.45]){const q=uvBox(.07,1.05,.07).translate(x,.52,.03),z=uvBox(.10,.06,.7).translate(x,.03,0);for(const k of[q,z]){const u=k.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,.07,.95)}a.push(q,z)}PR.barrier=[join(a),P(std({map:bt,roughness:.5}))]}
  /* tranchée, tas de gravats et engin de chantier */
  {const a=[tint(new T.BoxGeometry(1.5,.02,6).translate(-.1,.02,0),'#1c1815')];for(let i=0;i<26;i++){const q=(i*.618)%1,w=(i*.387)%1;a.push(tint(new T.IcosahedronGeometry(.16+.16*q,0).scale(1,.75,1).translate(1.05+.55*(w-.5),.10+.28*(1-Math.abs(w-.5)*2)*q,-2.6+i*.2),i%3?'#6b5f50':'#857866'))}a.push(tint(new T.BoxGeometry(.75,.55,.5).translate(-.1,.75,2),'#c98a08'),tint(new T.CylinderGeometry(.34,.34,.72,20).rotateZ(1.5708).translate(-.1,.34,2),'#3a3d40'),tint(new T.CylinderGeometry(.022,.022,1.15,8).rotateX(-.75).translate(-.35,1.12,2.65),'#24272a'),tint(new T.CylinderGeometry(.022,.022,1.15,8).rotateX(-.75).translate(.15,1.12,2.65),'#24272a'),tint(new T.CylinderGeometry(.02,.02,.5,8).rotateZ(1.5708).translate(-.1,1.52,3.05),'#24272a'));PR.works=[join(a),mV]}
  const st=cv(256,256,x=>{x.clearRect(0,0,256,256);x.beginPath();x.moveTo(128,14);x.lineTo(248,226);x.lineTo(8,226);x.closePath();x.fillStyle='#c5160f';x.fill();x.beginPath();x.moveTo(128,58);x.lineTo(212,206);x.lineTo(44,206);x.closePath();x.fillStyle='#e8b90c';x.fill();x.fillStyle='#111';x.beginPath();x.arc(122,112,11,0,7);x.fill();x.lineWidth=13;x.lineCap='round';x.strokeStyle='#111';for(const L of[[[118,128],[104,158],[92,192]],[[104,158],[128,190]],[[116,134],[142,152],[158,186]]]){x.beginPath();L.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.stroke()}x.beginPath();x.moveTo(144,200);x.lineTo(166,180);x.lineTo(190,200);x.fill()});
  PR.sign=[join([new T.PlaneGeometry(1,1).translate(0,1.75,.02),(()=>{const q=new T.CylinderGeometry(.03,.03,1.7,8).translate(0,.85,0),u=q.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,.5,.90);return q})()]),P(std({map:st,alphaTest:.5,side:T.DoubleSide,roughness:.5}))]}
 PR.lamp=[[join([cy(.05,.085,5.2,2.6,'#20262b'),tint(new T.CylinderGeometry(.03,.03,1.3,10).rotateZ(1.45).translate(.62,5.2,0),'#20262b'),tint(new T.CylinderGeometry(.09,.24,.22,18).translate(1.25,5.12,0),'#20262b')]),mV],[new T.SphereGeometry(.13,16,10).translate(1.25,5.0,0),P(new T.MeshBasicMaterial({color:new T.Color(14,8.5,3.6)}))]];
 const mRk=P(std({map:tex.rock,roughness:.95}),{v:WPV,fp:'varying vec3 vW,vWN;'+GROUND,f:[['#include <map_fragment>','vec3 q=abs(normalize(vWN));vec3 a=texture2D(tRock,vW.zy*.28).rgb,b=texture2D(tRock,vW.xz*.28).rgb,c=texture2D(tRock,vW.xy*.28).rgb;q/=q.x+q.y+q.z;diffuseColor.rgb=(a*q.x+b*q.y+c*q.z)*gR;']]});
 /* les rochers sont instanciés : position monde avec la matrice d'instance */
 const o=mRk.onBeforeCompile;mRk.onBeforeCompile=s=>{o(s);s.vertexShader=s.vertexShader.replace('vW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);','vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(instanceMatrix)*objectNormal);')};
 for(let i=0;i<3;i++)PR['rock'+i]=[[GM['rock'+i],mRk]];{const q=new T.IcosahedronGeometry(1,1),p=q.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=1+.28*Math.sin(x*3.1+y*2)*Math.cos(z*2.7);p.setXYZ(i,x*k,y*k,z*k)}q.computeVertexNormals();PR.peb=[q,mRk]}
 for(const k of['t_grass','t_dry','t_lav']){const q=[0,1.05,2.1].map(a=>new T.PlaneGeometry(1,1).translate(0,.47,0).rotateY(a)),g=join(q),n=g.attributes.normal;for(let i=0;i<n.count;i++)n.setXYZ(i,0,1,0);const LF=k==='t_lav'?LEAF:[LEAF[0],GLOW,LEAF[2],FINE];PR[k]=[g,P(std({map:tex[k],alphaTest:.4,side:T.DoubleSide,roughness:.85,envMapIntensity:.7,alphaToCoverage:true}),{v:[['#include <begin_vertex>',TUFT]],f:[...LF,['#include <opaque_fragment>','outgoingLight*=.86;\n#include <opaque_fragment>']]})];const g2=join([.3,1.87].map(a=>new T.PlaneGeometry(1,1).translate(0,.47,0).rotateY(a))),n2=g2.attributes.normal;for(let i=0;i<n2.count;i++)n2.setXYZ(i,0,1,0);PR[k+'F']=[g2,P(std({map:tex[k],alphaTest:.33,side:T.DoubleSide,roughness:.9,envMapIntensity:.7,alphaToCoverage:true}),{fp:'uniform vec3 gA,gB;',v:[['#include <begin_vertex>',FARTUFT]],f:[...LF,['#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,'+(k==='t_lav'?'diffuseColor.rgb*1.25':'(gA+gB)*.5')+',smoothstep(45.,150.,length(vFP))*.8);'],['#include <opaque_fragment>','outgoingLight*=.84;\n#include <opaque_fragment>']]})]}}

/* ---- construire une route ---- */
const M4=new T.Matrix4,Q=new T.Quaternion,E=new T.Euler,vS=new T.Vector3,v=new T.Vector3,CC=new T.Color;
const mx=(x,y,z,ry=0,s=1,rx=0)=>new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,0,'YXZ')),new T.Vector3(s,s,s));
export function build(road){
 if(world){scene.remove(world);world.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.userData.own){o.geometry.dispose()}})}
 R=road;trk=makeTrack(R);world=new T.Group;scene.add(world);const r=rng(R.seed+7),n=trk.n,H=R.look;hiAt=-1e9;grassAt=null;
 const u=sky.material.uniforms,col=(t,c,k=1)=>t.setRGB(c[0]*k,c[1]*k,c[2]*k);
 col(u.z.value,H.zen);col(u.h.value,H.hor);col(u.sc.value,H.sun);col(u.cc.value,H.cloud);col(u.cs.value,H.shade);col(u.g.value,H.bounce);u.s.value.set(...R.sun);u.cov.value=H.cov;u.night.value=R.night?1:0;
 col(U.uFogC.value,H.fog);col(U.uFogS.value,H.fogS);U.uFogD.value=H.dens;col(U.uSunC.value,H.light);for(const[k,c]of Object.entries({gA:H.gA,gB:H.gB,gD:H.gD,gR:H.gR,gF:H.gF,gH:H.gH}))col(U[k].value,c);U.gSnow.value.set(trk.y[60]+H.snow,60);
 sun.color.setRGB(...H.light.map(x=>x/Math.max(...H.light)));sun.intensity=Math.max(...H.light);lamp.intensity=R.night?170:0;spots.forEach(p=>p.intensity=0);{const sk=sky.material.uniforms;sk.hd.value=H.sky?1:0;if(H.sky){const t=tex[H.sky[0]];t.generateMipmaps=false;t.minFilter=T.LinearFilter;sk.tSky.value=t;const k=tex.sky_cloud;k.generateMipmaps=false;k.minFilter=T.LinearFilter;sk.tCl.value=k;sk.cs2.value=H.sky[3];sk.hu.value=H.sky[1];sk.hk.value.setRGB(...H.sky[2])}}bakeEnv();grade();U.uWet.value=H.wet;U.uMist.value.x=H.mist;motes();
 /* maisons : on aplanit d'abord leur terrain */
 const lots=[],hr=rng(R.seed+31);for(let s=150;s<R.len-40;s+=mix(230,400,hr()))for(let j=0;j<3;j++){const S=s+j*24,sg=j%2?1:-1,k=R.houses[hr()*R.houses.length|0];trk.pos(S,sg*mix(19.5,24,hr()),v);if(Math.abs(trk.foot(v.x,v.z)[1])<18||lots.some(l=>Math.hypot(l.x-v.x,l.z-v.z)<21))continue;const th=trk.at(trk.th,S);lots.push({k,s:S,x:v.x,z:v.z,y:trk.at(trk.y,S)+clamp(trk.raw(v.x,v.z)-trk.at(trk.y,S),-.5,1.5),r0:9.5,r1:27,ry:Math.atan2(-sg*Math.cos(th),-sg*Math.sin(th))+(hr()-.5)*.5-(k==='mas'&&hr()<.6?Math.PI/2:0),c:mix(.82,1.04,hr())})}trk.pads=lots;
 /* trames des arbres, d'abord : elles assombrissent le sol à leur pied */
 list=[];const occ=new Map,ck=(x,z)=>Math.round(x/4)+','+Math.round(z/4);
 const tintOf=sp=>{const L=TINT[sp]||TINT.def,a=L[r()*L.length|0],b=L[r()*L.length|0],k=r(),q=mix(.72,1.12,r());return[0,1,2].map(i=>mix(a[i],b[i],k)*q)};const plant=(sp,x,z,s,k=1)=>{if(lots.some(l=>Math.hypot(l.x-x,l.z-z)<(sp==='bush'?10.5:12.5)))return;const S=SP[sp],vr=S.v[r()*S.v.length|0],h=mix(S.h[0],S.h[1],r()**1.3)*k;list.push({v:vr,x,z,y:trk.ground(x,z)-.12,s,h,ry:r()*6.3,t:tintOf(sp),w:mix(.92,1.06,r())});if(sp!=='bush')for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const q=ck(x+a*4,z+b*4);occ.set(q,(occ.get(q)||0)+(a||b?.10:.24))}};
 for(let s=-100;s<R.len+400;s+=R.step){const nr=r()<.30,sg=r()<.5?-1:1,d=sg*(nr?mix(13,27,r()):mix(20,190,r()**1.25));trk.pos(s+r()*2,d,v);const f=trk.foot(v.x,v.z),mn=trk.lacet(f[0])>.3?13.4:11;/* dans les lacets, pas de branches au-dessus de la route */if(Math.abs(f[1])<mn||f[0]>-14&&f[0]<14&&Math.abs(f[1])<17)continue;
  if(noise(v.x/60,v.z/60)+(nr?.05:0)>R.gap){plant(R.trees[r()*R.trees.length|0],v.x,v.z,s);if(r()<.5){v.x+=mix(-7,7,r());v.z+=mix(-7,7,r());if(Math.abs(trk.foot(v.x,v.z)[1])>mn+1)plant(R.trees[r()*R.trees.length|0],v.x,v.z,s,.75)}}}
 for(let s=-80;s<R.len+120;s+=9){const d=(r()<.5?-1:1)*mix(9.8,22,r());trk.pos(s,d,v);if(Math.abs(trk.foot(v.x,v.z)[1])>9.4&&noise(v.x/30+9,v.z/30)>-.1)plant('bush',v.x,v.z,s)}
 /* ombres portées lointaines : au-delà de la carte d'ombre, chaque arbre assombrit le sol dans l'axe du soleil */
 const SHC=3,shm=new Map,sk=(a,b)=>a*200003+b,sl0=Math.hypot(R.sun[0],R.sun[2]),sdx=-R.sun[0]/sl0,sdz=-R.sun[2]/sl0,tl=R.sun[1]/sl0;for(const t of list){const L=Math.min(46,t.h/tl),w0=t.h*.17+.6;for(let q=0;q<L;q+=2.4){const w=w0*(1-q/L*.75),X=t.x+sdx*q,Z=t.z+sdz*q;for(let a=-w;a<=w;a+=SHC*.8)for(let b=-w;b<=w;b+=SHC*.8)if(a*a+b*b<=w*w)shm.set(sk(Math.round((X+a)/SHC),Math.round((Z+b)/SHC)),1)}}
 const sv=(x,z)=>{let q=0;const a=Math.round(x/SHC),b=Math.round(z/SHC);for(const[i,j,w]of[[0,0,.4],[1,0,.15],[-1,0,.15],[0,1,.15],[0,-1,.15]])if(shm.has(sk(a+i,b+j)))q+=w;return 1-q};
 /* terrain proche, par tranches. Route à lacets : trame régulière, assez fine pour épouser chaque tronçon */
 let sp=0;if(!trk.mono){for(let i=0;i<n;i++)sp=Math.max(sp,Math.abs(trk.x[i]-trk.at(trk.ax,trk.fromZ(trk.z[i]))));sp=Math.ceil((sp+24)/1.8)*1.8}
 const oc=(x,z)=>1-Math.min(.62,occ.get(ck(x,z))||0),off=sp?[...Array(Math.round(sp/1.8)+1).keys()].map(i=>i*1.8).concat([5,11,19,30,44,62,86,118,158,210].map(q=>q+sp).filter(q=>q<305),310):[0,3,6,7.4,8.6,10,12,14.5,17.5,21,25,30,36,43,52,63,77,95,118,150,195,250,310],cols=[...off.slice(1).reverse().map(a=>-a),...off],W=cols.length,DZ=sp?1.8:2.4,z0=trk.z[0],rows=Math.floor((z0-trk.z[n-1])/DZ);
 const pt=(j,o)=>{const z=z0-j*DZ;if(sp)return[trk.at(trk.ax,trk.fromZ(z))+o,z];const s=trk.fromZ(z),X=trk.at(trk.x,s),q=1/Math.cos(trk.at(trk.th,s)),x=X+o*mix(q,1,smooth(20,110,Math.abs(o)));return[x,z]};
 const PH=new Float32Array((rows+1)*W*3),NN=new Float32Array((rows+1)*W*3),CO=new Float32Array((rows+1)*W*3);
 for(let j=0;j<=rows;j++)for(let i=0;i<W;i++){const[x,z]=pt(j,cols[i]),k=(j*W+i)*3;PH[k]=x;PH[k+1]=trk.ground(x,z);PH[k+2]=z;CO[k]=oc(x,z);CO[k+1]=sv(x,z);CO[k+2]=1}
 const A=new T.Vector3,B=new T.Vector3;for(let j=0;j<=rows;j++)for(let i=0;i<W;i++){const g=(a,b)=>{const k=(clamp(a,0,rows)*W+clamp(b,0,W-1))*3;return[PH[k],PH[k+1],PH[k+2]]};A.set(...g(j,i+1)).sub(B.set(...g(j,i-1)));const C=new T.Vector3(...g(j+1,i)).sub(B.set(...g(j-1,i)));A.cross(C).normalize();if(A.y<0)A.negate();A.toArray(NN,(j*W+i)*3)}
 const CH=40;for(let a=0;a<rows;a+=CH){const e=Math.min(rows,a+CH),I=[];for(let j=0;j<e-a;j++)for(let i=0;i<W-1;i++){const q=j*W+i;I.push(q,q+1,q+W,q+1,q+W+1,q+W)}const g=new T.BufferGeometry,sl=(X)=>new T.BufferAttribute(X.slice(a*W*3,(e+1)*W*3),3);g.setAttribute('position',sl(PH));g.setAttribute('normal',sl(NN));g.setAttribute('color',sl(CO));g.setIndex(I);const m=new T.Mesh(g,mGround);m.receiveShadow=true;m.userData.own=1;world.add(m)}
 /* montagnes : la même fonction de relief, en grand */
 {const cx=trk.x[n>>1],cz=(z0+trk.z[n-1])/2,LX=9000,LZ=(z0-trk.z[n-1])+9000,nx=230,nz=270,p=[],c=[],I=[],ds=[];for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=cx+(i/nx-.5)*LX,z=cz+(j/nz-.5)*LZ,D=trk.far(x,z);const ou=Math.max(0,z-z0+4,trk.z[n-1]-z+4),dd=Math.max(Math.abs(D),ou>4?330:0);ds.push(dd);p.push(x,trk.ground(x,z)-26*(1-smooth(240,330,dd)),z);c.push(1,1,1)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const q=j*(nx+1)+i;if(Math.max(ds[q],ds[q+1],ds[q+nx+1],ds[q+nx+2])<215)continue;I.push(q,q+nx+1,q+1,q+1,q+nx+1,q+nx+2)}
  const g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(I);g.computeVertexNormals();
  /* en dalles : ce qui est derrière la caméra n'est pas dessiné */const TI={},TN=46;for(let q=0;q<I.length;q+=3){const w=I[q],a=(w%(nx+1))/TN|0,b=(w/(nx+1)|0)/TN|0;(TI[a+','+b]??=[]).push(I[q],I[q+1],I[q+2])}
  for(const k in TI){const h=new T.BufferGeometry;for(const a in g.attributes)h.setAttribute(a,g.attributes[a]);h.setIndex(TI[k]);const bx=new T.Box3;for(const w of TI[k])bx.expandByPoint(v.set(p[w*3],p[w*3+1],p[w*3+2]));h.boundingBox=bx;h.boundingSphere=bx.getBoundingSphere(new T.Sphere);const m=new T.Mesh(h,mGround);m.userData.own=1;world.add(m)}}
 /* chaussée */
 {const D=[-9.2,-7.6,-6.4,-5.4,-2.7,0,2.7,5.4,6.4,7.6,9.2],Y=[-.75,-.22,-.06,-.03,.02,.045,.02,-.03,-.06,-.22,-.75],K=D.length,SG=120;for(let a=0;a<n-1;a+=SG){const e=Math.min(n-1,a+SG),p=[],rd=[],c=[],I=[],N=[];for(let i=a;i<=e;i++){const s=i*ST-PRE,g=trk.at(trk.g,s),th=trk.at(trk.th,s);D.forEach((d,k)=>{trk.pos(s,d,v);p.push(v.x,v.y+Y[k],v.z);rd.push(d,s);c.push(oc(v.x,v.z),sv(v.x,v.z),1);N.push(Math.sin(th)*g,1,-Math.cos(th)*g)});if(i<e)for(let k=0;k<K-1;k++){const q=(i-a)*K+k;I.push(q,q+1,q+K,q+1,q+K+1,q+K)}}
  const g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('rd',new T.Float32BufferAttribute(rd,2));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(I);g.normalizeNormals();const m=new T.Mesh(g,mRoad);m.receiveShadow=true;m.userData.own=1;world.add(m)}}
 /* murets continus */
 for(const sg of[-1,1]){let run=null;const flush=()=>{if(!run||run.length<4){run=null;return}for(let a=0;a<run.length-1;a+=70){const L=run.slice(a,a+71),p=[],uv=[],I=[],pr=[[-.24,-.5,0],[-.22,.62,.56],[-.25,.63,.57],[-.24,.75,.63],[.24,.76,.87],[.26,.63,.94],[.22,.62,.95],[.25,-.9,1.7]],K=pr.length;
   L.forEach((s,i)=>pr.forEach(([x,y,t])=>{const j=y>0?(noise(s*1.7,y*3+sg*5)*.028):0;trk.pos(s,sg*(6.95)+x+j*.6,v);p.push(v.x,v.y+y+j,v.z);uv.push(s/2,t)}));for(let i=0;i<L.length-1;i++)for(let k=0;k<K-1;k++){const q=i*K+k;I.push(q,q+K,q+1,q+1,q+K,q+K+1)}
   let g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(I.reverse());g=g.toNonIndexed();g.computeVertexNormals();if(g.attributes.normal.getY(4*6*3>0?0:0)>9)0;const m=new T.Mesh(g,wallM);m.material.side=T.DoubleSide;m.castShadow=m.receiveShadow=true;m.userData.own=1;world.add(m)}run=null};
  for(let s=-100;s<R.len+260;s+=1.5){if(trk.side(s)*sg>.25)(run??=[]).push(s);else flush()}flush()}
 /* accessoires instanciés */
 const bag={},add=(k,s,m,c)=>{(bag[k+'|'+Math.floor(s/300)]??=[]).push([m,c])};
 for(let s=-100;s<R.len+200;s+=12){const k=trk.at(trk.k,s);for(const sg of[-1,1])if(trk.side(s)*sg<=.25&&k*sg<-.004){trk.pos(s,sg*6.3,v);add('post',s,mx(v.x,v.y-.05,v.z,-trk.at(trk.th,s)))}}
 for(let s=0;s<=R.len;s+=200){trk.pos(s,6.35,v);add('borne',s,mx(v.x,v.y-.08,v.z,-trk.at(trk.th,s),1.25))}
 for(let s=-60;s<R.len+300;s+=7){const d=(r()<.5?-1:1)*mix(9.2,60,r()*r());trk.pos(s,d,v);if(Math.abs(trk.foot(v.x,v.z)[1])<9||lots.some(l=>Math.hypot(l.x-v.x,l.z-v.z)<11))continue;const q=mix(.25,1.5,r()**3);add('rock'+(r()*3|0),s,mx(v.x,trk.ground(v.x,v.z)-.12*q,v.z,r()*6,q,r()*.5))}
 /* chevrons à l'extérieur des virages serrés */
 for(let s=20;s<R.len+60;s+=9){const k=trk.at(trk.k,s);if(Math.abs(k)>1/46){const sg=-Math.sign(k),th=trk.at(trk.th,s-7);trk.pos(s,sg*7.35,v);add(k>0?'chevR':'chevL',s,mx(v.x,v.y-.1,v.z,-th))}}
 hazards(r);
 for(const l of lots)add(l.k,l.s,mx(l.x,l.y+.10,l.z,l.ry),new T.Color().setScalar(l.c));
 world.userData.lamps=[];if(R.night)for(let s=6;s<R.len+40;s+=46){const sg=(s-6)/46%2?1:-1;trk.pos(s,sg*7.5,v);add('lamp',s,mx(v.x,v.y-.3,v.z,-trk.at(trk.th,s)+(sg>0?Math.PI:0)));trk.pos(s,sg*6.2,v);world.userData.lamps.push([s,v.x,v.y+4.6,v.z])}
 for(const b in bag){const k=b.split('|')[0];for(const[g,m]of PR[k]){const q=new T.InstancedMesh(g,m,bag[b].length);bag[b].forEach(([m4,c],i)=>{q.setMatrixAt(i,m4);if(c)q.setColorAt(i,c)});q.castShadow=q.receiveShadow=true;q.computeBoundingSphere();if(g.userData.lod)lod(q,R.id&&tier==='haute'?70:35);if(k==='chalet'||k==='grange'||k==='mas')/* menuiseries : invisibles de très loin */if(m===PR.detM)q.onBeforeRender=()=>g.setDrawRange(0,q.boundingSphere.center.distanceTo(cam.position)-q.boundingSphere.radius>(tier==='haute'?330:190)?0:1/0),q.onBeforeShadow=()=>g.setDrawRange(0,1/0);world.add(q)}}
 /* arbres lointains */
 const by={};for(const t of list)(by[t.v+'|'+Math.floor(t.s/400)]??=[]).push(t);for(const b in by){const q=TR[b.split('|')[0]],m=new T.InstancedMesh(q.pg,q.bm,by[b].length);by[b].forEach((t,i)=>{M4.makeScale(t.h,t.h,t.h).setPosition(t.x,t.y,t.z);m.setMatrixAt(i,M4);m.setColorAt(i,CC.setRGB(...t.t))});m.computeBoundingSphere();m.receiveShadow=false;world.add(m)}
 list.sort((a,b)=>a.s-b.s);
 /* forêts sur les versants, jusqu'à l'horizon */
 {const by={},zA=z0+500,zB=trk.z[n-1]-900,rf=rng(R.seed+5);for(let i=0;i<R.wood;i++){const z=mix(zA,zB,rf()),sg=rf()<.5?-1:1,dd=sg*(185+1500*rf()**1.7),x=trk.x[Math.min(n-1,Math.max(0,((trk.fromZ(z)+PRE)/ST)|0))]*0+trk.at(trk.ax,trk.fromZ(z))+dd;if(Math.abs(trk.far(x,z))<180)continue;if(noise(x/170+7,z/170)+.45*noise(x/47,z/47)<R.woodAt)continue;const y=trk.ground(x,z),sx=trk.ground(x+9,z)-y,sz=trk.ground(x,z+9)-y;if(Math.hypot(sx,sz)>8.6||y>trk.y[60]+R.look.snow+25)continue;const sp=R.trees[rf()*R.trees.length|0],S=SP[sp],v_=S.v[rf()*S.v.length|0],L=TINT[sp]||TINT.def,a=L[rf()*L.length|0],q=mix(.62,1.0,rf());(by[v_+'|'+Math.floor(z/900)+'|'+sg]??=[]).push([x,y-.5,z,mix(S.h[0],S.h[1],rf())*1.12,a.map(c=>c*q)])}
  for(const b in by){const q=TR[b.split('|')[0]],m=new T.InstancedMesh(q.pg,q.bm,by[b].length);by[b].forEach(([x,y,z,h,c],i)=>{m.setMatrixAt(i,M4.makeScale(h,h,h).setPosition(x,y,z));m.setColorAt(i,CC.setRGB(...c))});m.computeBoundingSphere();world.add(m)}}
 /* touffes et buissons à mi-distance : le sol n'est jamais nu */
 {const by={},rf=rng(R.seed+6);for(let s=-90;s<R.len+150;s+=.055){const sg=rf()<.5?-1:1,d=sg*(8.5+rf()**1.25*135);trk.pos(s,d,v);const f=trk.foot(v.x,v.z);if(Math.abs(f[1])<8.2||lots.some(l=>Math.hypot(l.x-v.x,l.z-v.z)<7))continue;let t=R.tufts[rf()*R.tufts.length|0],sc=mix(.75,1.5,rf());if(R.lav&&Math.abs(d)<42){if(rf()<.5)continue;t='t_lav';sc=mix(.9,1.15,rf());const dq=9.8+Math.floor((Math.abs(d)-9.5)/2.1)*2.1;trk.pos(s,sg*dq,v)}else{const e=smooth(-.95,.35,noise(v.x/21,v.z/21)+.5*noise(v.x/7,v.z/7));if(rf()>e*1.1)continue;sc*=mix(.5,1.1,e)}const c=R.tuftC[t==='t_lav'?1:0],l=mix(.55,1.1,rf());(by[t+'|'+Math.floor(s/150)]??=[]).push([v.x,trk.ground(v.x,v.z)-.05,v.z,sc,rf()*6,c.map(q=>q*l)])}
  for(const b in by){const[g,mt]=PR[b.split('|')[0]+'F'],m=new T.InstancedMesh(g,mt,by[b].length);by[b].forEach(([x,y,z,k,a,c],i)=>{m.setMatrixAt(i,M4.compose(vS.set(x,y,z),Q.setFromEuler(E.set(0,a,0)),v.set(k*1.7,k*(b[2]==='l'?1:R.gh*.85),k*1.7)));m.setColorAt(i,CC.setRGB(...c))});m.computeBoundingSphere();if(tier!=='haute')m.count=Math.ceil(m.count*.55);world.add(m)}}
 /* banderoles */
 for(const[s,w]of[[-7,tr('DÉPART')],[R.len,tr('ARRIVÉE')]]){const a=new T.Group;trk.pos(s,0,a.position);a.rotation.y=-trk.at(trk.th,s);const x=document.createElement('canvas');x.width=2048;x.height=256;const y=x.getContext('2d');y.fillStyle='#a81f18';y.fillRect(0,0,2048,256);y.fillStyle='#e9e4d8';y.font='900 180px Overpass,"Trebuchet MS",sans-serif';y.textAlign='center';y.textBaseline='middle';y.fillText(w,1024,144);const t=new T.CanvasTexture(x);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  const g=new T.PlaneGeometry(13.2,1.5,40,4),p=g.attributes.position;for(let i=0;i<p.count;i++){const X=p.getX(i),Y=p.getY(i);p.setZ(i,Math.sin(X*2.1)*.05+Math.sin(X*5+Y*2)*.02);p.setY(i,Y-.10*(1-(X/6.6)**2))}g.computeVertexNormals();const bm=P(std({map:t,roughness:.7}));for(const f of[0,1]){const b=new T.Mesh(g,bm);b.position.set(0,5.4,f?-.03:.03);b.rotation.y=f*Math.PI;a.add(b)}for(const q of[-6.6,6.6]){const o=new T.Mesh(new T.CylinderGeometry(.05,.05,6.6,14),P(std({color:'#9aa0a4',metalness:.9,roughness:.35})));o.position.set(q,3,0);a.add(o)}a.traverse(o=>o.castShadow=o.receiveShadow=true);world.add(a)}
 {const l=lamp.intensity;lamp.intensity=0;bakeProbes();lamp.intensity=l}return trk}

/* chantiers et gravillons : tirés une fois par route, affichés selon la difficulté (lvl) */
export let hz=[];let mGrav;
function hazards(){hz=[];const r=rng(R.seed+90);mGrav??=P(std({map:tex.dirt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,roughness:1}),{fp:'uniform sampler2D tNoise;varying vec2 vE;',vp:'attribute vec2 e;varying vec2 vE;',v:[['#include <begin_vertex>','#include <begin_vertex>\nvE=e;']],f:[['#include <map_fragment>','float n1=texture2D(tNoise,vMapUv*.9).g,n2=texture2D(tNoise,vMapUv*3.1).b;float gm=smoothstep(.34,.60,(1.-dot(vE,vE))*1.15+(n1-.5)*.9-.25);diffuseColor=vec4(mix(vec3(.25,.225,.19),vec3(.46,.43,.38),n2)*(.55+texture2D(map,vMapUv).r),gm*(.62+.38*step(.35,n2)));']]});
 for(let s=230,i=0;s<R.len-90;s+=mix(75,130,r()),i++){const work=r()<.40,lvl=[0,2,1,2,1,2][i%6],k=trk.at(trk.k,s),o=new T.Group;let d,len;
  if(work){/* visible de loin : on évite de le cacher juste après une épingle */let kk=0;for(let q=5;q<45;q+=5)kk=Math.max(kk,Math.abs(trk.at(trk.k,s-q)));if(kk>1/40)continue;const sg=r()<.62?1:-1;len=15;d=sg*4.05;
   const put=(ge,ma,S,D,ry=0)=>{trk.pos(S,D,v);const a=new T.Mesh(ge,ma);a.position.copy(v);a.position.y+=.03-Math.min(.075,Math.abs(D)*.0085);a.rotation.y=-trk.at(trk.th,S)+ry;a.castShadow=a.receiveShadow=true;o.add(a);return a};
   for(let c=0;c<6;c++)put(PR.cone[0],PR.cone[1],s-9+c*1.7,sg*mix(5.9,2.35,c/5));for(let c=1;c<5;c++)put(PR.cone[0],PR.cone[1],s+c*3.2,sg*2.3);put(PR.barrier[0],PR.barrier[1],s+.6,sg*4.05);put(PR.barrier[0],PR.barrier[1],s+len-1,sg*4.05);put(PR.works[0],PR.works[1],s+7,sg*4.3);put(PR.sign[0],PR.sign[1],s-42,6.75,0)}
  else{len=mix(5,9,r());d=mix(-3.2,3.2,r())+Math.sign(k)*(Math.abs(k)>.008?1.2:0);const w=mix(1.7,2.7,r()),p=[],u=[],e=[],I=[],N=14,M=6;for(let a=0;a<=N;a++)for(let b=0;b<=M;b++){const S=s+(a/N-.5)*len,D=d+(b/M-.5)*2*w;trk.pos(S,D,v);p.push(v.x,v.y+.056-Math.abs(D)*.0092,v.z);u.push(D*.5,S*.5);e.push(b/M*2-1,a/N*2-1)}for(let a=0;a<N;a++)for(let b=0;b<M;b++){const q=a*(M+1)+b;I.push(q,q+1,q+M+1,q+1,q+M+2,q+M+1)}
   const q=new T.BufferGeometry;q.setAttribute('position',new T.Float32BufferAttribute(p,3));q.setAttribute('uv',new T.Float32BufferAttribute(u,2));q.setAttribute('e',new T.Float32BufferAttribute(e,2));q.setIndex(I);q.computeVertexNormals();const a=new T.Mesh(q,mGrav);a.receiveShadow=true;a.userData.own=1;o.add(a);len/=2;hz.push({t:'grav',s,d,len,w:w*.85,lvl,o});world.add(o);continue}
  hz.push({t:'work',s,d,len,lvl,o});world.add(o)}}
/* herbe au bord de la route, fabriquée par tranches de 8 m autour du joueur */
let grassAt=null;const GN=11,G8=8,GI=1700,gr=[];
function grass(s){const c0=Math.floor((s-9)/G8);if(grassAt===c0)return;const k=TIERS[tier].grass;
 while(gr.length<GN){const o={c:null,m:{}};for(const t of['t_grass','t_dry','t_lav','peb']){const m=new T.InstancedMesh(PR[t][0],PR[t][1],t==='peb'?90:GI);m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(GI*3),3);m.frustumCulled=false;m.receiveShadow=true;m.count=0;scene.add(m);o.m[t]=m}gr.push(o)}
 for(let c=c0;c<c0+GN;c++){const o=gr[((c%GN)+GN)%GN];if(o.c===c&&o.w===world)continue;o.c=c;o.w=world;const r=rng(c*977+R.seed);for(const t in o.m)o.m[t].count=0;
  for(let i=0;i<GI*k;i++){const sg=r()<.5?-1:1;let d=6.4+r()**1.9*33,s=c*G8+r()*G8,t=R.tufts[r()*R.tufts.length|0],sc=mix(.42,1.02,r());sc*=smooth(6.1,8.4,d)*.72+.28;
   if(R.lav&&d>9.5){d=9.8+Math.floor((d-9.5)/2.1)*2.1+r()*.35;t='t_lav';sc=mix(.75,1.0,r())}else if(t==='t_lav')t='t_dry';if(trk.side(s)*sg>.25&&d<7.6)continue;
   trk.pos(s,sg*d,v);const f=trk.foot(v.x,v.z);if(Math.abs(f[1])<6.3||trk.pads.some(p=>Math.abs(p.x-v.x)<9&&Math.hypot(p.x-v.x,p.z-v.z)<6.6))continue;{const q=noise(v.x/11,v.z/11)+.5*noise(v.x/3.7,v.z/3.7);if(t!=='t_lav'){const e=smooth(-1.05,-.15,q);if(r()>e*1.15)continue;sc*=mix(.35,1.2,smooth(-.9,.6,q))*mix(.7,1.25,r()**2)}}const m=o.m[t],j=m.count++,ry=r()*6;const gy=Math.abs(f[1])<8.6?trk.at(trk.y,f[0])-mix(.03,.62,smooth(6.4,9.2,Math.abs(f[1]))):trk.ground(v.x,v.z);
   Q.setFromEuler(E.set(0,ry,0));m.setMatrixAt(j,M4.compose(v.setY(gy-.03),Q,vS.set(sc*(t==='t_lav'?1.25:1.35),sc*(t==='t_lav'?1:R.gh),sc*(t==='t_lav'?1.25:1.35))));const q=R.tuftC[t==='t_lav'?1:0],l=mix(.7,1.2,r()),w=t==='t_lav'?0:noise(v.x/15+9,v.z/15)*.16;m.setColorAt(j,CC.setRGB(q[0]*l*(1+w*.6),q[1]*l*(1-w*.3),q[2]*l*(1-w)))}
  {const m=o.m.peb;for(let i=0;i<90;i++){const sg=r()<.5?-1:1,d=sg*(5.75+r()**2*2.6),s=c*G8+r()*G8;if(trk.side(s)*sg>.25&&Math.abs(d)>6.5)continue;const q=mix(.018,.085,r()**3.2);trk.pos(s,d,v);const a=Math.abs(d);v.y-=a<6.4?.04:mix(.05,.40,smooth(6.4,8.6,a));Q.setFromEuler(E.set(r()*6,r()*6,0));const j=m.count++;m.setMatrixAt(j,M4.compose(v,Q,vS.set(q,q*.7,q)));m.setColorAt(j,CC.setScalar(mix(1.5,2.8,r())))}}
  for(const t in o.m){o.m[t].instanceMatrix.needsUpdate=true;o.m[t].instanceColor.needsUpdate=true}}
 grassAt=c0}
function trees(s,cx,cz){if(Math.abs(s-hiAt)<4)return;hiAt=s;const lod=U.uLod.value+5,cn={};for(const k in TR)cn[k]=0;const al=!trk.mono;for(const t of list){if(!al){if(t.s<s-32)continue;if(t.s>s+130)break}if((t.x-cx)**2+(t.z-cz)**2>lod*lod)continue;const q=TR[t.v],i=cn[t.v];if(i>=90)continue;cn[t.v]++;Q.setFromEuler(E.set(0,t.ry,0));M4.compose(vS.set(t.x,t.y,t.z),Q,v.set(t.h*t.w,t.h,t.h*t.w));q.hb.setMatrixAt(i,M4);q.hl.setMatrixAt(i,M4);q.hl.setColorAt(i,CC.setRGB(...t.t))}
 for(const k in TR){const q=TR[k];q.hb.count=q.hl.count=cn[k];q.hb.instanceMatrix.needsUpdate=q.hl.instanceMatrix.needsUpdate=q.hl.instanceColor.needsUpdate=true}}

/* ---- personnages ---- */
const ROUGH=[['#include <roughnessmap_fragment>','float roughnessFactor=vRo;']],ROV=[['#include <begin_vertex>','#include <begin_vertex>\nvRo=ro;']],vcm=(o,x={})=>P(std({vertexColors:true,...o}),{mask:x.mask,vp:'attribute float ro;varying float vRo;',v:ROV,fp:'varying float vRo;'+(x.fp||''),f:[...ROUGH,...(x.f||[])]});
const furs=[];
function furLayers(mk,len,dens,N=16){const L=[];for(let i=1;i<=N;i++){const h=i/N;const m=P(std({vertexColors:true,roughness:.8,envMapIntensity:.8}),{u:{uH:{value:h},uLen:{value:len}},vp:'attribute float ro;varying float vL;varying vec3 vR0;uniform float uH,uLen;',v:[['#include <begin_vertex>','vec3 transformed=position+normal*uLen*ro*uH+vec3(0.,-1.,.25)*uLen*ro*uH*uH*.45;vL=ro;vR0=position;']],
  fp:`varying float vL;varying vec3 vR0;uniform float uH;float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}`,f:[['#include <map_fragment>',`if(vL<.1)discard;vec3 q=vR0*${dens.toFixed(1)}+vec3(0.,uH*.5,0.);vec3 b=floor(q);float bd=9.,id=0.;for(int i=0;i<8;i++){vec3 o=vec3(float(i&1),float((i>>1)&1),float(i>>2))+floor(q-.5)-b;vec3 c=b+o;vec3 j=vec3(h3(c),h3(c+3.1),h3(c+7.7));float dd=length(q-c-j);if(dd<bd){bd=dd;id=h3(c+1.7);}}if(bd>(.62*(1.-uH*.82))||uH>.45+.55*id)discard;`],['#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=(.42+.85*uH)*(.8+.4*id);']]});const o=mk(m);o.userData.fur=i/N;o.castShadow=false;o.receiveShadow=true;L.push(o);furs.push(o)}return L}
function setFur(){const n=TIERS[tier].fur;for(const o of furs)o.userData.on=n>=16||Math.round(o.userData.fur*16)%Math.round(16/n)===0,o.visible=o.userData.on}
const PAR=[-1,0,1,0,3,4,0,6,7,1,9,10,1,12,13];
const NAMES=['pelvis','chest','head','thR','shR','ftR','thL','shL','ftL','uaR','faR','haR','uaL','faL','haL'],V=(x,y,z)=>new T.Vector3(x,y,z),mB=new T.Matrix4,qa=new T.Quaternion,qb=new T.Quaternion;
const frame=(d,h,q)=>{const y=d.clone().normalize(),x=y.clone().cross(h).normalize(),z=x.clone().cross(y);return q.setFromRotationMatrix(mB.makeBasis(x,y,z))};
/* la planche s'incline sur ses trucks, et les trucks braquent : avant dans le virage, arrière à l'opposé */
const deckM=(u,wh,x)=>{const m=vcm({},{mask:1,...x}),o=m.onBeforeCompile;m.onBeforeCompile=s=>{o(s);s.uniforms.uRoll=u;s.uniforms.uWh=wh;s.fragmentShader='uniform vec3 uWh;\n'+s.fragmentShader;s.vertexShader='uniform float uRoll;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 {float w=smoothstep(.058,.104,position.y),a=-uRoll*w,c=cos(a),n=sin(a);vec2 p=vec2(transformed.x,transformed.y-.066);transformed.x=p.x*c-p.y*n;transformed.y=p.x*n+p.y*c+.066;
 float b=-sign(position.z)*uRoll*.62*(1.-w),tz=sign(position.z)*.325,zz=transformed.z-tz,xx=transformed.x;transformed.x=xx*cos(b)+zz*sin(b);transformed.z=tz-xx*sin(b)+zz*cos(b);}`)};return m};
/* flocages : nom et numéro */
const prints=Object.fromEntries([['hugo','17'],['lena','08']].map(([k,n])=>{const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,512,512);x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='italic 900 92px Overpass,"Trebuchet MS",sans-serif';x.fillText('TUCKLINE',256,448,496);/* sérigraphie du dos : le sommet du logo */for(const P of[[200,24,244.8,106,133.4,146],[256.2,127,303.2,213,88.6,228,121.9,167],[75.5,252,316.3,237,390,372,194,372,262,271,71.7,259],[57,286,207,297,157,372,10,372]]){x.beginPath();for(let i=0;i<P.length;i+=2)x.lineTo(108+P[i]*.74,2+P[i+1]*.74);x.fill()}x.fillStyle='#fff';x.font='italic 900 74px Overpass,"Trebuchet MS",sans-serif';x.fillText('TUCKLINE',256,336,430);const t=new T.CanvasTexture(c);t.anisotropy=8;return[k,t]}));
export class Rider{constructor(kind){this.kind=kind;this.g=new T.Group;scene.add(this.g);const j=this.j={};const js=J['j_'+kind];for(const k in js)j[k]=js[k].map(a=>V(...a));
  this.bones=NAMES.map(k=>{const b=new T.Bone;b.position.copy(j[k][0]);this.g.add(b);return b});this.g.updateMatrixWorld(true);const sk=this.sk=new T.Skeleton(this.bones);this.rest={};for(const k of NAMES){const d=j[k][1].clone().sub(j[k][0]);this.rest[k]=frame(d,this.hint0(k),new T.Quaternion).invert()}
  const mk=(m)=>{const o=this.body=new T.SkinnedMesh(GM[kind].clone(),m);o.frustumCulled=false;o.castShadow=o.receiveShadow=true;this.g.add(o);o.bind(sk,new T.Matrix4);return lod(o,13)};
  const fem=kind==='lena',Z=fem?.955:1;this.uTeam={value:new T.Color};
  this.uWind={value:0};this.uTk={value:0};const OUT={u:{uWind:this.uWind,uTeam:this.uTeam,uZ:{value:Z},uF:{value:fem?1:0},tPr:{value:prints[kind]}},fp:`varying vec3 vR0;varying float vLs;uniform sampler2D tNoise,tPr;uniform vec3 uTeam;uniform float uZ,uF,uWind;
   float aa(float d){float w=max(fwidth(d),.0006);return 1.-smoothstep(-w,w,d);}
   float dash(float t,float n){return smoothstep(.12,.22,fract(t*n))*(1.-smoothstep(.70,.80,fract(t*n)));}
   vec3 bumpN(vec3 P,vec3 N,float h){vec3 a=dFdx(P),b=dFdy(P),r1=cross(b,N),r2=cross(N,a);float d=dot(a,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*N-g);}`,
   f:[['#include <color_fragment>',`vec3 q=vR0/uZ;float ax=abs(q.x),pt=floor(vColor.g*4.+.5),ao=vColor.r,bh=0.,rr=.8,nr=1.-smoothstep(3.5,9.,length(vFP));vec3 col=vec3(.1);
    vec3 nA=texture2D(tNoise,q.xy*7.+q.z*5.).rgb,nB=texture2D(tNoise,q.xy*vec2(43.,43.)+q.z*31.).rgb,nC=texture2D(tNoise,vec2(q.x+q.z,q.y)*3.1).rgb;
    float shx=mix(.185,.160,uF);vec2 dr=vec2(.5524,-.8336);float sa=dot(vec2(ax-shx,q.y-1.41),dr),arm=smoothstep(shx+.005,shx+.03,ax);
    float wv=vLs*uWind;if(wv>.02)bh+=.0034*wv*sin(vR0.y*46.-uT*21.+vR0.x*17.+nC.r*5.)*sin(vR0.x*31.+vR0.z*27.+uT*9.);
    if(pt>3.5){ /* peau */
     col=mix(vec3(.47,.255,.165),vec3(.335,.170,.100),uF);col*=.90+.20*nC.g;col=mix(col,col*vec3(1.10,.86,.80),smoothstep(.55,.8,nC.b)*.5+aa(abs(sa-.285)-.03)*.35);rr=.50+.12*nA.r;bh+=(nB.r-.5)*.00022*nr;}
    else if(pt>1.5&&pt<2.5){ /* t-shirt ample */
     vec3 dk=vec3(.020,.022,.027),wh=vec3(.70,.665,.59);float rg=ax-.072-(1.475-q.y)*.40;
     col=mix(uTeam*.92,mix(wh,uTeam*.92,aa(-rg)),uF);vec3 ink=mix(wh,uTeam*.85,uF);arm*=1.-smoothstep(.112,.122,abs(dot(vec2(ax-shx,q.y-1.41),vec2(.8336,.5524))));
     float SL=mix(.215,.175,uF),HE=.838,wo=0.;
     /* col côtelé, ourlets surpiqués, coutures d'épaule */
     float nk=length((q-vec3(0.,1.50,.004))*vec3(1.,.80,1.))-.070,co=aa(nk-.017);col=mix(col,mix(uTeam*.62,uTeam*.92,uF),co);bh+=co*.0009*sin(atan(q.x,q.z)*150.)*nr;bh-=aa(abs(nk-.018)-.0010)*.0013;
     float h1=q.y-HE-wo-.024,h2=SL-.024-sa,hm=mix(h1,h2,arm);bh-=(aa(abs(hm)-.0009)+aa(abs(hm-.005)-.0009))*.0011*nr;col*=1.-.18*(aa(abs(hm)-.0008)+aa(abs(hm-.005)-.0008))*nr;
     float se=mix(abs(ax-shx-.012+.05*max(1.40-q.y,0.)),abs(rg),uF);bh-=aa(se-.0011)*.0016*nr;col*=1.-.16*aa(se-.0010)*nr;
     /* sérigraphie */vec2 bu=vec2(-q.x/.27+.5,(q.y-1.075)/.262);float in_=0.;if(q.z>.02&&bu.x>0.&&bu.x<1.&&bu.y>0.&&bu.y<1.)in_=texture2D(tPr,vec2(1.-bu.x,.25+bu.y*.75)).r;
     vec2 cu=vec2((q.x-.022)/.105,(q.y-1.315)/.0262);if(q.z<-.02&&cu.x>0.&&cu.x<1.&&cu.y>0.&&cu.y<1.)in_=texture2D(tPr,vec2(1.-cu.x,cu.y*.25)).r;in_*=.80+.20*smoothstep(.25,.45,nB.b);col=mix(col,ink,in_*.93);
     /* jersey : fines mailles et usure */float je=texture2D(tNoise,vec2(q.x+q.z,q.y)*vec2(90.,26.)).g;col*=(.84+.26*nA.r)*(.93+.14*mix(.5,je,nr));bh+=(je-.5)*.00012*nr+(nA.g-.5)*.0008;rr=mix(.93,.70,in_);}
    else if(pt<.5){ /* pantalon */
     float lx=ax-.114,seam=abs(q.z-.004)-.0011,sd=step(.13,ax);vec3 th=vec3(.42,.20,.05);float hm=min(abs(q.y-.112)-.0011,abs(q.y-.107)-.0008);
     if(uF<.5){ /* jean large délavé */float tw=texture2D(tNoise,vec2(q.x+q.z,q.y)*61.+q.y*23.).b;float fade=exp(-pow((q.y-.66)/.15,2.))*smoothstep(.03,-.08,q.z)+.6*exp(-pow((q.y-.49)/.06,2.))*smoothstep(.0,-.06,q.z)+.6*exp(-pow((q.y-.88)/.07,2.))*smoothstep(.03,.10,q.z);
      col=mix(vec3(.026,.044,.085),vec3(.155,.205,.275),clamp(fade*.75+nC.r*.42-.02,0.,1.));col*=.74+.52*mix(.5,tw,nr);col*=.86+.3*nA.b;
      col=mix(col,th,sd*aa(abs(abs(q.z-.004)-.005)-.0011)*dash(q.y,150.)*nr);bh-=sd*aa(seam)*.0018;
      vec2 pk=abs(vec2(ax-.088,q.y-.865))-vec2(.052,.058);float pd=length(max(pk,0.))+min(max(pk.x,pk.y),0.)-.008;if(q.z>.03){col=mix(col,th,aa(abs(pd+.004)-.0010)*dash(q.x+q.y,150.)*nr);bh+=aa(pd)*.0016;}
      col=mix(col,th,aa(hm)*dash(q.x+q.z,150.)*nr);col=mix(col,col*1.5+.02,aa(q.y-.0895)*.5);rr=.90;bh+=(tw-.5)*.00014*nr;}
     else{ /* cargo */col=vec3(.150,.132,.088)*(.78+.44*nA.r)*(.9+.2*nC.g);float tw=texture2D(tNoise,vec2(q.x+q.z,q.y)*70.).b;col*=.9+.2*mix(.5,tw,nr);vec3 st=col*.55;
      col=mix(col,st,sd*aa(seam)*step(q.y,.57)*nr);bh-=sd*aa(seam)*.0016;vec2 pb=abs(vec2(q.z-.004,q.y-.665))-vec2(.066,.080);float pd=max(pb.x,pb.y);col=mix(col,st,sd*(aa(abs(pd+.006)-.0009)+aa(abs(q.y-.713)-.0010)*step(abs(q.z-.004),.068))*nr);bh-=sd*aa(abs(q.y-.713)-.0013)*step(abs(q.z-.004),.068)*.0022;
      col=mix(col,vec3(.03),sd*aa(length(vec2(q.z-.004,q.y-.728))-.0065));float kn=max(abs(q.y-.50)-.085,abs(lx)-.062);if(q.z<0.){col=mix(col,st,aa(abs(kn)-.0009)*nr);bh+=aa(kn)*.0010;}col=mix(col,st,aa(hm)*nr);rr=.90;bh+=(tw-.5)*.00012*nr;}}
    else if(pt<1.5){ /* chaussures de skate */
     float so=aa(q.y-.036);col=mix(vec3(.040,.038,.040)*(.6+.9*nB.r),vec3(.55,.53,.47)*(.75+.4*nA.g),so);col=mix(col,uTeam*.8,so*aa(abs(q.y-.022)-.0028));float z=q.z;float lc=step(-.075,z)*step(z,.000)*step(.07,q.y)*aa(abs(ax-.10)-.024);col=mix(col,vec3(.60,.59,.55),lc*step(.45,fract(z*62.)));bh+=lc*.0016*step(.45,fract(z*62.));bh-=aa(abs(z+.082)-.0012)*(1.-so)*.0015;rr=mix(.92,.6,so);bh+=(nB.r-.5)*.0002*nr;}
    else{ /* gants cuir */
     col=vec3(.017,.017,.019)*(.7+.7*nA.r);col=mix(col,vec3(.55,.40,.02)*(.55+.6*nB.r),step(.5,vColor.b));col=mix(col,uTeam*.7,aa(abs(sa-.515)-.007));rr=mix(.48,.7,step(.5,vColor.b));bh+=(nB.r-.5)*.0003*nr;}
    float dirt=smoothstep(.55,.05,q.y)*(.25+.5*nC.g)*.35;col=mix(col,vec3(.20,.17,.13),dirt*.45);diffuseColor.rgb=col*mix(.40,1.,ao);`],
    ['#include <roughnessmap_fragment>','float roughnessFactor=rr;'],['#include <normal_fragment_maps>','normal=bumpN(vFP,normal,bh);'],['#include <aomap_fragment>','reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao*ao;']]};
  /* casque : peinture, bandes et marquages */
  const HEL={mask:1,u:{uTeam:this.uTeam,uF:{value:fem?1:0},uHp:{value:new T.Vector3(j.head[0].x/Z,1.63,-.01)},uZ:{value:Z},tPr:{value:prints[kind]}},vp:'varying vec3 vR0;',v:[['#include <begin_vertex>','#include <begin_vertex>\nvR0=position;']],fp:OUT.fp+'uniform vec3 uHp;',f:[['#include <color_fragment>',`vec3 q=vR0/uZ-uHp;float ax=abs(q.x),rr=.22;vec3 nA=texture2D(tNoise,q.xy*5.+q.z*4.).rgb,wh=vec3(.74,.73,.70),dk=vec3(.018,.019,.022);
    vec3 col=mix(wh,dk*1.6,uF);float top=smoothstep(.055,.075,q.y);col=mix(col,uTeam,aa(ax-.030)*top);col=mix(col,mix(dk,wh,uF),aa(abs(ax-.038)-.0028)*top);
    float sw=q.y+.035-.42*max(q.z+.06,0.)-.05*sin(q.z*9.);float sm=step(-.085,q.z);col=mix(col,uTeam,aa(abs(sw)-.017)*sm);col=mix(col,mix(dk,wh,uF),aa(abs(abs(sw)-.024)-.0022)*sm);
    vec2 bu=vec2((q.z+.045)/.12,(q.y-.043)/.030);if(ax>.08&&bu.x>0.&&bu.x<1.&&bu.y>0.&&bu.y<1.){float t=texture2D(tPr,vec2(q.x>0.?1.-bu.x:bu.x,bu.y*.25)).r;col=mix(col,mix(dk,wh,uF),t);}
    float tr=max(aa(q.y+.098),aa(max(max(abs(q.y+.078)-.0125,ax-.042),q.z)));tr=max(tr,aa(max(abs(max(abs(q.y-.022)-.050,q.z+.032))-.0055,0.)));col=mix(col,vec3(.016),tr);rr=mix(rr+.10*nA.r,.62,tr);
    diffuseColor.rgb=col;`],['#include <roughnessmap_fragment>','float roughnessFactor=rr;']]};
  {const m=P(new T.MeshPhysicalMaterial({vertexColors:true,sheen:.10,sheenRoughness:.6,sheenColor:new T.Color(.32,.34,.38)}),{mask:1,...OUT,vp:'attribute float ro;varying float vRo;',v:ROV}),o=m.onBeforeCompile;m.onBeforeCompile=s=>{o(s);s.uniforms.uTk=this.uTk;s.uniforms.uNi=NI;/* de nuit, le phare n'écrase plus les vêtements clairs */s.fragmentShader='uniform float uNi;\n'+s.fragmentShader.replace('#include <opaque_fragment>','{float q=dot(outgoingLight,vec3(.3,.59,.11));outgoingLight/=1.+uNi*max(q-.22,0.)*1.7;}\n#include <opaque_fragment>');s.vertexShader='attribute vec3 flat0,tkP,tkN;uniform float uTk;varying vec3 vR0;varying float vLs;uniform float uWind;\n'+s.vertexShader.replace('vRo=ro;','vRo=ro;vLs=ro;vR0=flat0;').replace('#include <beginnormal_vertex>','vec3 objectNormal=normalize(mix(normal,tkN,uTk)+1e-5);').replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed+=tkP*uTk;').replace('#include <skinning_vertex>',`#include <skinning_vertex>
/* le vent plaque le tissu devant, le gonfle et le fait claquer derrière */{float L=ro*uWind,bz=objectNormal.z;transformed+=objectNormal*L*(bz>0.?.034*bz:.006*bz);transformed.z+=.020*L*L;transformed+=objectNormal*L*(.0075*sin(position.y*24.-uT*19.+position.x*11.)+.0045*sin(position.y*41.+position.x*29.-uT*31.))*(.45+.55*max(bz,0.));}`)};const bd=mk(m);bd.userData.tk=this.uTk;const dm=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});dm.onBeforeCompile=s=>{s.uniforms.uTk=this.uTk;s.vertexShader='attribute vec3 tkP;uniform float uTk;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed+=tkP*uTk;')};bd.customDepthMaterial=dm;
   const hd=this.bones[2],h=[j.head[0].x,j.head[0].y,j.head[0].z],sh=this.helmet=new T.Mesh(GM['helmet_'+kind].clone(),P(new T.MeshPhysicalMaterial({vertexColors:true,roughness:.3,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:1.15}),HEL)),vi=new T.Mesh(GM['visor_'+kind],P(new T.MeshPhysicalMaterial({color:'#1a1408',roughness:.04,metalness:.85,clearcoat:1,envMapIntensity:1.9,iridescence:.55,iridescenceIOR:1.6,iridescenceThicknessRange:[180,420]}),{mask:1}));for(const m of[sh,vi]){/* casque ramené à une taille réaliste, autour de la tête */m.scale.setScalar(.925);m.position.set(-h[0],.075*1.63*(kind==='lena'?.955:1)-.008-h[1],-h[2]);m.castShadow=m.receiveShadow=true;hd.add(lod(m,13))}}
  if(GM['hair_'+kind]||kind==='lena'){const h=j.head[0],m=this.hair=new T.Mesh(GM.hair,vcm({},{mask:1}));m.position.set(0,1.63*.955-.085-h.y,.125-h.z);m.castShadow=m.receiveShadow=true;this.bones[2].add(lod(m,13));this.hx=this.hz=this.hvx=this.hvz=0}
  this.board=new T.Group;const bm=new T.Mesh(GM.board,deckM(this.uR={value:0},this.uW={value:new T.Color},{f:[['#include <color_fragment>','#include <color_fragment>\nif(vColor.r>.97&&vColor.b>.97)diffuseColor.rgb=uWh;']]}));bm.receiveShadow=true;lod(bm,13);const ds=new T.Mesh(new T.BoxGeometry(.24,.02,.98),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}));ds.position.y=.112;ds.castShadow=true;ds.scale.set(.96,.3,.94);this.board.add(bm,ds);this.g.add(this.board);
  this.t=kind==='hugo'?0:3;this.cr=this.cv=this.ln=this.ar=this.pw=this.bw=this.lr=this.lk=this.bump=this.bV=0;this.len=k=>j[k][0].distanceTo(j[k][1]);
  this.legA=j.thR[0].distanceTo(j.shR[0]);this.legB=j.shR[0].distanceTo(j.ankR||j.shR[1]);this.dye()}
 /* tenue : rouge pour toi, bleue pour l'adversaire */
 dye(blue=false){this.uTeam.value.setRGB(...(blue?[.018,.125,.40]:[.40,.028,.022]));this.uW.value.setRGB(...(blue?[.03,.20,.48]:[.55,.05,.03]))}
 hint0(k){return k.startsWith('ft')?V(0,1,0):V(0,0,-1)}
 set(k,a,b,h){(this.seg??={})[k]=[a.clone(),b.clone()];const i=NAMES.indexOf(k),o=this.bones[i];o.position.copy(a);frame(b.clone().sub(a),h,o.quaternion).multiply(this.rest[k])}
 /* os orienté depuis le précédent, sans vrille : c'est la vrille qui pince la peau et coupe le tissu */
 bone(k){return this.bones[NAMES.indexOf(k)]}
 swing(par,k,a,b,out){const r=this.j[k],u=r[1].clone().sub(r[0]).normalize().applyQuaternion(par),v=b.clone().sub(a).normalize();return out.setFromUnitVectors(u,v).multiply(par)}
 put(k,a,b,q){(this.seg??={})[k]=[a.clone(),b.clone()];const o=this.bone(k);o.position.copy(a);o.quaternion.copy(q)}
 /* angle dont il faut tourner q autour de son axe pour rejoindre w */
 twist(q,w,ax){const d=w.clone().multiply(q.clone().invert());let t=2*Math.atan2(d.x*ax.x+d.y*ax.y+d.z*ax.z,d.w);return t>Math.PI?t-6.2832:t<-Math.PI?t+6.2832:t}
 limb(q,h,k,a){const Q=T.Quaternion,pe=this.bone('pelvis').quaternion,ft=this.bone('ft'+q).quaternion,y1=k.clone().sub(h).normalize(),y2=a.clone().sub(k).normalize(),q1=this.swing(pe,'th'+q,h,k,new Q),q2=this.swing(q1,'sh'+q,k,a,new Q),want=this.swing(ft,'sh'+q,k,a,new Q);
  /* l'écart entre bassin et pied se partage entre hanche, genou et cheville */const t=this.twist(q2,want,y2);q1.premultiply(new Q().setFromAxisAngle(y1,t*.36));this.swing(q1,'sh'+q,k,a,q2);q2.premultiply(new Q().setFromAxisAngle(y2,t*.30));this.put('th'+q,h,k,q1);this.put('sh'+q,k,a,q2)}
 arm(q,s,e,w,x){const Q=T.Quaternion,q1=this.swing(this.bone('chest').quaternion,'ua'+q,s,e,new Q),q2=this.swing(q1,'fa'+q,e,w,new Q),q3=this.swing(q2,'ha'+q,w,x,new Q);this.put('ua'+q,s,e,q1);this.put('fa'+q,e,w,q2);this.put('ha'+q,w,x,q3)}
 ik(a,b,l1,l2,pole){const d=b.clone().sub(a);let L=d.length();const m=(l1+l2)*.998;this.ov=Math.max(0,L-m);if(L>m){d.multiplyScalar(m/L);L=m;b.copy(a).add(d)}d.normalize();const c=clamp((l1*l1+L*L-l2*l2)/(2*l1*L),-1,1),p=pole.clone().addScaledVector(d,-pole.dot(d)).normalize();return a.clone().addScaledVector(d,l1*c).addScaledVector(p,l1*Math.sqrt(1-c*c))}
 pose(dt,{crouch,beta=0,lean,speed,look=0,push=0,brake=0,rough=0,air=0,fall=0}){this.uWind.value+=(clamp((speed||0)/20,.04,1.15)-this.uWind.value)*Math.min(1,dt*3);this.t+=dt;const j=this.j,H=true,e=1-Math.exp(-dt*8),t=this.t;
  /* flexion : ressort peu amorti, le corps se tasse et se relève au lieu de se figer */
  for(let i=0,n=Math.max(1,Math.ceil(dt/.012)),h=dt/n;i<n;i++){this.cv+=(70*(crouch-this.cr)-12.5*this.cv)*h;this.cr+=this.cv*h;const jolt=(hash(Math.floor(t*31+i),7)-.5)*Math.min(speed,30)*(rough?1.5:.32);this.bV+=(-260*this.bump-17*this.bV+jolt)*h;this.bump+=this.bV*h}
  const lr=dt>0?(lean-this.ln)/dt:0;this.lr+=(clamp(lr,-4,4)-this.lr)*e;this.ln=lean;this.ar+=(air-this.ar)*e;this.lk+=(look-this.lk)*(1-Math.exp(-dt*4));
  this.pw+=((push>0?1:0)-this.pw)*(1-Math.exp(-dt*9));this.bw+=((brake?1:0)-this.bw)*(1-Math.exp(-dt*7));
  const s=clamp(Math.abs(beta)/1.25,0,1.1),K=this.pw*(1-s),BR=this.bw*(1-s)*(1-K),c=clamp(this.cr*(1-s*.7)*(1-K)*(1-.6*BR),-.1,1.15),bob=Math.sin(t*2.1)*.006*(speed<2?1:.4)+this.bump;
  this.uTk.value=smooth(.38,1,c)*clamp(1-s*1.4,0,1);
  const yw=-beta*1.06,C=Math.cos(yw),S=Math.sin(yw),ro=(x,y,z)=>V(x*C+z*S,y,-x*S+z*C),roll=clamp(lean*.55,-.34,.34)*(1-.55*s);this.board.position.set(0,0,0);this.board.rotation.set(0,yw,0);this.uR.value=roll*C;const deck=.1235;
  /* carving : les hanches plongent dans le virage, le buste reste plus droit ; côté talons on s'assoit, côté pointes on se cambre */
  const al=lean*.92*(1-.35*s),lx=Math.sin(al),ly=Math.cos(al),inc=p=>V(p.x*ly+(p.y-deck)*lx,(p.y-deck)*ly-p.x*lx+deck,p.z),carve=Math.abs(lean),heel=clamp(-lean*2,0,1)*(1-s),toe=clamp(lean*2,0,1)*(1-s),un=clamp(Math.abs(this.lr)*.05,0,.09);
  const l1=j.thR[0].distanceTo(j.shR[0]),l2=j.shR[0].distanceTo(j.shR[1]),leg=l1+l2,ank=j.shR[1].y,w=H?.255:.17,ft=deck+ank-(H?.004:.006);
  const aF=ro(0,ft,-w-.03*c),aB=ro(0,ft,w);
  /* pied arrière au sol : cycle de poussée (pose, balayage, retour) ou frein au pied */
  let ph=0;if(K>.01||BR>.01){const u=ph=push>0?1-(push/.82)%1:0,k=H?1:.55,gy=ank-(H?.004:.006)-.045;const P=V(0,0,0);if(u<.15){const q=smooth(0,.15,u);P.set(.25*k*Math.sin(q*1.57),mix(ft,gy,q*q)+.05*Math.sin(q*3.14),mix(w,-.20*k,q))}else if(u<.6){const q=(u-.15)/.45;P.set(.25*k,gy+.10*k*smooth(.65,1,q),mix(-.20,.62,q)*k)}else{const q=smooth(.6,1,u);P.set(.25*k*(1-q*q),mix(gy+.10*k,ft,q)+.13*k*Math.sin(q*3.14),mix(.62*k,w,q))}
   aB.lerp(P,K);aB.lerp(V(.24*k,gy+.008*Math.sin(t*47),.16*k),BR)}
  const rc=K*Math.sin(clamp((ph-.1)/.55,0,1)*3.14),up=(mix(.93,H?.62:.72,c)-carve*.15+un-K*.05-rc*.07-BR*.09)*(1-s*(H?.47:.25));
  const hipC=inc(V(...ro(mix(H?-.03:-.02,H?-.05:-.02,c)-heel*.13*(H?1:.4)+toe*.05,0,mix(.03,.06,c)).toArray()).add(V(K*.05+BR*.03,aF.y+leg*up+bob,s*(H?.27:.10)-K*.13*(H?1:.6)-BR*.06)));
  /* orientation du bassin et du buste : de profil, on regarde la route */
  const F=ro(1,0,0),tf=V(0,0,-1).add(V(this.lk*.5,0,0));const pf=F.clone().lerp(tf,clamp(mix(.35,.55,c)*(1-s*.6)+K*.6+BR*.35+lean*.25,0,.96)).normalize(),puV=V(0,1,0).add(V(.10,0,-.05)).add(V(0,-.1,-(H?1.05:.55)*c)).add(V(0,0,.30*s));puV.x+=lx*.55+heel*.30-toe*.10;puV.z-=K*(.18+.12*rc);puV.normalize();
  const cf=F.clone().lerp(tf,clamp(mix(.55,.72,c)*(1-s*.35)+K*.38+BR*.25+lean*.42,0,.97)).normalize(),cuV=V(.05,1,-.18).add(V(0,-.62*c*(H?1:.45),-(H?1.35:.6)*c)).add(V(0,-.30*s,(H?1.05:.4)*s));cuV.x+=lx*.22+heel*.34-toe*.16+clamp(this.lr*.035,-.12,.12);cuV.y-=heel*.1;cuV.z-=K*(.30+.2*rc);cuV.normalize();
  const orth=(f,u)=>f.clone().addScaledVector(u,-f.dot(u)).normalize(),pF=orth(pf,puV),cF=orth(cf,cuV),pR=pF.clone().cross(puV),cR=cF.clone().cross(cuV);
  const hp=j.pelvis[0],ho=(k)=>{const o=j[k][0];return hipC.clone().addScaledVector(pR,o.x).addScaledVector(pF,-(o.z-hp.z)).addScaledVector(puV,o.y-hp.y)};
  this.set('pelvis',hipC,hipC.clone().add(puV),pF);const ch=hipC.clone().addScaledVector(puV,j.chest[0].y-hp.y);this.set('chest',ch,ch.clone().add(cuV),cF);
  const at=(o)=>ch.clone().addScaledVector(cR,o.x).addScaledVector(cF,-(o.z-j.chest[0].z)).addScaledVector(cuV,o.y-j.chest[0].y),hb=at(j.head[0]),lk=Math.sin(t*.7)*.12*(speed<2?1:.2)+this.lk,hu=V(lx*.35,1,.02+.28*c).normalize();hu.z+=.12*s;this.set('head',hb,hb.clone().add(hu),V(lk,-.05,-1));
  /* jambes : pied avant ouvert vers la route, pied arrière en travers */
  for(const[q,a,o]of[['L',aF,mix(.62,.95,K)],['R',aB,mix(.12,.98,Math.max(K*(ph<.85?1:smooth(1,.85,ph)),BR))]]){const h=ho('th'+q),fd=F.clone().lerp(V(0,0,-1).lerp(ro(0,0,-1),1-K),o).normalize(),pole=fd.clone().add(V(0,.35,0)).add(ro(0,0,q==='L'?-.25:.12+.25*c)),k=this.ik(h,a,l1,l2,pole);const r0=j['ft'+q][0],base=a.clone().addScaledVector(fd,-(r0.z-j['sh'+q][1].z)).add(V(0,r0.y-j['sh'+q][1].y,0));this.set('ft'+q,base,base.clone().addScaledVector(fd,.13).add(V(0,H?-.01:-.005,0)),V(0,1,0));this.limb(q,h,k,a)}
  const u1=j.uaR[0].distanceTo(j.faR[0]),u2=j.faR[0].distanceTo(j.haR[0]),AL=u1+u2;
  for(const[q,sg]of[['L',-1],['R',1]]){const sh=at(j['ua'+q][0]);let ha=sh.clone().addScaledVector(cR,sg*AL*.46).addScaledVector(cF,AL*.22).add(V(0,-AL*.62+Math.sin(t*1.9+sg)*.012,sg<0?-.06:.05));
   ha.lerp(hipC.clone().addScaledVector(cF,-.10).addScaledVector(cR,sg*.05).add(V(0,H?.17:.12,H?.02:.05)),c);ha.lerp(q==='R'?V(hipC.x+.12*Math.sign(beta||1),H?.045:.12,hipC.z+(H?.62:.26)):sh.clone().addScaledVector(cR,-.72*AL).add(V(0,.42*AL,-.35*AL)),s);/* bras en balancier : l'extérieur monte dans le virage, ils alternent pendant la poussée */{const o=clamp(-lean*sg*C,-.6,.6)*(1-c*.8)*(1-s);ha.addScaledVector(cR,sg*AL*(Math.abs(lean)*.32+Math.max(0,o)*.35)*(1-c*.8)).add(V(0,AL*(Math.max(0,o)*.85+Math.abs(lean)*.16),0));const q2=Math.cos(ph*6.283-1.2)*sg*K;ha.add(V(0,AL*.20*Math.abs(q2),AL*.55*q2));ha.add(V(0,-this.bump*1.2-this.cv*.01,0))}ha.lerp(sh.clone().addScaledVector(cR,sg*AL*.72).add(V(0,AL,0)),this.ar);
   const pole=V(0,-.7,.2).addScaledVector(cR,sg*.75).addScaledVector(cF,-.55).add(V(0,c*1.1,0)),el=this.ik(sh,ha,u1,u2,pole);this.arm(q,sh,el,ha,ha.clone().add(ha.clone().sub(el)))}
  /* la queue de cheval pend, flotte avec la vitesse et part à l'opposé des virages */
  if(this.hair){for(let i=0,n=Math.max(1,Math.ceil(dt/.012)),q=dt/n;i<n;i++){const w=clamp(speed/24,0,1),X=-(w*1.05+Math.sin(t*13)*.07*w)+.45*c,Z=-lean*.5-this.lr*.10+Math.sin(t*8.3)*.10*w;this.hvx+=(75*(X-this.hx)-9*this.hvx)*q;this.hx+=this.hvx*q;this.hvz+=(75*(Z-this.hz)-8*this.hvz)*q;this.hz+=this.hvz*q}this.hair.rotation.set(this.hx,0,this.hz)}
  this.fall=fall}
 /* pose lue sur le pantin de la chute */
 rag(f){const p=f.p,v=n=>V(p[n].x,p[n].y,p[n].z),sub=(a,b)=>v(a).sub(v(b)),pu=sub('che','pel').normalize(),pf=pu.clone().cross(sub('hiR','hiL')).normalize(),cu=sub('nec','che').normalize(),cf=cu.clone().cross(sub('shR','shL')).normalize(),pel=v('pel');
  this.set('pelvis',pel,pel.clone().add(pu),pf);this.set('chest',v('che'),v('che').add(cu),cf);this.set('head',v('nec'),v('top'),cf);
  for(const q of['R','L']){const k=v('kn'+q);const a=v('an'+q),d=v('to'+q).sub(a).normalize(),base=a.clone().addScaledVector(d,.02);this.set('ft'+q,base,base.clone().add(d),k.clone().sub(a));this.limb(q,v('hi'+q),k,a);
   const e=v('el'+q),w=v('wr'+q);this.arm(q,v('sh'+q),e,w,w.clone().add(w.clone().sub(e)))}
  this.uR.value=0;const b=f.b;this.board.position.set(b.x,b.y-.055,b.z);this.board.rotation.set(b.rx,b.ry,b.rz,'YXZ');if(this.hair)this.hair.rotation.x+=(-f.speed*.05-this.hair.rotation.x)*.1}
 snap(){this.sn=this.key();/* sens dans lequel il est couché */const h=this.bones[2].position,p=this.bones[0].position;this.sy=Math.atan2(p.x-h.x,p.z-h.z);this.sb=[this.board.position.clone(),this.board.quaternion.clone()]}
 /* pose décrite par le bassin et les angles entre os : les membres gardent leur longueur quand on passe d'une pose à l'autre */
 key(){const L=this.bones;return{p:L[0].position.clone(),q:L.map((b,i)=>i?L[PAR[i]].quaternion.clone().invert().multiply(b.quaternion):b.quaternion.clone()),o:L.map((b,i)=>i?b.position.clone().sub(L[PAR[i]].position).applyQuaternion(L[PAR[i]].quaternion.clone().invert()):V(0,0,0))}}
 between(A,B,k,kp=k){const L=this.bones;L.forEach((b,i)=>{const kk=i>8?clamp(k*1.15,0,1):k;b.quaternion.copy(A.q[i]).slerp(B.q[i],kk);if(!i){b.position.lerpVectors(A.p,B.p,kp);return}const P=L[PAR[i]];b.position.lerpVectors(A.o[i],B.o[i],kk).applyQuaternion(P.quaternion).add(P.position);b.quaternion.premultiply(P.quaternion)})}
 /* un genou à terre à côté de la planche, une main au sol */
 kneel(yaw=0){const j=this.j,X=-.40,l1=this.legA,l2=j.shR[0].distanceTo(j.shR[1]),f=V(0,0,-1),up=V(-.05,.62,-.78).normalize(),pu=V(0,.86,-.5).normalize(),ff=V(0,-.6,-.6),hip=V(X,.50,.06),hp=j.pelvis[0],orth=(a,u)=>a.clone().addScaledVector(u,-a.dot(u)).normalize(),pF=orth(f,pu),cF=orth(ff,up),pR=pF.clone().cross(pu),cR=cF.clone().cross(up);
  this.set('pelvis',hip,hip.clone().add(pu),pF);const ch=hip.clone().addScaledVector(pu,j.chest[0].y-hp.y);this.set('chest',ch,ch.clone().add(up),cF);
  const at=o=>ch.clone().addScaledVector(cR,o.x).addScaledVector(cF,-(o.z-j.chest[0].z)).addScaledVector(up,o.y-j.chest[0].y),ho=k=>{const o=j[k][0];return hip.clone().addScaledVector(pR,o.x).addScaledVector(pF,-(o.z-hp.z)).addScaledVector(pu,o.y-hp.y)},hb=at(j.head[0]);this.set('head',hb,hb.clone().add(V(0,.85,-.5).normalize()),V(.1,-.25,-1));
  for(const[q,a,pole,fd,fu]of[['L',V(X-.13,.10,-.26),V(-.25,.5,-1),V(-.15,0,-1),V(0,1,0)],['R',V(X+.12,.10,.50),V(.15,-1,-.35),V(.05,-.75,-.45),V(0,.45,-.9)]]){const h=ho('th'+q),d=fd.clone().normalize(),k=this.ik(h,a,l1,l2,pole.normalize()),base=a.clone().addScaledVector(d,-(j['ft'+q][0].z-j['sh'+q][1].z));if(q==='L')base.y+=j['ft'+q][0].y-j['sh'+q][1].y;this.set('ft'+q,base,base.clone().addScaledVector(d,.13),fu);this.limb(q,h,k,a)}
  const u1=j.uaR[0].distanceTo(j.faR[0]),u2=j.faR[0].distanceTo(j.haR[0]);for(const[q,ha,pole]of[['R',V(X+.30,.13,-.42),V(.8,.3,.6)],['L',V(X-.16,.52,-.34),V(-1,-.1,.3)]]){const sh=at(j['ua'+q][0]),el=this.ik(sh,ha,u1,u2,pole);this.arm(q,sh,el,ha,ha.clone().add(q==='R'?V(.02,-.10,-.10):V(.05,-.06,-.12)))}
  if(yaw){const Y=new T.Quaternion().setFromAxisAngle(V(0,1,0),yaw);this.bones.forEach(b=>{b.position.sub(hip).applyQuaternion(Y).add(hip);b.quaternion.premultiply(Y)})}}
 /* du sol à la planche : k va de 0 (couché) à 1 (debout sur la planche) */
 rise(k){const end=this.key(),bp=this.board.position.clone(),bq=this.board.quaternion.clone();this.kneel(this.sy*(1-smooth(.34,.74,k)));const kn=this.key(),c=.52;
  if(k<c){const u=smooth(0,1,k/c);this.between(this.sn,kn,u,smooth(0,1,clamp(k/c*1.1,0,1)))}else{const u=smooth(0,1,(k-c)/(1-c));this.between(kn,end,u);this.bones.forEach(b=>b.position.y+=Math.sin(u*Math.PI)*.05)}
  /* rien ne passe sous la route */{let up=0;this.bones.forEach((b,i)=>{up=Math.max(up,(i<3?.11:.065)-b.position.y)});for(const q of['shR','shL','haR','haL']){const b=this.bone(q),e=this.j[q][1].clone().sub(this.j[q][0]).applyQuaternion(b.quaternion);up=Math.max(up,.05-b.position.y-e.y)}if(up>0&&k<.9)this.bones.forEach(b=>b.position.y+=up)}
  /* la planche roule jusqu'à lui et se remet sur ses roues */const w=smooth(.08,.60,k);this.board.position.lerpVectors(this.sb[0],bp,w);this.board.position.y=mix(this.sb[0].y,bp.y,smooth(0,.35,k))+Math.sin(clamp(k*2.6,0,1)*Math.PI)*.16;this.board.quaternion.copy(this.sb[1]).slerp(bq,smooth(0,.45,k))}
 place(trk,s,d,psi=0){trk.pos(s,d,this.g.position);this.g.position.y+=.045-Math.min(.075,Math.abs(d)*.0085);this.g.rotation.set(0,0,0);E.set(-Math.atan(trk.at(trk.g,s)*Math.cos(psi)),-trk.at(trk.th,s)-psi,0,'YXZ');this.g.quaternion.setFromEuler(E);if(this.fall){this.g.quaternion.multiply(qa.setFromAxisAngle(vS.set(.75,0,-.66).normalize(),this.fall));this.g.position.y+=Math.sin(Math.min(Math.PI,this.fall/2))*.55}}}

/* ---- moutons et voitures ---- */
export function makeSheep(i){const g=GM['sheep'+(i%3?1:0)],o=new T.Group;mSheep??=vcm({roughness:.95});const b=new T.Mesh(g,mSheep);b.castShadow=b.receiveShadow=true;o.add(lod(b,14));if(!wool[i%3?1:0]){const n=furs.length;wool[i%3?1:0]=furLayers(m=>new T.Mesh(g,m),.05,64).filter((_,k)=>k%2);furs.length=n}for(const l of wool[i%3?1:0])o.add(lod(new T.Mesh(g,l.material),9));return o}
let mSheep;const wool=[];
const PAINT={hatch:[[.40,.018,.015],[.62,.62,.60],[.02,.07,.20],[.42,.20,.02]],suv:[[.035,.045,.05],[.30,.31,.32],[.05,.10,.08]],van:[[.68,.68,.66],[.10,.20,.34]]},KIND=['hatch','suv','van','hatch','suv','hatch','van'],GEAR={hatch:[-1.28,1.25,.325,.775],suv:[-1.40,1.36,.372,.815],van:[-1.62,1.55,.350,.855]},seen={};
export function makeCar(i){const k=KIND[i%7],n=seen[k]=(seen[k]??-1)+1,c=PAINT[k][n%PAINT[k].length],o=new T.Group;o.rotation.order='YXZ';o.userData.van=k==='van';
 const m=P(new T.MeshPhysicalMaterial({map:tex['c_'+k],roughnessMap:tex['c_'+k+'_m'],bumpMap:tex['c_'+k+'_b'],bumpScale:.7,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:1.15}),{u:{uP:{value:new T.Color(...c)},uNi:NI},fp:'uniform vec3 uP;uniform float uNi;',f:[
  ['#include <color_fragment>','vec4 cm=texture2D(roughnessMap,vMapUv);diffuseColor.rgb=mix(diffuseColor.rgb,uP*diffuseColor.rgb,smoothstep(.35,.65,cm.r));'],['#include <roughnessmap_fragment>','float roughnessFactor=cm.g;'],['#include <metalnessmap_fragment>','float metalnessFactor=smoothstep(.35,.65,cm.r)*.30;'],
  ['#include <emissivemap_fragment>','totalEmissiveRadiance+=smoothstep(.75,.95,cm.b)*vec3(1.,.97,.88)*mix(1.6,11.,uNi)+smoothstep(.3,.45,cm.b)*(1.-smoothstep(.55,.7,cm.b))*vec3(1.,.02,.01)*mix(.22,2.6,uNi);']]});
 const b=new T.Mesh(GM[k],m);b.castShadow=b.receiveShadow=true;o.add(lod(b,26));mWheel??=vcm({metalness:.15});const[z0,z1,R,X]=GEAR[k];o.userData.R=R;o.userData.w=[];for(const z of[z0,z1])for(const s of[-1,1]){const w=new T.Mesh(GM.wheel,mWheel);w.position.set(s*X,R,z);w.scale.setScalar(R/.324);if(s<0)w.scale.x*=-1;w.receiveShadow=true;o.add(lod(w,20));o.userData.w.push(w)}
 scene.add(o);return o}
let mWheel;

/* particules dans l'air : feuilles mortes, pollen ou poussière de nuit. Le volume suit la caméra */
let mote;function motes(){if(mote){scene.remove(mote);mote.geometry.dispose();mote.material.dispose()}const leaf=R.id==='melezes',N=leaf?170:260,g=new T.InstancedBufferGeometry,p=new T.PlaneGeometry(1,1),r=rng(3),a=new Float32Array(N*4);for(let i=0;i<N*4;i++)a[i]=r();g.index=p.index;g.setAttribute('position',p.attributes.position);g.setAttribute('uv',p.attributes.uv);g.setAttribute('sd',new T.InstancedBufferAttribute(a,4));g.instanceCount=N;const c=leaf?[.62,.30,.05]:R.night?[.55,.62,.40]:[1,.92,.7];
 mote=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{...U,c:{value:new T.Color(...c)},lf:{value:leaf?1:0},ng:{value:R.night?1:0}},vertexShader:`attribute vec4 sd;uniform vec3 uCam;uniform float uT,lf;varying vec2 v;varying float al,ti;void main(){v=uv;vec3 B=vec3(34.,13.,34.);float t=uT+sd.w*40.;vec3 p=sd.xyz*B+vec3(.9*t+sin(t*.7+sd.x*9.)*1.2,-(lf>.5?.75:.10)*t+sin(t*1.1+sd.y*20.)*.3,.5*t+cos(t*.6)*1.1);p=mod(p-uCam,B)-B*.5+uCam;vec4 m=viewMatrix*vec4(p,1.);float s=lf>.5?mix(.030,.062,sd.w):mix(.006,.017,sd.w);float a=t*(1.5+2.*sd.x);vec2 q=position.xy*s*vec2(1.,lf>.5?.25+.75*abs(cos(a*1.3)):1.);q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;m.xy+=q;ti=.6+.6*sd.x;al=smoothstep(17.,9.,-m.z)*smoothstep(.6,1.6,-m.z);gl_Position=projectionMatrix*m;}`,fragmentShader:`varying vec2 v;varying float al,ti;uniform vec3 c,uSunC;uniform float lf,ng,uT;void main(){vec2 q=v*2.-1.;float a;vec3 k=c*ti;if(lf>.5){a=step(abs(q.x),(1.-q.y*q.y)*.62)*al;k*=uSunC*.16*(.7+.5*abs(q.x));}else{a=exp(-dot(q,q)*4.)*al*(ng>.5?.35:.55);k*=ng>.5?vec3(.35):uSunC*.18;}if(a<.01)discard;gl_FragColor=vec4(k,a);}`}));mote.frustumCulled=false;scene.add(mote)}
/* fumée de gomme et traces */
const sm=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),r=rng(3);for(let i=0;i<60;i++){const a=r()*7,d=r()*24,q=14+r()*22,X=64+Math.cos(a)*d,Y=64+Math.sin(a)*d,g=x.createRadialGradient(X,Y,0,X,Y,q);g.addColorStop(0,'rgba(255,255,255,.10)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)}return new T.CanvasTexture(c)})();
const puffs=Array.from({length:34},()=>{const m=new T.Sprite(new T.SpriteMaterial({map:sm,transparent:true,opacity:0,depthWrite:false}));m.visible=false;scene.add(m);return{m,l:0}});let pi=0;
export function puff(p,big=0,dust=0){const o=puffs[pi++%34];o.l=1;o.b=big;o.m.visible=true;o.m.position.copy(p);o.m.position.y+=.12;o.m.material.rotation=Math.random()*6;const c=R.look.fog;o.m.material.color.setRGB(c[0]*1.1+.05,c[1]*1.1+.05,c[2]*1.1+.05);if(dust){const L=R.look.light;o.m.material.color.setRGB(L[0]*.055+.01,L[1]*.048+.01,L[2]*.040+.01)}}
const marks=new T.InstancedMesh(new T.PlaneGeometry(.042,1).rotateX(-Math.PI/2),P(std({color:'#050505',transparent:true,opacity:.42,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3})),1600);marks.frustumCulled=false;marks.receiveShadow=true;marks.count=0;scene.add(marks);let mi=0;
export function mark(s,d,l,a){trk.pos(s,d,v);v.y+=.052-Math.min(.075,Math.abs(d)*.0085);marks.setMatrixAt(mi++%1600,M4.compose(v,Q.setFromEuler(E.set(-Math.atan(trk.at(trk.g,s)),-trk.at(trk.th,s)-a,0,'YXZ')),vS.set(1,1,l)));marks.count=Math.min(1600,mi);marks.instanceMatrix.needsUpdate=true}
/* éclats : étincelles, gravillons et terre, des bâtonnets étirés dans le sens de leur vitesse */
const BN=90,bits=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({toneMapped:false}),BN);bits.instanceColor=new T.InstancedBufferAttribute(new Float32Array(BN*3).fill(1),3);bits.frustumCulled=false;bits.count=BN;scene.add(bits);
const bt=Array.from({length:BN},()=>({p:new T.Vector3,v:new T.Vector3,l:0,m:1,w:.01,k:0,y:0}));let bi=0;
export function burst(kind,p,vel,n){const L=R.look.light,q=(L[0]+L[1]+L[2])/3*.10;for(let i=0;i<n;i++){const o=bt[bi],r=Math.random;bits.setColorAt(bi,kind==='spark'?CC.setRGB(9,4.2+2*r(),1.1):kind==='grit'?CC.setRGB(.34*q,.30*q,.25*q).multiplyScalar(.6+r()):CC.setRGB(.20*q,.14*q,.08*q).multiplyScalar(.6+r()*.9));bi=(bi+1)%BN;
 o.k=kind==='spark'?1:0;o.l=o.m=kind==='spark'?.18+.3*r():.45+.5*r();o.w=kind==='spark'?.007:.012+.022*r();o.p.copy(p);o.y=p.y-.12;const s=kind==='spark'?.55:.45;o.v.copy(vel).multiplyScalar(s+.4*r());o.v.x+=(r()-.5)*3.4;o.v.y+=.6+r()*(o.k?2.6:3.2);o.v.z+=(r()-.5)*3.4}bits.instanceColor.needsUpdate=true}
const zero=new T.Matrix4().makeScale(0,0,0),fwd=new T.Vector3(0,0,1),vn=new T.Vector3;let bitsOn=true;
function moveBits(dt){let any=false;for(let i=0;i<BN;i++){const o=bt[i];if(o.l<=0){if(bitsOn)bits.setMatrixAt(i,zero);continue}any=true;o.l-=dt;o.v.y-=9.8*dt;o.p.addScaledVector(o.v,dt);if(o.p.y<o.y){o.p.y=o.y;o.v.y=Math.abs(o.v.y)*.35;o.v.x*=.7;o.v.z*=.7}
  const sp=o.v.length(),k=Math.max(0,Math.min(1,o.l/o.m*2.5));Q.setFromUnitVectors(fwd,vn.copy(o.v).divideScalar(sp||1));bits.setMatrixAt(i,M4.compose(o.p,Q,vS.set(o.w*k,o.w*k,o.k?Math.max(o.w,sp*.022*k):o.w*k*1.3)))}
 if(any||bitsOn)bits.instanceMatrix.needsUpdate=true;bits.visible=any;bitsOn=any}
/* filets d'air autour de la caméra : aspiration et élan */
const air={k:{value:0},v:{value:0},c:{value:new T.Color}},airM=(()=>{const N=46,g=new T.InstancedBufferGeometry,p=new T.PlaneGeometry(1,1),a=new Float32Array(N*4),r=rng(8);for(let i=0;i<N*4;i++)a[i]=r();g.index=p.index;g.setAttribute('position',p.attributes.position);g.setAttribute('sd',new T.InstancedBufferAttribute(a,4));g.instanceCount=N;
 const m=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:air,vertexShader:`attribute vec4 sd;uniform float v;varying float al,x,y;void main(){y=position.x;float a=sd.x*6.2832,r=mix(1.15,2.9,sd.y),z=-mod(sd.z*15.-v*(.8+.5*sd.w),15.)+.0;vec3 c=vec3(cos(a)*r*1.25,sin(a)*r*.62+.10,z);vec2 o=normalize(vec2(-c.y,c.x)+1e-4);vec3 q=c+vec3(o*position.x*mix(.022,.050,sd.w)*(1.-z*.06),position.y*mix(1.0,2.6,sd.y));al=smoothstep(-15.,-9.,z)*smoothstep(-.8,-3.,z);x=position.y;gl_Position=projectionMatrix*vec4(q,1.);}`,fragmentShader:`uniform float k;uniform vec3 c;varying float al,x,y;void main(){float a=al*k*pow(1.-4.*x*x,2.)*(1.-4.*y*y);if(a<.004)discard;gl_FragColor=vec4(c,a);}`}));m.frustumCulled=false;m.visible=false;m.renderOrder=9;scene.add(m);return m})();
export function wind(k,dt,speed){air.k.value+=(k-air.k.value)*(1-Math.exp(-dt*(k>air.k.value?9:3)));air.v.value=(air.v.value+dt*(speed*1.25+4))%1500;airM.visible=air.k.value>.012;const F=R.look.fogS;air.c.value.setRGB(F[0]*.9+.25,F[1]*.9+.27,F[2]*.9+.32).multiplyScalar(R.night?.55:1.5)}
export function clearFx(){for(const o of bt)o.l=0;air.k.value=0;mi=0;marks.count=0;for(const p of puffs){p.l=0;p.m.visible=false}}

/* ---- image ---- */
const sd=new T.Vector3,ctr=new T.Vector3;
function sunAt(s){const B=TIERS[tier].box;trk.pos(s+B*.55,0,ctr);const tx=2*B/TIERS[tier].shadow;/* ombre calée sur ses texels, sinon elle scintille */sun.position.copy(sd).multiplyScalar(200);sun.target.position.set(0,0,0);sun.updateMatrixWorld();mB.lookAt(sun.position,sun.target.position,V(0,1,0));const inv=qa.setFromRotationMatrix(mB).clone().invert();ctr.applyQuaternion(inv);ctr.x=Math.round(ctr.x/tx)*tx;ctr.y=Math.round(ctr.y/tx)*tx;ctr.applyQuaternion(qa);sun.target.position.copy(ctr);sun.position.copy(ctr).addScaledVector(sd,200);sun.target.updateMatrixWorld();}
export function render(dt,s,d,speed){U.uT.value+=dt;U.uCam.value.copy(cam.position);cam.updateMatrixWorld();sd.set(...R.sun).normalize();U.uSunV.value.copy(sd).transformDirection(cam.matrixWorldInverse);NI.value=R.night?1:0;U.uUpV.value.set(0,1,0).transformDirection(cam.matrixWorldInverse);U.uMist.value.y=cam.position.y-trk.at(trk.y,s)+4;
 grass(s);trees(s,cam.position.x,cam.position.z);
 for(const p of puffs)if(p.l>0){p.l-=dt*.85;p.m.scale.setScalar((.45+(1-p.l)*1.9)*(1+(p.b||0)));p.m.position.y+=dt*.45;p.m.material.opacity=Math.max(0,p.l)*.26;if(p.l<=0)p.m.visible=false}
 moveBits(dt);sunAt(s);if(probes.length){let b=probes[0];for(const p of probes)if(Math.abs(p.s-s)<Math.abs(b.s-s))b=p;scene.environment=b.rt.texture}

 if(R.night){trk.pos(s+.9,d,lamp.position);lamp.position.y+=1.5;trk.pos(s+24,d*.6,lamp.target.position);const L=world.userData.lamps.filter(l=>l[0]>s-22).slice(0,3);spots.forEach((p,i)=>{const l=L[i];p.intensity=l?70:0;if(l)p.position.set(l[1],l[2],l[3])})}
 fin.uniforms.sp.value=clamp((speed-13)/17,0,1)*.010+air.k.value*.007*(speed>0?1:0);shot.dt=dt;shot.mb=speed>0?1:0;comp.render(dt)}
export const dispDist=(o,x)=>o.children.forEach((c,i)=>{if(i)c.visible=x<32&&(tier==='haute'||i%2)});
