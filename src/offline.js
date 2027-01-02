/* Installe la copie hors connexion (sw.js) une fois le jeu chargé, et prévient quand une nouvelle version attend */
const local=/^(localhost|127\.|\[::1\]|.*\.localhost$)/.test(location.hostname);
/* ready : tout est là pour jouer sans réseau ; update(go) : go() recharge le jeu dans sa nouvelle version */
export async function offline({ready,update}){
 const sw=navigator.serviceWorker;/* en local, les fichiers servis restent ceux du disque */
 if(!sw||document.querySelector('meta[name=apercu]')||local&&!window.devaleHorsLigne)return;
 try{const reg=await sw.register('./sw.js',{updateViaCache:'none'});
  const offer=()=>{const w=reg.waiting;if(!w||!reg.active)return;update(()=>{const n=reg.waiting;if(!n)return location.reload();n.addEventListener('statechange',()=>{if(n.state==='activated')location.reload()});n.postMessage('go')})};
  const watch=w=>w?.addEventListener('statechange',()=>{if(w.state==='installed')offer()});
  offer();watch(reg.installing);reg.addEventListener('updatefound',()=>watch(reg.installing));
  /* register ne cherche pas toujours une nouvelle version : on la demande */if(reg.active)reg.update().catch(()=>{});
  sw.ready.then(ready);
  /* posé sur l'écran d'accueil, le jeu reste ouvert des jours : on regarde de nouveau en y revenant */
  if(matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches)navigator.storage?.persist?.().catch(()=>{});
  let at=Date.now();document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-at>36e5){at=Date.now();reg.update().catch(()=>{})}})
 }catch(e){console.warn('hors connexion indisponible',e)}}
