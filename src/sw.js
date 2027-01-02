/* Jeu hors connexion : garde une copie de tous les fichiers, et la sert d'abord.
   La liste est écrite par hack/precache.py : ne pas la modifier à la main. Une seule empreinte qui change suffit à faire une nouvelle version. */
const FILES = {
 "./a/asphalt.jpg": "cd72a8e251dc6286",
 "./a/asphalt_n.jpg": "d6643dc92e1b349e",
 "./a/b_birch.jpg": "df6a015e4dc6ef6e",
 "./a/b_oak.jpg": "25679a9d524ac489",
 "./a/b_pine.jpg": "1ea74223e075ccd4",
 "./a/c_hatch.jpg": "8709b2e8ba615259",
 "./a/c_hatch_b.jpg": "f84f0f9430f3eaac",
 "./a/c_hatch_m.png": "86466f5950b20a91",
 "./a/c_suv.jpg": "e7f9fc8fddab3086",
 "./a/c_suv_b.jpg": "ea861a84aba037ce",
 "./a/c_suv_m.png": "8e44b660910b67e3",
 "./a/c_van.jpg": "23b984b101b53886",
 "./a/c_van_b.jpg": "93a1861ff7e76ad0",
 "./a/c_van_m.png": "e152f8d0c08a128e",
 "./a/card_blanc.webp": "3c73a8796beffd6c",
 "./a/card_corniche.webp": "e21f458dbac10692",
 "./a/card_lavandes.webp": "f08c5b9e58295d02",
 "./a/card_lune.webp": "f08e265545a4f8f7",
 "./a/card_melezes.webp": "e59905c180d9fd9c",
 "./a/dirt.jpg": "cff97f9c58e270f6",
 "./a/grass.jpg": "63f7977632662423",
 "./a/l_aspen.webp": "453b2ad57e509a8c",
 "./a/l_fir.webp": "fde348e158dc38cc",
 "./a/l_larch.webp": "c81fe1e82604306a",
 "./a/l_oak.webp": "82137da18bc55758",
 "./a/l_olive.webp": "b20dbba91a3bcbdb",
 "./a/load.webp": "20e3667ccd96aa63",
 "./a/load_v.webp": "0b46a5063c7cfd83",
 "./a/models.json": "cabdac7365242e33",
 "./a/noise.png": "f3d46acf6d2b1ec3",
 "./a/plaster.jpg": "128f54d442be1b4c",
 "./a/plaster_n.jpg": "4a4872fb4c0a5c13",
 "./a/rock.jpg": "4074c6159a2e3c78",
 "./a/rock_n.jpg": "f7047246d2ffdf3c",
 "./a/sky_clear.webp": "3d43142879d28a1d",
 "./a/sky_cloud.webp": "1bf624e557a199ba",
 "./a/sky_dawn.webp": "72657b40acbb3f70",
 "./a/slate.jpg": "ea996c5b355ee8c3",
 "./a/slate_n.jpg": "fc1718e066641052",
 "./a/stone.jpg": "c41d385415ce8357",
 "./a/stone_n.jpg": "be1f10d3f61a9753",
 "./a/t_dry.webp": "2bae5bc47124ace3",
 "./a/t_grass.webp": "d794af58b9d4d05d",
 "./a/t_lav.webp": "5c5632d0cee460c3",
 "./a/tile.jpg": "7eaf0b0820e3cc3e",
 "./a/tile_n.jpg": "90431f8261db6847",
 "./a/wear.jpg": "8d5933b022407cab",
 "./a/wood.jpg": "b4691c58342cedb4",
 "./a/wood_n.jpg": "b49d0698a08e460f",
 "./apple-touch-icon.png": "c0e8be7374159f73",
 "./ecole.js": "0703cbb58dc379f4",
 "./fall.js": "48707550e3b8e1ba",
 "./favicon.ico": "4c35329d5151b941",
 "./feel.js": "4f220366f445ec6a",
 "./fete.js": "d8a998367c67bceb",
 "./fonts/overpass-latin-wght.woff2": "3d4945e84023b8c3",
 "./gfx.js": "89095897a0938bc9",
 "./ghost.js": "1a74bbb0bdbf5322",
 "./houses.js": "35b926fe5ac74af4",
 "./icon-192.png": "a9de1df80e098def",
 "./icon-512.png": "7f2fd098247cd09c",
 "./icon-maskable-512.png": "0ac18716763b0dc8",
 "./icon.svg": "1f75935ce1b8556d",
 "./": "85b03f968d899696",
 "./lib/addons/postprocessing/EffectComposer.js": "d234e578618fa816",
 "./lib/addons/postprocessing/MaskPass.js": "328cf7db0da5d9be",
 "./lib/addons/postprocessing/Pass.js": "b3c6128340eaa37e",
 "./lib/addons/postprocessing/RenderPass.js": "1c90c085312871c4",
 "./lib/addons/postprocessing/ShaderPass.js": "3b28a1ee27e0eb96",
 "./lib/addons/postprocessing/UnrealBloomPass.js": "8f09315c0cec117a",
 "./lib/addons/shaders/CopyShader.js": "4e3346db194db56a",
 "./lib/addons/shaders/LuminosityHighPassShader.js": "3d841cc594a0c176",
 "./lib/build/three.module.min.js": "3e690ac7d180b0aa",
 "./main.js": "53981eb293cb1ff4",
 "./offline.js": "748f25b8ffa82760",
 "./places.js": "e7c3042733cbb6a2",
 "./quality.js": "e565c6ab8091c600",
 "./site.webmanifest": "037763f1ca2d9674",
 "./sound.js": "667dc605869904c3",
 "./text.js": "54c4181e3a4dbca1",
 "./track.js": "63538325b86b8196"
};
const PRE = 'tuckline-', LIST = './.liste';
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = h * 33 ^ s.charCodeAt(i); return (h >>> 0).toString(36); };
const NAME = PRE + hash(JSON.stringify(FILES));

/* une installation coupée reprend où elle en était, et une mise à jour ne télécharge que ce qui a changé */
async function install() {
  const cache = await caches.open(NAME), old = [];
  await cache.put(LIST, new Response(JSON.stringify(FILES)));
  for (const n of await caches.keys()) if (n.startsWith(PRE) && n !== NAME) {
    const c = await caches.open(n), l = await (await c.match(LIST))?.json();
    if (l) old.push([c, l]);
  }
  const todo = Object.entries(FILES), one = async ([url, h]) => {
    if (await cache.match(url)) return;
    for (const [c, l] of old) if (l[url] === h) { const r = await c.match(url); if (r) return cache.put(url, r); }
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok || r.redirected) throw Error(url + ' ' + r.status);
    /* pendant un déploiement, un serveur peut encore rendre l'ancien code : on ne mélange jamais deux versions */
    if (url.endsWith('.js')) {
      const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()));
      if (!Array.from(d, b => b.toString(16).padStart(2, '0')).join('').startsWith(h)) throw Error(url + ' : autre version');
    }
    return cache.put(url, r);
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await one(todo.shift()); }));
}

addEventListener('install', e => e.waitUntil(install()));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith(PRE) && n !== NAME).map(n => caches.delete(n))))));
/* la nouvelle version attend que le joueur l'accepte : jamais de changement de fichiers pendant une course */
addEventListener('message', e => { if (e.data === 'go') skipWaiting(); });
addEventListener('fetch', e => {
  const u = new URL(e.request.url), root = new URL('./', location);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(root.pathname)) return;
  const url = './' + u.pathname.slice(root.pathname.length).replace(/^index\.html$/, '');
  if (!Object.hasOwn(FILES, url)) return;
  e.respondWith(caches.open(NAME).then(c => c.match(url)).then(r => r || fetch(e.request)));
});
