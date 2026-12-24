import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {tr} from './text.js';
import {houses} from './houses.js';
import {clamp,mix,smooth,rng,hash,noise,makeTrack,ST,PRE} from './track.js';

/* Uniforms partagés par tous les matériaux : temps, soleil en repère caméra, brume */
export const NI={value:0};
export const U={uT:{value:0},uSunV:{value:new T.Vector3(0,1,0)},uFogC:{value:new T.Color},uFogS:{value:new T.Color},uFogD:{value:.001},uCam:{value:new T.Vector3},uLod:{value:80},uSunC:{value:new T.Color},
 tNoise:{value:null},tGrass:{value:null},tDirt:{value:null},tRock:{value:null},tRockN:{value:null},gA:{value:new T.Color},gB:{value:new T.Color},gD:{value:new T.Color},gR:{value:new T.Color},gF:{value:new T.Color},gSnow:{value:new T.Vector2(1e5,1)},tAsph:{value:null},tAsphN:{value:null},tWear:{value:null}};
const FOGP=`varying vec3 vFP;uniform vec3 uSunV,uFogC,uFogS,uSunC;uniform float uFogD,uT;
vec3 aerial(vec3 c,vec3 p){float d=length(p),f=1.-exp(-pow(d*uFogD,1.12));float s=max(dot(p/max(d,.01),uSunV),0.);return mix(c,mix(uFogC,uFogS,pow(s,5.)*.75),f);}`;
/* chaque matériau passe ici : brume commune + ses ajouts */
let pid=0;
export function P(m,o={}){const id='p'+(pid++);m.customProgramCacheKey=()=>id;m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,o.u||{});
 let v=s.vertexShader,f=s.fragmentShader;
 v='varying vec3 vFP;uniform float uT,uLod;uniform vec3 uCam;\n'+(o.vp||'')+'\n'+v.replace('#include <fog_vertex>','vFP=mvPosition.xyz;');
 for(const[a,b]of o.v||[])v=v.replace(a,b);
 f=FOGP+(o.fp||'')+'\n'+f.replace('#include <fog_fragment>','gl_FragColor.rgb=aerial(gl_FragColor.rgb,vFP);');
 for(const[a,b]of o.f||[])f=f.replace(a,b);
 s.vertexShader=v;s.fragmentShader=f};m.fog=false;return m}
const std=o=>new T.MeshStandardMaterial({roughness:.85,metalness:0,...o});

/* sol : herbe, terre, roche selon la pente, forêt et neige au loin */
const GROUND=`uniform sampler2D tNoise,tGrass,tDirt,tRock,tRockN;uniform vec3 gA,gB,gD,gR,gF;uniform vec2 gSnow;
vec3 ground(vec3 w,vec3 n,float dist,out float ro,out vec3 bump){
 vec3 z1=texture2D(tNoise,w.xz*.0061).rgb,z2=texture2D(tNoise,w.xz*.041+.3).rgb,z3=texture2D(tNoise,w.zx*.0013+.7).rgb;
 float far=smoothstep(30.,160.,dist);
 vec3 g=mix(texture2D(tGrass,w.xz*.43).rgb,texture2D(tGrass,w.zx*.071).rgb,.35+.45*far)*2.4;
 vec3 d=mix(texture2D(tDirt,w.xz*.37).rgb,texture2D(tDirt,w.zx*.063).rgb,.3+.5*far)*2.4;
 float m=smoothstep(.42,.66,z1.r*.7+z2.r*.45);vec3 c=g*mix(gA,gB,smoothstep(.3,.7,z2.r*.6+z3.r*.5));c=mix(c,d*gD,m*.62);
 vec2 ru=vec2(w.x*.8+w.z*.6,w.y*1.05);float st=1.-n.y;vec2 rq=mix(w.xz,ru,smoothstep(.12,.3,st));
 vec3 r=mix(texture2D(tRock,rq*.10).rgb,texture2D(tRock,rq*.021).rgb,.35+.4*far)*gR;float rk=smoothstep(.235,.33,st+(z2.g-.5)*.16+(z1.r-.5)*.10);
 bump=vec3(0.);ro=.96;if(rk>.01){vec3 q=texture2D(tRockN,rq*.10).xyz*2.-1.;bump=vec3(q.x,0.,q.y)*rk*1.1*(1.-far*.6);}
 bump.xz+=(vec2(texture2D(tDirt,w.xz*.37+.004).r-texture2D(tDirt,w.xz*.37).r,texture2D(tDirt,w.xz*.37+vec2(0.,.004)).g-texture2D(tDirt,w.xz*.37).g))*.9*(1.-far)*(1.-rk);
 float fo=smoothstep(280.,520.,dist)*smoothstep(.40,.56,z3.r*.65+z1.g*.45)*(1.-smoothstep(.3,.45,st));c=mix(c,gF*(.55+.9*texture2D(tNoise,w.xz*.021).b),fo*.9);
 c=mix(c,r,rk);float sn=smoothstep(gSnow.x,gSnow.x+gSnow.y,w.y+(z1.r-.5)*90.)*(1.-smoothstep(.34,.5,st));c=mix(c,vec3(.80,.84,.90),sn);ro=mix(ro,.7,sn);
 return c;}`;
const WPV=[['#include <fog_pars_vertex>','varying vec3 vW,vWN;'],['#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);']];
const BUMP='#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(normalize(wn+wb),0.)).xyz);';
const mGround=P(std({}),{vp:'',v:WPV,fp:'varying vec3 vW,vWN;'+GROUND,f:[['#include <map_fragment>','float gro;vec3 wb;vec3 wn=normalize(vWN);diffuseColor.rgb=ground(vW,wn,length(vFP),gro,wb)*vColor;'],['#include <color_fragment>',''],['#include <roughnessmap_fragment>','float roughnessFactor=gro;'],['#include <normal_fragment_maps>',BUMP]]});mGround.vertexColors=true;
const mRoad=P(std({}),{v:[...WPV,['#include <uv_vertex>','vRd=rd;'],],vp:'attribute vec2 rd;varying vec2 vRd;',fp:'varying vec3 vW,vWN;varying vec2 vRd;uniform sampler2D tAsph,tAsphN,tWear;'+GROUND,f:[['#include <map_fragment>',`
 float gro;vec3 wb,wn=normalize(vWN);float D=length(vFP),ad=abs(vRd.x);vec3 gc=ground(vW,wn,D,gro,wb);
 vec3 nz=texture2D(tNoise,vW.xz*.11).rgb,nf=texture2D(tNoise,vW.xz*.9).rgb;vec2 au=vRd/2.5;
 vec3 a=mix(texture2D(tAsph,au).rgb,texture2D(tAsph,au.yx*.31+.2).rgb,.35);vec4 we=texture2D(tWear,vec2(vRd.x/12.6+.5,vRd.y/31.));vec4 we2=texture2D(tWear,vec2(vRd.x/12.6+.3,vRd.y/47.+.4));
 a*=1.45*(.80+.42*we.b)*(1.-.30*we.g)*(1.-.75*we.r*(1.-smoothstep(25.,80.,D)))*(1.-.5*we2.r*(1.-smoothstep(25.,70.,D)));
 a*=1.-.17*exp(-pow((abs(ad-2.6)-.78)/.30,2.));a=mix(a,a*vec3(1.10,1.04,.95),smoothstep(3.6,5.4,ad));
 float e=ad+(nz.r-.5)*.55+(nf.r-.5)*.22;
 float aw=fwidth(vRd.x)*.8+.004,sw=fwidth(vRd.y)*.8+.01;
 float L1=(1.-smoothstep(.055-aw,.055+aw,ad)),k1=fract(vRd.y/9.)*9.;L1*=smoothstep(0.,sw,k1)*(1.-smoothstep(3.-sw,3.,k1));
 float L2=1.-smoothstep(.06-aw,.06+aw,abs(ad-4.95)),k2=fract(vRd.y/6.5)*6.5;L2*=smoothstep(0.,sw,k2)*(1.-smoothstep(3.-sw,3.,k2));
 float pt=max(L1,L2)*(.72+.28*smoothstep(.30,.52,nf.g*.6+we.b*.5))*(1.-.7*we.r);a=mix(a,vec3(.60,.59,.55)*(.8+.3*nf.b),pt);
 vec3 gv=texture2D(tDirt,vW.xz*.61).rgb*2.3*mix(gD,vec3(.30,.27,.23),.6);float v1=smoothstep(5.30,5.52,e),v2=smoothstep(6.0,6.9,e);
 vec3 rc=mix(mix(a,gv,v1),gc,v2);diffuseColor.rgb=rc*mix(1.,vColor.r,v2);float rr=mix(mix(.86-.22*pt-.10*we.g,.97,v1),gro,v2);
 vec3 an=(texture2D(tAsphN,au).xyz*2.-1.)*(1.-smoothstep(12.,45.,D))*.55*(1.-v1)*(1.-.6*pt);`],['#include <color_fragment>',''],['#include <roughnessmap_fragment>','float roughnessFactor=rr;'],['#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(normalize(wn+vec3(an.x,0.,-an.y)+wb*v1),0.)).xyz);']]});mRoad.vertexColors=true;

/* feuillage : normales sphériques non retournées, lumière qui traverse les feuilles */
const LEAF=[['#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);'],['#include <emissivemap_fragment>','float bk=pow(max(dot(normalize(vFP),uSunV),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*uSunC*(.02+.065*bk);'],['#include <aomap_fragment>','reflectedLight.directSpecular*=.08;reflectedLight.indirectSpecular*=.3;\n#include <aomap_fragment>']];
const SWAY=`#include <begin_vertex>\nvec3 ip=instanceMatrix[3].xyz;float wv=sin(uT*1.4+ip.x*.3+transformed.y*5.)*.5+sin(uT*3.1+ip.z+transformed.x*14.)*.25;transformed.x+=wv*.006*transformed.y;transformed.z+=wv*.004*transformed.y;`;
const mLeaf=(t,al=.42)=>P(std({map:t,alphaTest:al,side:T.DoubleSide,vertexColors:true,roughness:.75,envMapIntensity:.75,alphaToCoverage:true}),{v:[['#include <begin_vertex>',SWAY]],f:LEAF});
const mBill=t=>P(std({map:t,alphaTest:.33,roughness:.9,envMapIntensity:.75,alphaToCoverage:true}),{v:[['#include <beginnormal_vertex>',`vec3 ip=instanceMatrix[3].xyz;vec3 tc=vec3(uCam.x-ip.x,0.,uCam.z-ip.z);float cd=length(tc);tc/=cd;vec3 rt=vec3(tc.z,0.,-tc.x);vec3 objectNormal=normalize(rt*position.x*2.6+tc*.75+vec3(0.,(position.y-.35)*1.1+.2,0.));`],['#include <begin_vertex>','vec3 transformed=(rt*position.x+vec3(0.,position.y,0.))*step(uLod,cd);']],f:LEAF});
const TUFT=`#include <begin_vertex>\nvec3 ip=instanceMatrix[3].xyz;float cd=distance(ip.xz,uCam.xz);transformed*=1.-smoothstep(uLod*.62,uLod*.80,cd);float wv=sin(uT*2.1+ip.x*.6+ip.z*.4)+.5*sin(uT*4.3+ip.z*1.7);transformed.x+=wv*.05*uv.y*uv.y;transformed.z+=wv*.03*uv.y*uv.y;`;

/* ---- moteur ---- */
export const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.2,12000);
let ren,comp,bloom,fin,tier,tex={},GM={},J={},TR={},pm,skyScene,sky,sun,lamp,spots=[],world,trk,R,chunks=[],list=[],hiAt=-1e9,houseM,wallM;
export const gfx={get tier(){return tier},get ren(){return ren}};
const TIERS={haute:{ratio:1.5,lod:60,shadow:4096,fur:16,grass:1,msaa:4,box:46},legere:{ratio:1,lod:34,shadow:2048,fur:5,grass:.45,msaa:2,box:28}};
let ratio=1;
export function fit(){const w=innerWidth,h=innerHeight;ren.setPixelRatio(ratio);ren.setSize(w,h,false);comp.setPixelRatio(ratio);comp.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix()}
export function lower(){if(ratio>.62){ratio*=.82;fit();return true}return false}
export function setTier(n){tier=n;const q=TIERS[n];ratio=Math.min(devicePixelRatio||1,q.ratio);U.uLod.value=q.lod;sun.shadow.mapSize.set(q.shadow,q.shadow);sun.shadow.map?.dispose();sun.shadow.map=null;const c=sun.shadow.camera;c.left=c.bottom=-q.box;c.right=c.top=q.box;c.updateProjectionMatrix();
 comp?.dispose();const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:q.msaa});comp=new EffectComposer(ren,rt);comp.addPass(new RenderPass(scene,cam));bloom=new UnrealBloomPass(new T.Vector2(4,4),.16,.7,1.05);comp.addPass(bloom);
 fin=new ShaderPass({uniforms:{tDiffuse:{value:null},ex:{value:1},sp:{value:0},t:U.uT,ni:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tDiffuse;uniform float ex,sp,t,ni;
 vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
 void main(){vec2 q=v-vec2(.5,.46);float r=length(q);vec3 c=vec3(0.);float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);float k=sp*smoothstep(.18,.75,r);
 for(int i=0;i<6;i++){c+=texture2D(tDiffuse,v-q*k*(float(i)+n)/6.).rgb;}c/=6.;
 c=aces(c*ex);c=pow(c,vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.18);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.05);c+=vec3(-.008,.0,.012)*(1.-l)+vec3(.014,.004,-.012)*l;c*=1.-.34*pow(r*1.25,2.6);c+=(n-.5)*.018;gl_FragColor=vec4(c,1.);}`});comp.addPass(fin);fit();if(world)hiAt=-1e9;setFur()}

export async function load(cb){
 ren=new T.WebGLRenderer({canvas:document.getElementById('c'),antialias:false,powerPreference:'high-performance'});ren.shadowMap.enabled=true;ren.shadowMap.type=T.PCFSoftShadowMap;ren.toneMapping=T.NoToneMapping;
 const L=new T.TextureLoader,an=Math.min(8,ren.capabilities.getMaxAnisotropy()),raw=['grass.jpg','dirt.jpg','noise.png','wear.jpg','asphalt_n.jpg','rock_n.jpg','stone_n.jpg','tile_n.jpg',...['hatch','suv','van'].flatMap(k=>[`c_${k}_m.png`,`c_${k}_b.jpg`]),'wood_n.jpg','slate_n.jpg','plaster_n.jpg'];
 const F=['grass.jpg','dirt.jpg','noise.png','rock.jpg','rock_n.jpg','asphalt.jpg','asphalt_n.jpg','wear.jpg','stone.jpg','stone_n.jpg','tile.jpg','tile_n.jpg','plaster.jpg','l_fir.png','l_larch.png','l_aspen.png','l_oak.png','l_olive.png','b_pine.jpg','b_oak.jpg','b_birch.jpg','t_grass.png','t_dry.png','t_lav.png','c_hatch.jpg','c_suv.jpg','c_van.jpg','wood.jpg','slate.jpg',...['hatch','suv','van'].flatMap(k=>[`c_${k}_m.png`,`c_${k}_b.jpg`]),'wood_n.jpg','slate_n.jpg','plaster_n.jpg'];
 let done=0;const tick=()=>cb(++done/(F.length+2));
 const[md]=await Promise.all([fetch('./a/models.json').then(r=>{if(!r.ok)throw Error('models '+r.status);return r.json()}).then(j=>{tick();return j}),...F.map(async f=>{const t=await L.loadAsync('./a/'+f);t.colorSpace=raw.includes(f)?T.NoColorSpace:T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=an;if(f[0]==='c')t.flipY=false;if(/^[lt]_/.test(f))t.wrapS=t.wrapT=T.ClampToEdgeWrapping;tex[f.split('.')[0]]=t;tick()})]);
 tex.tile.flipY=true;
 const B=(s,C)=>{const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));return new C(b.buffer)};
 for(const k in md){const m=md[k];if(k.startsWith('j_')){J[k]=m;continue}if(typeof m==='number'){GM[k]=m;continue}
  const g=new T.BufferGeometry,p=B(m.p,Uint16Array),o=new Float32Array(p.length);for(let i=0;i<p.length;i++)o[i]=p[i]/65535*m.sc+m.lo[i%3];
  g.setAttribute('position',new T.BufferAttribute(o,3));g.setAttribute('normal',new T.BufferAttribute(B(m.n,Int8Array),3,true));g.setIndex(new T.BufferAttribute(B(m.i,m.nv>65535?Uint32Array:Uint16Array),1));
  if(m.c)g.setAttribute('color',new T.BufferAttribute(B(m.c,Uint8Array),3,true));if(m.uv)g.setAttribute('uv',new T.BufferAttribute(B(m.uv,Float32Array),2));if(m.r)g.setAttribute('ro',new T.BufferAttribute(B(m.r,Uint8Array),1,true));
  if(m.si){g.setAttribute('skinIndex',new T.BufferAttribute(B(m.si,Uint8Array),4));g.setAttribute('skinWeight',new T.BufferAttribute(B(m.sw,Uint8Array),4,true))}GM[k]=g}
 Object.assign(U.tNoise,{value:tex.noise});U.tGrass.value=tex.grass;U.tDirt.value=tex.dirt;U.tRock.value=tex.rock;U.tRockN.value=tex.rock_n;U.tAsph.value=tex.asphalt;U.tAsphN.value=tex.asphalt_n;U.tWear.value=tex.wear;
 sun=new T.DirectionalLight('#fff',4);sun.castShadow=true;Object.assign(sun.shadow.camera,{near:1,far:420});sun.shadow.bias=-.0004;sun.shadow.normalBias=.05;scene.add(sun,sun.target);
 lamp=new T.SpotLight('#fff2d8',0,95,.80,.9,1.2);scene.add(lamp,lamp.target);for(let i=0;i<3;i++){const p=new T.PointLight('#ffc073',0,26,1.6);spots.push(p);scene.add(p)}
 makeSky();setTierLater();makeTrees();makeProps();tick()}
let setTierLater=()=>{};
export const init=n=>setTier(n);

/* ---- ciel ---- */
function makeSky(){const m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,uniforms:{...U,z:{value:new T.Color},h:{value:new T.Color},s:{value:new T.Vector3},sc:{value:new T.Color},cc:{value:new T.Color},cs:{value:new T.Color},g:{value:new T.Color},cov:{value:.5},night:{value:0},env:{value:0}},
 vertexShader:'varying vec3 p;void main(){p=position;vec4 q=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=q.xyww;}',
 fragmentShader:`varying vec3 p;uniform vec3 z,h,s,sc,cc,cs,g,uFogC,uFogS;uniform float cov,night,uT,env;uniform sampler2D tNoise;
 float fb(vec2 q){float a=0.;a+=texture2D(tNoise,q).r*.52;a+=texture2D(tNoise,q*2.13+.17).r*.26;a+=texture2D(tNoise,q*4.7+.41).g*.13;a+=texture2D(tNoise,q*10.3+.63).g*.07;return a/.98;}
 float hs(vec3 q){return fract(sin(dot(q,vec3(12.98,78.23,37.7)))*43758.5);}
 void main(){vec3 d=normalize(p),S=normalize(s);float y=max(d.y,0.),mu=max(dot(d,S),0.);vec3 c=mix(h,z,1.-exp(-y*3.6));
 c+=sc*(pow(mu,6.)*.10+pow(mu,48.)*.22+pow(mu,420.)*.9)*(1.-.75*night);
 if(night>.5){vec3 q=d*230.,f=floor(q);float r=hs(f);float st=step(.9955,r)*smoothstep(.5,.1,length(fract(q)-.5));c+=st*vec3(.8,.9,1.)*(.3+1.6*hs(f+7.))*smoothstep(.04,.3,d.y);
  float a=acos(clamp(dot(d,S),-1.,1.));float md=smoothstep(.0225,.0215,a);vec3 rt=normalize(cross(S,vec3(0.,1.,0.)));vec2 mu2=vec2(dot(d,rt),dot(d,cross(rt,S)))/.022;c=mix(c,vec3(2.6,2.7,2.9)*(.55+.6*texture2D(tNoise,mu2*.13+.3).r),md);}
 else c+=sc*smoothstep(.99985,.99992,mu)*30.;
 if(d.y>.0){vec2 q=d.xz/(d.y+.11)*.052+uT*.00022;float n=fb(q),k=smoothstep(cov,cov+.20,n),n2=fb(q+S.xz*.011);float li=clamp((n-n2)*6.+.62-(n-cov)*1.1,0.,1.);
  vec3 cl=mix(cs,cc,li)+sc*pow(mu,9.)*.55*(1.-k*.6);float ha=smoothstep(.015,.16,d.y);c=mix(c,cl,k*ha*.93);
  float ci=smoothstep(.48,.80,fb(q.yx*vec2(.35,1.5)+.5))*.32*smoothstep(.1,.45,d.y);c=mix(c,cc*.95,ci*(1.-k));}
 vec3 fo=mix(uFogC,uFogS,pow(mu,5.)*.75);c=mix(fo,c,smoothstep(-.01,.13,d.y));if(env>.5&&d.y<0.)c=mix(fo,g,smoothstep(0.,-.12,d.y));gl_FragColor=vec4(c,1.);}`});
 sky=new T.Mesh(new T.SphereGeometry(50,48,24),m);sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);pm=new T.PMREMGenerator(ren)}
function bakeEnv(){const s=new T.Scene,m=new T.Mesh(sky.geometry,sky.material);sky.material.uniforms.env.value=1;const keep=sky.material.uniforms.sc.value.clone();sky.material.uniforms.sc.value.multiplyScalar(.35);s.add(m);const rt=pm.fromScene(s,0,.1,200);sky.material.uniforms.sc.value.copy(keep);sky.material.uniforms.env.value=0;scene.environment?.dispose?.();scene.environment=rt.texture}

/* ---- arbres : géométrie de près, photo du même arbre au loin ---- */
const SP={fir:{v:['fir0','fir1'],l:'l_fir',b:'b_pine',h:[13,24]},larch:{v:['larch0','larch1'],l:'l_larch',b:'b_pine',h:[12,22]},aspen:{v:['aspen0'],l:'l_aspen',b:'b_birch',h:[9,15]},oak:{v:['oak0'],l:'l_oak',b:'b_oak',h:[8,14]},olive:{v:['olive0'],l:'l_olive',b:'b_oak',h:[4.5,7.5]},cypress:{v:['cypress0'],l:'l_fir',b:'b_pine',h:[11,18]},bush:{v:['bush0'],l:'l_olive',b:'b_oak',h:[1,2.2]}};
const cols={fir:'#6a8a5a',larch:'#a86a18',aspen:'#b98a22',oak:'#55703a',olive:'#7c8a66',cypress:'#3f5a36',bush:'#6f7c50'};
function makeTrees(){const NM=90;const oc=new T.OrthographicCamera(-.5,.5,1.02,-.02,.1,10);oc.position.set(0,0,4);
 for(const k in SP)for(const v of SP[k].v){const S=SP[k],w=Math.min(.75,GM['t_'+v+'_w']*1.12),gb=GM['t_'+v+'_b'],gl=GM['t_'+v+'_l'],t=tex[S.l],bt=tex[S.b];
  const rt=new T.WebGLRenderTarget(k==='cypress'?256:512,1024,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,anisotropy:4});oc.left=-w;oc.right=w;oc.updateProjectionMatrix();
  const s=new T.Scene;s.add(new T.Mesh(gb,new T.MeshBasicMaterial({map:bt,vertexColors:true})),new T.Mesh(gl,new T.MeshBasicMaterial({map:t,vertexColors:true,alphaTest:.3,side:T.DoubleSide})));
  ren.setRenderTarget(rt);ren.setClearColor(new T.Color(cols[k]).multiplyScalar(.5),0);ren.clear();ren.render(s,oc);ren.setRenderTarget(null);
  const pg=new T.PlaneGeometry(2*w,1.04).translate(0,.5,0);
  const hb=new T.InstancedMesh(gb,P(std({map:bt,vertexColors:true,roughness:.95}),{v:[['#include <begin_vertex>',SWAY]]}),NM),hl=new T.InstancedMesh(gl,mLeaf(t),NM);for(const m of[hb,hl]){m.castShadow=m.receiveShadow=true;m.frustumCulled=false;m.count=0;m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(NM*3).fill(1),3);scene.add(m)}
  TR[v]={hb,hl,pg,bm:mBill(rt.texture)}}
 ren.setClearColor(0,1)}

/* ---- murs, maisons, bornes ---- */
const uvBox=(x,y,z,s=.5)=>{const g=new T.BoxGeometry(x,y,z),p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv;for(let i=0;i<p.count;i++){const a=Math.abs(n.getX(i)),b=Math.abs(n.getY(i));u.setXY(i,(a>.5?p.getZ(i):p.getX(i))*s,(b>.5?p.getZ(i):p.getY(i))*s)}return g};
function join(L){let n=0,m=0;const G=L.map(g=>g.index?g.toNonIndexed():g);G.forEach(g=>n+=g.attributes.position.count);const o=new T.BufferGeometry;for(const[k,c]of[['position',3],['normal',3],['uv',2],['color',3]]){if(!G.every(g=>g.attributes[k]))continue;const a=new Float32Array(n*c);m=0;for(const g of G){a.set(g.attributes[k].array,m);m+=g.attributes[k].array.length}o.setAttribute(k,new T.BufferAttribute(a,c))}return o}
const tint=(g,c)=>{const q=new T.Color(c),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([q.r,q.g,q.b],i*3);g.setAttribute('color',new T.BufferAttribute(a,3));return g};
let PR={};
function makeProps(){
 wallM=P(std({map:tex.stone,normalMap:tex.stone_n,normalScale:new T.Vector2(1.3,1.3),roughness:.95}));
 const mV=P(std({vertexColors:true,roughness:.6}));
 /* murs salis : pied humide, coulures sous le toit */
 const WX={vp:'varying vec3 vO;',v:[['#include <begin_vertex>','#include <begin_vertex>\nvO=position;']],fp:'varying vec3 vO;uniform sampler2D tNoise;',f:[['#include <map_fragment>',`#include <map_fragment>
  {float a=texture2D(tNoise,vec2(vO.x+vO.z,vO.y*.12)*.21).r,b=texture2D(tNoise,(vO.xy+vO.zz)*.045).r;diffuseColor.rgb*=.80+.40*b;diffuseColor.rgb*=1.-.42*smoothstep(1.3,-.3,vO.y-b*1.2);diffuseColor.rgb*=1.-.22*smoothstep(.45,.75,a)*smoothstep(1.,4.,vO.y);}`]]};
 const nm=(k,n,r,o)=>P(std({map:tex[k],normalMap:tex[k+'_n'],normalScale:new T.Vector2(n,n),roughness:r}),o),gm=new T.MeshPhysicalMaterial({color:'#0a0e12',roughness:.05,metalness:.25,envMapIntensity:1.5,vertexColors:true});
 Object.assign(PR,houses({plaster:nm('plaster',.8,.95,WX),stone:nm('stone',1.3,.95,WX),wood:nm('wood',1,.8,WX),tile:nm('tile',1.2,.85),slate:nm('slate',1.2,.8),det:mV,
  glass:P(gm,{u:{uNi:NI},fp:'uniform float uNi;',f:[['#include <color_fragment>',''],['#include <emissivemap_fragment>','totalEmissiveRadiance+=uNi*step(.42,vColor.r)*vec3(3.4,1.9,.75)*(.6+.6*fract(vColor.r*7.));']]})}));
 const cy=(a,b,h,y,c)=>tint(new T.CylinderGeometry(a,b,h,20).translate(0,y,0),c);
 PR.post=[[join([cy(.065,.07,.95,.47,'#d9d7d0'),cy(.0665,.0665,.17,.76,'#a3150e'),tint(new T.SphereGeometry(.065,16,8,0,7,0,1.57).translate(0,.945,0),'#d9d7d0')]),mV]];
 const arch=new T.Shape;arch.moveTo(-.26,0);arch.lineTo(.26,0);arch.lineTo(.26,.5);arch.absarc(0,.5,.26,0,Math.PI);const e1=new T.ExtrudeGeometry(arch,{depth:.2,bevelSize:.02,bevelThickness:.02,bevelSegments:2,curveSegments:20}).translate(0,0,-.1);{const p=e1.attributes.position,a=new Float32Array(p.count*3),w=new T.Color('#d3cfc4'),y=new T.Color('#c98f08');for(let i=0;i<p.count;i+=3){const my=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3,c=my>.5?y:w;for(let j=0;j<3;j++)a.set([c.r,c.g,c.b],(i+j)*3)}e1.setAttribute('color',new T.BufferAttribute(a,3))}
 PR.borne=[[e1,mV]];
 PR.lamp=[[join([cy(.05,.085,5.2,2.6,'#20262b'),tint(new T.CylinderGeometry(.03,.03,1.3,10).rotateZ(1.45).translate(.62,5.2,0),'#20262b'),tint(new T.CylinderGeometry(.09,.24,.22,18).translate(1.25,5.12,0),'#20262b')]),mV],[new T.SphereGeometry(.13,16,10).translate(1.25,5.0,0),P(new T.MeshBasicMaterial({color:new T.Color(14,8.5,3.6)}))]];
 const mRk=P(std({map:tex.rock,roughness:.95}),{v:WPV,fp:'varying vec3 vW,vWN;'+GROUND,f:[['#include <map_fragment>','vec3 q=abs(normalize(vWN));vec3 a=texture2D(tRock,vW.zy*.28).rgb,b=texture2D(tRock,vW.xz*.28).rgb,c=texture2D(tRock,vW.xy*.28).rgb;q/=q.x+q.y+q.z;diffuseColor.rgb=(a*q.x+b*q.y+c*q.z)*gR;']]});
 /* les rochers sont instanciés : position monde avec la matrice d'instance */
 const o=mRk.onBeforeCompile;mRk.onBeforeCompile=s=>{o(s);s.vertexShader=s.vertexShader.replace('vW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);','vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(instanceMatrix)*objectNormal);')};
 for(let i=0;i<3;i++)PR['rock'+i]=[[GM['rock'+i],mRk]];
 for(const k of['t_grass','t_dry','t_lav']){const q=[0,1.05,2.1].map(a=>new T.PlaneGeometry(1,1).translate(0,.47,0).rotateY(a)),g=join(q),n=g.attributes.normal;for(let i=0;i<n.count;i++)n.setXYZ(i,0,1,0);PR[k]=[g,P(std({map:tex[k],alphaTest:.4,side:T.DoubleSide,roughness:.85,envMapIntensity:.7,alphaToCoverage:true}),{v:[['#include <begin_vertex>',TUFT]],f:[...LEAF,['#include <opaque_fragment>','outgoingLight*=.72;\n#include <opaque_fragment>']]})]}}

/* ---- construire une route ---- */
const M4=new T.Matrix4,Q=new T.Quaternion,E=new T.Euler,vS=new T.Vector3,v=new T.Vector3,CC=new T.Color;
const mx=(x,y,z,ry=0,s=1,rx=0)=>new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,0,'YXZ')),new T.Vector3(s,s,s));
export function build(road){
 if(world){scene.remove(world);world.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.userData.own){o.geometry.dispose()}})}
 R=road;trk=makeTrack(R);world=new T.Group;scene.add(world);const r=rng(R.seed+7),n=trk.n,H=R.look;hiAt=-1e9;grassAt=null;
 const u=sky.material.uniforms,col=(t,c,k=1)=>t.setRGB(c[0]*k,c[1]*k,c[2]*k);
 col(u.z.value,H.zen);col(u.h.value,H.hor);col(u.sc.value,H.sun);col(u.cc.value,H.cloud);col(u.cs.value,H.shade);col(u.g.value,H.bounce);u.s.value.set(...R.sun);u.cov.value=H.cov;u.night.value=R.night?1:0;
 col(U.uFogC.value,H.fog);col(U.uFogS.value,H.fogS);U.uFogD.value=H.dens;col(U.uSunC.value,H.light);for(const[k,c]of Object.entries({gA:H.gA,gB:H.gB,gD:H.gD,gR:H.gR,gF:H.gF}))col(U[k].value,c);U.gSnow.value.set(trk.y[60]+H.snow,60);
 sun.color.setRGB(...H.light.map(x=>x/Math.max(...H.light)));sun.intensity=Math.max(...H.light);lamp.intensity=R.night?170:0;spots.forEach(p=>p.intensity=0);bakeEnv();fin.uniforms.ex.value=H.ex;bloom.strength=R.night?.35:.13;
 /* maisons : on aplanit d'abord leur terrain */
 const lots=[],hr=rng(R.seed+31);for(let s=150;s<R.len-40;s+=mix(230,400,hr()))for(let j=0;j<3;j++){const S=s+j*24,sg=j%2?1:-1,k=R.houses[hr()*R.houses.length|0];trk.pos(S,sg*mix(19.5,24,hr()),v);if(Math.abs(trk.foot(v.x,v.z)[1])<18||lots.some(l=>Math.hypot(l.x-v.x,l.z-v.z)<21))continue;const th=trk.at(trk.th,S);lots.push({k,s:S,x:v.x,z:v.z,y:trk.at(trk.y,S)+clamp(trk.raw(v.x,v.z)-trk.at(trk.y,S),-.5,1.5),r0:9.5,r1:27,ry:Math.atan2(-sg*Math.cos(th),-sg*Math.sin(th))+(hr()-.5)*.5-(k==='mas'&&hr()<.6?Math.PI/2:0),c:mix(.82,1.04,hr())})}trk.pads=lots;
 /* trames des arbres, d'abord : elles assombrissent le sol à leur pied */
 list=[];const occ=new Map,ck=(x,z)=>Math.round(x/4)+','+Math.round(z/4);
 const plant=(sp,x,z,s,k=1)=>{if(lots.some(l=>Math.hypot(l.x-x,l.z-z)<(sp==='bush'?10.5:12.5)))return;const S=SP[sp],vr=S.v[r()*S.v.length|0],h=mix(S.h[0],S.h[1],r()**1.3)*k;list.push({v:vr,x,z,y:trk.ground(x,z)-.12,s,h,ry:r()*6.3,c:mix(.78,1.12,r()),w:mix(.92,1.06,r())});if(sp!=='bush')for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const q=ck(x+a*4,z+b*4);occ.set(q,(occ.get(q)||0)+(a||b?.10:.24))}};
 for(let s=-100;s<R.len+400;s+=R.step){const nr=r()<.42,sg=r()<.5?-1:1,d=sg*(nr?mix(11.5,24,r()):mix(20,190,r()**1.25));trk.pos(s+r()*2,d,v);const f=trk.foot(v.x,v.z);if(Math.abs(f[1])<11||f[0]>-14&&f[0]<14&&Math.abs(f[1])<17)continue;
  if(noise(v.x/60,v.z/60)+(nr?.05:0)>R.gap){plant(R.trees[r()*R.trees.length|0],v.x,v.z,s);if(r()<.5){v.x+=mix(-7,7,r());v.z+=mix(-7,7,r());if(Math.abs(trk.foot(v.x,v.z)[1])>12)plant(R.trees[r()*R.trees.length|0],v.x,v.z,s,.75)}}}
 for(let s=-80;s<R.len+120;s+=9){const d=(r()<.5?-1:1)*mix(9.8,22,r());trk.pos(s,d,v);if(Math.abs(trk.foot(v.x,v.z)[1])>9.4&&noise(v.x/30+9,v.z/30)>-.1)plant('bush',v.x,v.z,s)}
 /* terrain proche, par tranches */
 const oc=(x,z)=>1-Math.min(.62,occ.get(ck(x,z))||0),off=[0,3,6,7.4,8.6,10,12,14.5,17.5,21,25,30,36,43,52,63,77,95,118,150,195,250,310],cols=[...off.slice(1).reverse().map(a=>-a),...off],W=cols.length,DZ=3.5,z0=trk.z[0],rows=Math.floor((z0-trk.z[n-1])/DZ);
 const pt=(j,o)=>{const z=z0-j*DZ,s=trk.fromZ(z),X=trk.at(trk.x,s),q=1/Math.cos(trk.at(trk.th,s)),x=X+o*mix(q,1,smooth(20,110,Math.abs(o)));return[x,z]};
 const PH=new Float32Array((rows+1)*W*3),NN=new Float32Array((rows+1)*W*3),CO=new Float32Array((rows+1)*W*3);
 for(let j=0;j<=rows;j++)for(let i=0;i<W;i++){const[x,z]=pt(j,cols[i]),k=(j*W+i)*3;PH[k]=x;PH[k+1]=trk.ground(x,z);PH[k+2]=z;const o=oc(x,z);CO[k]=CO[k+1]=CO[k+2]=o}
 const A=new T.Vector3,B=new T.Vector3;for(let j=0;j<=rows;j++)for(let i=0;i<W;i++){const g=(a,b)=>{const k=(clamp(a,0,rows)*W+clamp(b,0,W-1))*3;return[PH[k],PH[k+1],PH[k+2]]};A.set(...g(j,i+1)).sub(B.set(...g(j,i-1)));const C=new T.Vector3(...g(j+1,i)).sub(B.set(...g(j-1,i)));A.cross(C).normalize();if(A.y<0)A.negate();A.toArray(NN,(j*W+i)*3)}
 const CH=40;for(let a=0;a<rows;a+=CH){const e=Math.min(rows,a+CH),I=[];for(let j=0;j<e-a;j++)for(let i=0;i<W-1;i++){const q=j*W+i;I.push(q,q+1,q+W,q+1,q+W+1,q+W)}const g=new T.BufferGeometry,sl=(X)=>new T.BufferAttribute(X.slice(a*W*3,(e+1)*W*3),3);g.setAttribute('position',sl(PH));g.setAttribute('normal',sl(NN));g.setAttribute('color',sl(CO));g.setIndex(I);const m=new T.Mesh(g,mGround);m.receiveShadow=true;m.userData.own=1;world.add(m)}
 /* montagnes : la même fonction de relief, en grand */
 {const cx=trk.x[n>>1],cz=(z0+trk.z[n-1])/2,LX=9000,LZ=(z0-trk.z[n-1])+9000,nx=170,nz=200,p=[],c=[],I=[],ds=[];for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=cx+(i/nx-.5)*LX,z=cz+(j/nz-.5)*LZ,D=trk.far(x,z);const ou=Math.max(0,z-z0+4,trk.z[n-1]-z+4),dd=Math.max(Math.abs(D),ou>4?330:0);ds.push(dd);p.push(x,trk.ground(x,z)-26*(1-smooth(240,330,dd)),z);c.push(1,1,1)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const q=j*(nx+1)+i;if(Math.max(ds[q],ds[q+1],ds[q+nx+1],ds[q+nx+2])<215)continue;I.push(q,q+nx+1,q+1,q+1,q+nx+1,q+nx+2)}
  const g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(I);g.computeVertexNormals();const m=new T.Mesh(g,mGround);m.userData.own=1;world.add(m)}
 /* chaussée */
 {const D=[-9.2,-7.6,-6.4,-5.4,-2.7,0,2.7,5.4,6.4,7.6,9.2],Y=[-.75,-.22,-.06,-.03,.02,.045,.02,-.03,-.06,-.22,-.75],K=D.length,SG=120;for(let a=0;a<n-1;a+=SG){const e=Math.min(n-1,a+SG),p=[],rd=[],c=[],I=[],N=[];for(let i=a;i<=e;i++){const s=i*ST-PRE,g=trk.at(trk.g,s),th=trk.at(trk.th,s);D.forEach((d,k)=>{trk.pos(s,d,v);p.push(v.x,v.y+Y[k],v.z);rd.push(d,s);const o=oc(v.x,v.z);c.push(o,o,o);N.push(Math.sin(th)*g,1,-Math.cos(th)*g)});if(i<e)for(let k=0;k<K-1;k++){const q=(i-a)*K+k;I.push(q,q+1,q+K,q+1,q+K+1,q+K)}}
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
 for(const l of lots)add(l.k,l.s,mx(l.x,l.y+.10,l.z,l.ry),new T.Color().setScalar(l.c));
 world.userData.lamps=[];if(R.night)for(let s=6;s<R.len+40;s+=46){const sg=(s-6)/46%2?1:-1;trk.pos(s,sg*7.5,v);add('lamp',s,mx(v.x,v.y-.3,v.z,-trk.at(trk.th,s)+(sg>0?Math.PI:0)));trk.pos(s,sg*6.2,v);world.userData.lamps.push([s,v.x,v.y+4.6,v.z])}
 for(const b in bag){const k=b.split('|')[0];for(const[g,m]of PR[k]){const q=new T.InstancedMesh(g,m,bag[b].length);bag[b].forEach(([m4,c],i)=>{q.setMatrixAt(i,m4);if(c)q.setColorAt(i,c)});q.castShadow=q.receiveShadow=true;q.computeBoundingSphere();world.add(q)}}
 /* arbres lointains */
 const by={};for(const t of list)(by[t.v+'|'+Math.floor(t.s/400)]??=[]).push(t);for(const b in by){const q=TR[b.split('|')[0]],m=new T.InstancedMesh(q.pg,q.bm,by[b].length);by[b].forEach((t,i)=>{M4.makeScale(t.h,t.h,t.h).setPosition(t.x,t.y,t.z);m.setMatrixAt(i,M4);m.setColorAt(i,CC.setScalar(t.c*t.c))});m.computeBoundingSphere();m.receiveShadow=false;world.add(m)}
 list.sort((a,b)=>a.s-b.s);
 /* banderoles */
 for(const[s,w]of[[-7,tr('DÉPART')],[R.len,tr('ARRIVÉE')]]){const a=new T.Group;trk.pos(s,0,a.position);a.rotation.y=-trk.at(trk.th,s);const x=document.createElement('canvas');x.width=2048;x.height=256;const y=x.getContext('2d');y.fillStyle='#a81f18';y.fillRect(0,0,2048,256);y.fillStyle='#e9e4d8';y.font='900 180px Overpass,"Trebuchet MS",sans-serif';y.textAlign='center';y.textBaseline='middle';y.fillText(w,1024,144);const t=new T.CanvasTexture(x);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  const g=new T.PlaneGeometry(13.2,1.5,40,4),p=g.attributes.position;for(let i=0;i<p.count;i++){const X=p.getX(i),Y=p.getY(i);p.setZ(i,Math.sin(X*2.1)*.05+Math.sin(X*5+Y*2)*.02);p.setY(i,Y-.10*(1-(X/6.6)**2))}g.computeVertexNormals();const bm=P(std({map:t,roughness:.7}));for(const f of[0,1]){const b=new T.Mesh(g,bm);b.position.set(0,5.4,f?-.03:.03);b.rotation.y=f*Math.PI;a.add(b)}for(const q of[-6.6,6.6]){const o=new T.Mesh(new T.CylinderGeometry(.05,.05,6.6,14),P(std({color:'#9aa0a4',metalness:.9,roughness:.35})));o.position.set(q,3,0);a.add(o)}a.traverse(o=>o.castShadow=o.receiveShadow=true);world.add(a)}
 return trk}

/* herbe au bord de la route, fabriquée par tranches de 8 m autour du joueur */
let grassAt=null;const GN=11,G8=8,GI=560,gr=[];
function grass(s){const c0=Math.floor((s-9)/G8);if(grassAt===c0)return;const k=TIERS[tier].grass;
 while(gr.length<GN){const o={c:null,m:{}};for(const t of['t_grass','t_dry','t_lav']){const m=new T.InstancedMesh(PR[t][0],PR[t][1],GI);m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(GI*3),3);m.frustumCulled=false;m.receiveShadow=true;m.count=0;scene.add(m);o.m[t]=m}gr.push(o)}
 for(let c=c0;c<c0+GN;c++){const o=gr[((c%GN)+GN)%GN];if(o.c===c&&o.w===world)continue;o.c=c;o.w=world;const r=rng(c*977+R.seed);for(const t in o.m)o.m[t].count=0;
  for(let i=0;i<GI*k;i++){const sg=r()<.5?-1:1;let d=6.35+r()**1.7*26,s=c*G8+r()*G8,t=R.tufts[r()*R.tufts.length|0],sc=mix(.35,.85,r());if(d<7.4)sc*=.55;
   if(R.lav&&d>9.5){d=9.8+Math.floor((d-9.5)/2.1)*2.1+r()*.35;t='t_lav';sc=mix(.75,1.0,r())}else if(t==='t_lav')t='t_dry';if(trk.side(s)*sg>.25&&d<7.6)continue;
   trk.pos(s,sg*d,v);const f=trk.foot(v.x,v.z);if(Math.abs(f[1])<6.3||trk.pads.some(p=>Math.abs(p.x-v.x)<9&&Math.hypot(p.x-v.x,p.z-v.z)<6.6))continue;if(!R.lav&&noise(v.x/9,v.z/9)<-.45)continue;const m=o.m[t],j=m.count++,ry=r()*6;const gy=Math.abs(f[1])<8.6?trk.at(trk.y,f[0])-mix(.03,.62,smooth(6.4,9.2,Math.abs(f[1]))):trk.ground(v.x,v.z);
   Q.setFromEuler(E.set(0,ry,0));m.setMatrixAt(j,M4.compose(v.setY(gy-.03),Q,vS.set(sc*1.25,sc,sc*1.25)));const q=R.tuftC[t==='t_lav'?1:0],l=mix(.7,1.25,r());m.setColorAt(j,CC.setRGB(q[0]*l,q[1]*l,q[2]*l))}
  for(const t in o.m){o.m[t].instanceMatrix.needsUpdate=true;o.m[t].instanceColor.needsUpdate=true}}
 grassAt=c0}
function trees(s,cx,cz){if(Math.abs(s-hiAt)<4)return;hiAt=s;const lod=U.uLod.value+5,cn={};for(const k in TR)cn[k]=0;for(const t of list){if(t.s<s-32)continue;if(t.s>s+130)break;if((t.x-cx)**2+(t.z-cz)**2>lod*lod)continue;const q=TR[t.v],i=cn[t.v];if(i>=90)continue;cn[t.v]++;Q.setFromEuler(E.set(0,t.ry,0));M4.compose(vS.set(t.x,t.y,t.z),Q,v.set(t.h*t.w,t.h,t.h*t.w));q.hb.setMatrixAt(i,M4);q.hl.setMatrixAt(i,M4);q.hl.setColorAt(i,CC.setScalar(t.c*t.c))}
 for(const k in TR){const q=TR[k];q.hb.count=q.hl.count=cn[k];q.hb.instanceMatrix.needsUpdate=q.hl.instanceMatrix.needsUpdate=q.hl.instanceColor.needsUpdate=true}}

/* ---- personnages ---- */
const ROUGH=[['#include <roughnessmap_fragment>','float roughnessFactor=vRo;']],ROV=[['#include <begin_vertex>','#include <begin_vertex>\nvRo=ro;']],vcm=(o,x={})=>P(std({vertexColors:true,...o}),{vp:'attribute float ro;varying float vRo;',v:ROV,fp:'varying float vRo;'+(x.fp||''),f:[...ROUGH,...(x.f||[])]});
const furs=[];
function furLayers(mk,len,dens,N=16){const L=[];for(let i=1;i<=N;i++){const h=i/N;const m=P(std({vertexColors:true,roughness:.8,envMapIntensity:.8}),{u:{uH:{value:h},uLen:{value:len}},vp:'attribute float ro;varying float vL;varying vec3 vR0;uniform float uH,uLen;',v:[['#include <begin_vertex>','vec3 transformed=position+normal*uLen*ro*uH+vec3(0.,-1.,.25)*uLen*ro*uH*uH*.45;vL=ro;vR0=position;']],
  fp:`varying float vL;varying vec3 vR0;uniform float uH;float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}`,f:[['#include <map_fragment>',`if(vL<.1)discard;vec3 q=vR0*${dens.toFixed(1)}+vec3(0.,uH*.5,0.);vec3 b=floor(q);float bd=9.,id=0.;for(int i=0;i<8;i++){vec3 o=vec3(float(i&1),float((i>>1)&1),float(i>>2))+floor(q-.5)-b;vec3 c=b+o;vec3 j=vec3(h3(c),h3(c+3.1),h3(c+7.7));float dd=length(q-c-j);if(dd<bd){bd=dd;id=h3(c+1.7);}}if(bd>(.62*(1.-uH*.82))||uH>.45+.55*id)discard;`],['#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=(.42+.85*uH)*(.8+.4*id);']]});const o=mk(m);o.userData.fur=i/N;o.castShadow=false;o.receiveShadow=true;L.push(o);furs.push(o)}return L}
function setFur(){const n=TIERS[tier].fur;for(const o of furs)o.userData.on=n>=16||Math.round(o.userData.fur*16)%Math.round(16/n)===0,o.visible=o.userData.on}
const NAMES=['pelvis','chest','head','thR','shR','ftR','thL','shL','ftL','uaR','faR','haR','uaL','faL','haL'],V=(x,y,z)=>new T.Vector3(x,y,z),mB=new T.Matrix4,qa=new T.Quaternion,qb=new T.Quaternion;
const frame=(d,h,q)=>{const y=d.clone().normalize(),x=y.clone().cross(h).normalize(),z=x.clone().cross(y);return q.setFromRotationMatrix(mB.makeBasis(x,y,z))};
/* la planche s'incline sur ses trucks, et les trucks braquent : avant dans le virage, arrière à l'opposé */
const deckM=(u,wh,x)=>{const m=vcm({},x),o=m.onBeforeCompile;m.onBeforeCompile=s=>{o(s);s.uniforms.uRoll=u;s.uniforms.uWh=wh;s.fragmentShader='uniform vec3 uWh;\n'+s.fragmentShader;s.vertexShader='uniform float uRoll;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 {float w=smoothstep(.058,.104,position.y),a=-uRoll*w,c=cos(a),n=sin(a);vec2 p=vec2(transformed.x,transformed.y-.066);transformed.x=p.x*c-p.y*n;transformed.y=p.x*n+p.y*c+.066;
 float b=-sign(position.z)*uRoll*.62*(1.-w),tz=sign(position.z)*.325,zz=transformed.z-tz,xx=transformed.x;transformed.x=xx*cos(b)+zz*sin(b);transformed.z=tz-xx*sin(b)+zz*cos(b);}`)};return m};
export class Rider{constructor(kind){this.kind=kind;this.g=new T.Group;scene.add(this.g);const j=this.j={};const js=J['j_'+kind];for(const k in js)j[k]=js[k].map(a=>V(...a));
  this.bones=NAMES.map(k=>{const b=new T.Bone;b.position.copy(j[k][0]);this.g.add(b);return b});this.g.updateMatrixWorld(true);const sk=this.sk=new T.Skeleton(this.bones);this.rest={};for(const k of NAMES){const d=j[k][1].clone().sub(j[k][0]);this.rest[k]=frame(d,this.hint0(k),new T.Quaternion).invert()}
  const mk=(m)=>{const o=this.body=new T.SkinnedMesh(GM[kind].clone(),m);o.frustumCulled=false;o.castShadow=o.receiveShadow=true;this.g.add(o);o.bind(sk,new T.Matrix4);return o};
  const weave={fp:'varying vec3 vR0;uniform sampler2D tNoise;',f:[['#include <normal_fragment_maps>','{vec2 a=vR0.xy*vec2(9.,9.)+vR0.z*7.;vec3 t=texture2D(tNoise,a).rgb-.5,t2=texture2D(tNoise,a*7.).rgb-.5;normal=normalize(normal+vec3(t.g,t.r,0.)*.16*vRo+vec3(t2.b,t2.g,0.)*.12*vRo);}']]};
  {const m=vcm({},weave),o=m.onBeforeCompile;m.onBeforeCompile=s=>{o(s);s.vertexShader='varying vec3 vR0;\n'+s.vertexShader.replace('vRo=ro;','vRo=ro;vR0=position;')};mk(m);
   const hd=this.bones[2],h=[j.head[0].x,j.head[0].y,j.head[0].z],sh=this.helmet=new T.Mesh(GM['helmet_'+kind].clone(),P(new T.MeshPhysicalMaterial({vertexColors:true,roughness:.38,clearcoat:1,clearcoatRoughness:.06}))),vi=new T.Mesh(GM['visor_'+kind],P(new T.MeshPhysicalMaterial({color:'#08090b',roughness:.06,metalness:.35,clearcoat:1,envMapIntensity:1.5})));for(const m of[sh,vi]){m.position.set(-h[0],-h[1],-h[2]);m.castShadow=m.receiveShadow=true;hd.add(m)}}
  if(GM['hair_'+kind]||kind==='lena'){const h=j.head[0],m=this.hair=new T.Mesh(GM.hair,vcm({}));m.position.set(0,1.63*.955-.085-h.y,.125-h.z);m.castShadow=m.receiveShadow=true;this.bones[2].add(m);this.hx=this.hz=this.hvx=this.hvz=0}
  this.board=new T.Group;const bm=new T.Mesh(GM.board,deckM(this.uR={value:0},this.uW={value:new T.Color},{f:[['#include <color_fragment>','#include <color_fragment>\nif(vColor.r>.97&&vColor.b>.97)diffuseColor.rgb=uWh;']]}));bm.receiveShadow=true;const ds=new T.Mesh(new T.BoxGeometry(.24,.02,.98),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}));ds.position.y=.112;ds.castShadow=true;ds.scale.set(.96,.3,.94);this.board.add(bm,ds);this.g.add(this.board);
  this.t=kind==='hugo'?0:3;this.cr=this.cv=this.ln=this.ar=this.pw=this.bw=this.lr=this.lk=this.bump=this.bV=0;this.len=k=>j[k][0].distanceTo(j[k][1]);
  this.legA=j.thR[0].distanceTo(j.shR[0]);this.legB=j.shR[0].distanceTo(j.ankR||j.shR[1]);this.dye()}
 /* tenue : rouge pour toi, bleue pour l'adversaire */
 dye(blue=false){for(const[g,k]of[[this.body.geometry,this.kind],[this.helmet.geometry,'helmet_'+this.kind]]){const a=GM[k].attributes.color.array,o=g.attributes.color.array;for(let i=0;i<a.length;i+=3){const R=a[i],G=a[i+1],B=a[i+2],red=blue&&R>30&&R>G*2.6;o[i]=red?G*.7:R;o[i+1]=red?R*.36:G;o[i+2]=red?Math.min(255,R*.95):B}g.attributes.color.needsUpdate=true}this.uW.value.setRGB(...(blue?[.03,.20,.48]:[.55,.05,.03]))}
 hint0(k){return k.startsWith('ft')?V(0,1,0):V(0,0,-1)}
 set(k,a,b,h){(this.seg??={})[k]=[a.clone(),b.clone()];const i=NAMES.indexOf(k),o=this.bones[i];o.position.copy(a);frame(b.clone().sub(a),h,o.quaternion).multiply(this.rest[k])}
 ik(a,b,l1,l2,pole){const d=b.clone().sub(a);let L=d.length();const m=(l1+l2)*.998;if(L>m){d.multiplyScalar(m/L);L=m;b.copy(a).add(d)}d.normalize();const c=clamp((l1*l1+L*L-l2*l2)/(2*l1*L),-1,1),p=pole.clone().addScaledVector(d,-pole.dot(d)).normalize();return a.clone().addScaledVector(d,l1*c).addScaledVector(p,l1*Math.sqrt(1-c*c))}
 pose(dt,{crouch,beta=0,lean,speed,look=0,push=0,brake=0,rough=0,air=0,fall=0}){this.t+=dt;const j=this.j,H=true,e=1-Math.exp(-dt*8),t=this.t;
  /* flexion : ressort peu amorti, le corps se tasse et se relève au lieu de se figer */
  for(let i=0,n=Math.max(1,Math.ceil(dt/.012)),h=dt/n;i<n;i++){this.cv+=(70*(crouch-this.cr)-12.5*this.cv)*h;this.cr+=this.cv*h;const jolt=(hash(Math.floor(t*31+i),7)-.5)*Math.min(speed,30)*(rough?1.5:.32);this.bV+=(-260*this.bump-17*this.bV+jolt)*h;this.bump+=this.bV*h}
  const lr=dt>0?(lean-this.ln)/dt:0;this.lr+=(clamp(lr,-4,4)-this.lr)*e;this.ln=lean;this.ar+=(air-this.ar)*e;this.lk+=(look-this.lk)*(1-Math.exp(-dt*4));
  this.pw+=((push>0?1:0)-this.pw)*(1-Math.exp(-dt*9));this.bw+=((brake?1:0)-this.bw)*(1-Math.exp(-dt*7));
  const s=clamp(Math.abs(beta)/1.25,0,1.1),K=this.pw*(1-s),BR=this.bw*(1-s)*(1-K),c=clamp(this.cr*(1-s*.7)*(1-K)*(1-.6*BR),-.1,1.15),bob=Math.sin(t*2.1)*.006*(speed<2?1:.4)+this.bump;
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
  for(const[q,a,o]of[['L',aF,mix(.62,.95,K)],['R',aB,mix(.12,.98,Math.max(K*(ph<.85?1:smooth(1,.85,ph)),BR))]]){const h=ho('th'+q),fd=F.clone().lerp(V(0,0,-1).lerp(ro(0,0,-1),1-K),o).normalize(),pole=fd.clone().add(V(0,.35,0)).add(ro(0,0,q==='L'?-.25:.12+.25*c)),k=this.ik(h,a,l1,l2,pole);this.set('th'+q,h,k,pole);this.set('sh'+q,k,a,pole);const f0=a.clone().add(V(0,H?-.022:-.0,0));const r0=j['ft'+q][0],base=a.clone().addScaledVector(fd,-(r0.z-j['sh'+q][1].z)).add(V(0,r0.y-j['sh'+q][1].y,0));this.set('ft'+q,base,base.clone().addScaledVector(fd,.13).add(V(0,H?-.01:-.005,0)),V(0,1,0))}
  const u1=j.uaR[0].distanceTo(j.faR[0]),u2=j.faR[0].distanceTo(j.haR[0]),AL=u1+u2;
  for(const[q,sg]of[['L',-1],['R',1]]){const sh=at(j['ua'+q][0]);let ha=sh.clone().addScaledVector(cR,sg*AL*.46).addScaledVector(cF,AL*.22).add(V(0,-AL*.62+Math.sin(t*1.9+sg)*.012,sg<0?-.06:.05));
   ha.lerp(hipC.clone().addScaledVector(cF,-.10).addScaledVector(cR,sg*.05).add(V(0,H?.17:.12,H?.02:.05)),c);ha.lerp(q==='R'?V(hipC.x+.12*Math.sign(beta||1),H?.045:.12,hipC.z+(H?.62:.26)):sh.clone().addScaledVector(cR,-.72*AL).add(V(0,.42*AL,-.35*AL)),s);/* bras en balancier : l'extérieur monte dans le virage, ils alternent pendant la poussée */{const o=clamp(-lean*sg*C,-.6,.6)*(1-c*.8)*(1-s);ha.addScaledVector(cR,sg*AL*(Math.abs(lean)*.32+Math.max(0,o)*.35)*(1-c*.8)).add(V(0,AL*(Math.max(0,o)*.85+Math.abs(lean)*.16),0));const q2=Math.cos(ph*6.283-1.2)*sg*K;ha.add(V(0,AL*.20*Math.abs(q2),AL*.55*q2));ha.add(V(0,-this.bump*1.2-this.cv*.01,0))}ha.lerp(sh.clone().addScaledVector(cR,sg*AL*.72).add(V(0,AL,0)),this.ar);
   const pole=V(0,-.7,.2).addScaledVector(cR,sg*.75).addScaledVector(cF,-.55).add(V(0,c*1.1,0)),el=this.ik(sh,ha,u1,u2,pole);this.set('ua'+q,sh,el,cF);this.set('fa'+q,el,ha,cF);this.set('ha'+q,ha,ha.clone().add(ha.clone().sub(el)),cF)}
  /* la queue de cheval pend, flotte avec la vitesse et part à l'opposé des virages */
  if(this.hair){for(let i=0,n=Math.max(1,Math.ceil(dt/.012)),q=dt/n;i<n;i++){const w=clamp(speed/24,0,1),X=-(w*1.05+Math.sin(t*13)*.07*w)+.45*c,Z=-lean*.5-this.lr*.10+Math.sin(t*8.3)*.10*w;this.hvx+=(75*(X-this.hx)-9*this.hvx)*q;this.hx+=this.hvx*q;this.hvz+=(75*(Z-this.hz)-8*this.hvz)*q;this.hz+=this.hvz*q}this.hair.rotation.set(this.hx,0,this.hz)}
  this.fall=fall}
 /* pose lue sur le pantin de la chute */
 rag(f){const p=f.p,v=n=>V(p[n].x,p[n].y,p[n].z),sub=(a,b)=>v(a).sub(v(b)),pu=sub('che','pel').normalize(),pf=pu.clone().cross(sub('hiR','hiL')).normalize(),cu=sub('nec','che').normalize(),cf=cu.clone().cross(sub('shR','shL')).normalize(),pel=v('pel');
  this.set('pelvis',pel,pel.clone().add(pu),pf);this.set('chest',v('che'),v('che').add(cu),cf);this.set('head',v('nec'),v('top'),cf);
  for(const q of['R','L']){const k=v('kn'+q),bend=k.clone().sub(v('hi'+q).add(v('an'+q)).multiplyScalar(.5)),h=bend.lengthSq()>.0009?bend:pf;this.set('th'+q,v('hi'+q),k,h);this.set('sh'+q,k,v('an'+q),h);const a=v('an'+q),d=v('to'+q).sub(a).normalize(),base=a.clone().addScaledVector(d,.02);this.set('ft'+q,base,base.clone().add(d),k.clone().sub(a));
   const e=v('el'+q),w=v('wr'+q);this.set('ua'+q,v('sh'+q),e,cf);this.set('fa'+q,e,w,cf);this.set('ha'+q,w,w.clone().add(w.clone().sub(e)),cf)}
  this.uR.value=0;const b=f.b;this.board.position.set(b.x,b.y-.055,b.z);this.board.rotation.set(b.rx,b.ry,b.rz,'YXZ');if(this.hair)this.hair.rotation.x+=(-f.speed*.05-this.hair.rotation.x)*.1}
 snap(){this.sn=this.bones.concat(this.board).map(b=>[b.position.clone(),b.quaternion.clone()])}
 /* du sol à la planche : k va de 0 (couché) à 1 (debout) */
 rise(k){const L=this.bones.concat(this.board);L.forEach((b,i)=>{const bd=i===L.length-1,w=bd?smooth(0,.45,k):smooth(.05,1,k),[p,q]=this.sn[i];b.position.lerpVectors(p,b.position,w);if(bd)b.position.y+=Math.sin(Math.min(1,k*2.2)*3.14)*.10;const t=b.quaternion.clone();b.quaternion.slerpQuaternions(q,t,w)})}
 place(trk,s,d,psi=0){trk.pos(s,d,this.g.position);this.g.position.y+=.045-Math.min(.075,Math.abs(d)*.0085);this.g.rotation.set(0,0,0);E.set(-Math.atan(trk.at(trk.g,s)*Math.cos(psi)),-trk.at(trk.th,s)-psi,0,'YXZ');this.g.quaternion.setFromEuler(E);if(this.fall){this.g.quaternion.multiply(qa.setFromAxisAngle(vS.set(.75,0,-.66).normalize(),this.fall));this.g.position.y+=Math.sin(Math.min(Math.PI,this.fall/2))*.55}}}

/* ---- moutons et voitures ---- */
export function makeSheep(i){const g=GM['sheep'+(i%3?1:0)],o=new T.Group;mSheep??=vcm({roughness:.95});const b=new T.Mesh(g,mSheep);b.castShadow=b.receiveShadow=true;o.add(b);if(!wool[i%3?1:0]){const n=furs.length;wool[i%3?1:0]=furLayers(m=>new T.Mesh(g,m),.05,64).filter((_,k)=>k%2);furs.length=n}for(const l of wool[i%3?1:0])o.add(new T.Mesh(g,l.material));return o}
let mSheep;const wool=[];
const PAINT={hatch:[[.40,.018,.015],[.62,.62,.60],[.02,.07,.20],[.42,.20,.02]],suv:[[.035,.045,.05],[.30,.31,.32],[.05,.10,.08]],van:[[.68,.68,.66],[.10,.20,.34]]},KIND=['hatch','suv','van','hatch','suv','hatch','van'],GEAR={hatch:[-1.28,1.25,.325,.775],suv:[-1.40,1.36,.372,.815],van:[-1.62,1.55,.350,.855]},seen={};
export function makeCar(i){const k=KIND[i%7],n=seen[k]=(seen[k]??-1)+1,c=PAINT[k][n%PAINT[k].length],o=new T.Group;o.rotation.order='YXZ';o.userData.van=k==='van';
 const m=P(new T.MeshPhysicalMaterial({map:tex['c_'+k],roughnessMap:tex['c_'+k+'_m'],bumpMap:tex['c_'+k+'_b'],bumpScale:.7,clearcoat:1,clearcoatRoughness:.05,envMapIntensity:1.15}),{u:{uP:{value:new T.Color(...c)},uNi:NI},fp:'uniform vec3 uP;uniform float uNi;',f:[
  ['#include <color_fragment>','vec4 cm=texture2D(roughnessMap,vMapUv);diffuseColor.rgb=mix(diffuseColor.rgb,uP*diffuseColor.rgb,smoothstep(.35,.65,cm.r));'],['#include <roughnessmap_fragment>','float roughnessFactor=cm.g;'],['#include <metalnessmap_fragment>','float metalnessFactor=smoothstep(.35,.65,cm.r)*.30;'],
  ['#include <emissivemap_fragment>','totalEmissiveRadiance+=smoothstep(.75,.95,cm.b)*vec3(1.,.97,.88)*mix(1.6,11.,uNi)+smoothstep(.3,.45,cm.b)*(1.-smoothstep(.55,.7,cm.b))*vec3(1.,.02,.01)*mix(.22,2.6,uNi);']]});
 const b=new T.Mesh(GM[k],m);b.castShadow=b.receiveShadow=true;o.add(b);mWheel??=vcm({metalness:.15});const[z0,z1,R,X]=GEAR[k];o.userData.R=R;o.userData.w=[];for(const z of[z0,z1])for(const s of[-1,1]){const w=new T.Mesh(GM.wheel,mWheel);w.position.set(s*X,R,z);w.scale.setScalar(R/.324);if(s<0)w.scale.x*=-1;w.receiveShadow=true;o.add(w);o.userData.w.push(w)}
 scene.add(o);return o}
let mWheel;

/* fumée de gomme et traces */
const sm=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),r=rng(3);for(let i=0;i<60;i++){const a=r()*7,d=r()*24,q=14+r()*22,X=64+Math.cos(a)*d,Y=64+Math.sin(a)*d,g=x.createRadialGradient(X,Y,0,X,Y,q);g.addColorStop(0,'rgba(255,255,255,.10)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)}return new T.CanvasTexture(c)})();
const puffs=Array.from({length:34},()=>{const m=new T.Sprite(new T.SpriteMaterial({map:sm,transparent:true,opacity:0,depthWrite:false}));m.visible=false;scene.add(m);return{m,l:0}});let pi=0;
export function puff(p){const o=puffs[pi++%34];o.l=1;o.m.visible=true;o.m.position.copy(p);o.m.position.y+=.12;o.m.material.rotation=Math.random()*6;const c=R.look.fog;o.m.material.color.setRGB(c[0]*1.1+.05,c[1]*1.1+.05,c[2]*1.1+.05)}
const marks=new T.InstancedMesh(new T.PlaneGeometry(.042,1).rotateX(-Math.PI/2),P(std({color:'#050505',transparent:true,opacity:.42,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3})),1600);marks.frustumCulled=false;marks.receiveShadow=true;marks.count=0;scene.add(marks);let mi=0;
export function mark(s,d,l,a){trk.pos(s,d,v);v.y+=.052-Math.min(.075,Math.abs(d)*.0085);marks.setMatrixAt(mi++%1600,M4.compose(v,Q.setFromEuler(E.set(-Math.atan(trk.at(trk.g,s)),-trk.at(trk.th,s)-a,0,'YXZ')),vS.set(1,1,l)));marks.count=Math.min(1600,mi);marks.instanceMatrix.needsUpdate=true}
export function clearFx(){mi=0;marks.count=0;for(const p of puffs){p.l=0;p.m.visible=false}}

/* ---- image ---- */
const sd=new T.Vector3,ctr=new T.Vector3;
export function render(dt,s,d,speed){U.uT.value+=dt;U.uCam.value.copy(cam.position);cam.updateMatrixWorld();sd.set(...R.sun).normalize();U.uSunV.value.copy(sd).transformDirection(cam.matrixWorldInverse);NI.value=R.night?1:0;
 grass(s);trees(s,cam.position.x,cam.position.z);
 for(const p of puffs)if(p.l>0){p.l-=dt*.85;p.m.scale.setScalar(.45+(1-p.l)*1.9);p.m.position.y+=dt*.45;p.m.material.opacity=Math.max(0,p.l)*.26;if(p.l<=0)p.m.visible=false}
 const B=TIERS[tier].box;trk.pos(s+B*.55,0,ctr);const tx=2*B/TIERS[tier].shadow;/* ombre calée sur ses texels, sinon elle scintille */sun.position.copy(sd).multiplyScalar(200);sun.target.position.set(0,0,0);sun.updateMatrixWorld();mB.lookAt(sun.position,sun.target.position,V(0,1,0));const inv=qa.setFromRotationMatrix(mB).clone().invert();ctr.applyQuaternion(inv);ctr.x=Math.round(ctr.x/tx)*tx;ctr.y=Math.round(ctr.y/tx)*tx;ctr.applyQuaternion(qa);sun.target.position.copy(ctr);sun.position.copy(ctr).addScaledVector(sd,200);sun.target.updateMatrixWorld();
 if(R.night){trk.pos(s+.9,d,lamp.position);lamp.position.y+=1.5;trk.pos(s+24,d*.6,lamp.target.position);const L=world.userData.lamps.filter(l=>l[0]>s-22).slice(0,3);spots.forEach((p,i)=>{const l=L[i];p.intensity=l?70:0;if(l)p.position.set(l[1],l[2],l[3])})}
 fin.uniforms.sp.value=clamp((speed-13)/17,0,1)*.05;comp.render(dt)}
export const dispDist=(o,x)=>o.children.forEach((c,i)=>{if(i)c.visible=x<32&&(tier==='haute'||i%2)});
