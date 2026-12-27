/* Règle la définition selon la fluidité mesurée. Baisse vite, vérifie que cela sert, remonte prudemment.
   lower() et raise() renvoient false quand il n'y a plus rien à changer. */
export function governor({lower,raise}){
 const SLOW=.0215,GOOD=.0185;let ema=1/60,bad=0,good=0,skip=2,before=0,steps=0,wait=15,raised=1e9,off=0,lock=120;
 return{
  /* chargement, changement de route : les images longues qui suivent ne comptent pas */
  settle(t=2){skip=Math.max(skip,t);bad=good=steps=0;ema=1/60},
  tick(real){
   if(!(real>0)||real>.4)return;if(skip>0){skip-=Math.min(real,.1);return}
   ema+=(real-ema)*Math.min(1,real*4);raised+=real;if(off>0)off-=real;
   if(ema>SLOW){good=0;bad+=real;if(bad<1.2||off>0)return;bad=0;
    if(!steps||ema<before*.93){before=ema;steps=0}
    if(raised<30){wait=Math.min(wait*3,400);raised=1e9}
    /* trois crans sans aucun gain : ce n'est pas la carte graphique qui limite (écran à 30 images/s, économie d'énergie). On rend la netteté */
    if(steps>2||!lower()){if(steps>2)while(steps-->0)raise();steps=0;off=lock;lock*=2}else{steps++;skip=.3}
   }else{bad=Math.max(0,bad-real);if(!bad)steps=0;if(ema>=GOOD)good=0;else if((good+=real)>wait){good=0;if(raise()){raised=0;skip=.3}}}}}}
