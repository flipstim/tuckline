/* Textes du jeu. Le français est la clé ; pour corriger une traduction, change la valeur en face. % est remplacé à l'affichage. */
const EN={
 'Gauche':'Left','Droite':'Right','Schuss':'Tuck','Glisse':'Slide','Pause':'Pause','Menu':'Menu',
 'Trois cols, une planche, et':'Three mountain passes, one board, and','qui veut arriver avant toi.':'trying to beat you down.',
 'Homme':'Man','Femme':'Woman','Partir':'Ride','Plein écran':'Full screen','tourner':'steer','schuss':'tuck','frein au pied':'foot brake','espace':'space','glisser dans les virages':'slide through bends','vue':'view','pause':'pause',
 'Frein':'Brake','Élan':'Boost','élan':'boost','Aspiration':'Slipstream','Élan prêt !':'Boost ready!','touche E pour accélérer':'press E to speed up','touche Élan pour accélérer':'tap Boost to speed up','bouton Y pour accélérer':'press Y to speed up','Reste derrière ton adversaire : l’aspiration te fait accélérer.':'Stay behind your rival: the slipstream speeds you up.','Frôle, glisse et double pour remplir l’élan, puis dépense-le en ligne droite.':'Skim cars, slide and overtake to fill your boost, then spend it on a straight.',
 'images/s':'fps','creux':'low','Images/s : oui':'FPS: on','Images/s : non':'FPS: off',
 'Facile':'Easy','Normale':'Normal','Difficile':'Hard','Difficulté':'Difficulty','son':'sound','Musique : oui':'Music: on','Musique : non':'Music: off',
 'Reprendre':'Resume','Recommencer':'Restart','Redescendre':'Ride again','Changement de route…':'Changing road…','On monte au col…':'Heading up to the pass…',
 'Accroupis-toi en ligne droite, relève-toi avant le virage : en schuss, on ne tourne presque pas.':'Tuck on the straights and stand up before the bend: you can barely turn in a tuck.','Relève-toi !':'Stand up!','en schuss, on ne tourne presque pas':'you can barely turn in a tuck','Dans une épingle, lance une glisse pour tourner plus serré.':'In a hairpin, throw a slide to turn tighter.','Frôle les voitures sans les toucher : ça rapporte des points.':'Skim past cars without touching them: it scores points.','Les moutons ont toujours priorité.':'Sheep always have right of way.','Trop dur ? Le mode Facile t’aide à tenir les virages.':'Too hard? Easy mode helps you hold the bends.',
 'Ton personnage':'Your rider','Choix de la route':'Choose a road','Descente en longboard':'Downhill longboarding',
 'Mélèzes':'Larches','Lavandes':'Lavender','Lune':'Moonlight','Réglages':'Settings','contre %':'against %','glisser':'slide',
 'Col des Mélèzes':'Larch Pass','Piste facile, épingles et chicanes':'Easy road, hairpins and chicanes','Côte des Lavandes':'Lavender Hill','Piste moyenne, 7 lacets à 180°':'Medium road, 7 switchbacks','Lacets de la Lune':'Moonlight Hairpins','Piste très dure, 17 lacets à 180°':'Very hard road, 17 switchbacks',
 'DÉPART':'START','ARRIVÉE':'FINISH','Dévale !':'Drop in!','Départ parfait !':'Perfect start!','Bon départ':'Good start','Trop tôt !':'Too early!','appuie sur ↑ pile au signal':'press ↑ right on the signal','touche Schuss pile au signal':'tap Tuck right on the signal','bouton A pile au signal':'press A right on the signal','Appuie sur schuss pile au signal pour un départ parfait.':'Hit tuck right on the signal for a perfect start.','Dans le décor !':'Off the road!','Énorme glisse !':'Huge slide!','Belle glisse':'Nice slide','Klaxon !':'Honk!','Pare-chocs !':'Bumper!','Bêêê !':'Baaa!','Chantier !':'Roadworks!','Ras la portière':'Close pass',
 'Hugo doublé':'Passed Hugo','Léna doublée':'Passed Léna','% te double':'% passes you','Tu as battu % !':'You beat %!','% gagne':'% wins',
 '% m derrière':'% m behind','% m devant':'% m ahead','nouveau record':'new record','record %':'record %','Record %':'Record %','points':'points','vitesse max':'top speed','voitures frôlées':'close passes','chutes':'crashes','chute':'crash',
 'Qualité : haute':'Quality: high','Qualité : légère':'Quality: light','Voitures : oui':'Cars: on','Voitures : non':'Cars: off','Son : oui':'Sound: on','Son : non':'Sound: off',
 'L’affichage 3D s’est interrompu. Recharge la page.':'The 3D display stopped. Reload the page.',
 'Le jeu n’a pas pu démarrer. Il a besoin de WebGL 2 et d’une connexion pour charger ses décors. Recharge la page pour réessayer.':'The game could not start. It needs WebGL 2 and a connection to load its scenery. Reload the page to try again.'};
let lang='fr';
export const getLang=()=>lang;
export const tr=(s,v)=>{const t=lang==='en'?EN[s]??s:s;return v===undefined?t:t.replace('%',v)};
/* textes écrits dans la page : on garde l'original de chacun */
const nodes=[],attrs=[];
export function setLang(l){lang=l;document.documentElement.lang=l;
 if(!nodes.length){const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode,k=n.data.replace(/\u00a0/g,' ').trim();if(k in EN)nodes.push([n,n.data,k])}for(const e of document.querySelectorAll('[aria-label]'))attrs.push([e,e.getAttribute('aria-label')])}
 for(const[n,o,k]of nodes)if(n.isConnected){const a=o.match(/^\s*/)[0],b=o.match(/\s*$/)[0];n.data=a+tr(k)+b}
 for(const[e,k]of attrs)e.setAttribute('aria-label',tr(k))}
