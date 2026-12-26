"""Tracés réels des cols, en GeoJSON, pour de futures routes de Tuckline.

Géométrie : itinéraire OSRM (données OpenStreetMap, ODbL) entre le bas et le col, rééchantillonné tous les STEP mètres.
Altitude : chaussée 3D de la BD TOPO (IGN, Licence Ouverte 2.0), qui tient compte des ponts et des tranchées ; le MNT
RGE ALTI (sol nu) seulement là où aucun tronçon BD TOPO ne colle au tracé. Le profil est ensuite lissé.
Chaque fichier sources/routes/<id>.geojson tient une FeatureCollection d'une LineString [lon, lat, alt] tracée
dans le sens de la descente (du col vers la vallée), comme la route du jeu.

Usage : python3 sources/routes.py [id ...]
"""
import json, math, sys, time, urllib.parse, urllib.request
from pathlib import Path

OUT = Path(__file__).parent / 'routes'
UA = {'User-Agent': 'tuckline-route-fetch'}
OSRM = 'https://router.project-osrm.org/route/v1/driving/'
ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'
WFS = 'https://data.geopf.fr/wfs/ows'
NATURES = "('Route à 1 chaussée','Route à 2 chaussées','Rond-point','Bretelle','Route empierrée')"
STEP = 10  # pas du rééchantillonnage, en mètres
MEDIAN, SMOOTH = 2, 3  # demi-fenêtres, en pas : médiane ±20 m (raccords de tronçons), puis deux moyennes ±30 m

# (lon, lat) : le bas, les points de passage, puis le col (nœuds OSM). Un point de passage doit être sur la chaussée
# (recalé avec le service nearest d'OSRM) : un nœud de village posé à côté fait passer OSRM par les ruelles. Les routes
# empruntées (roads) vérifient l'itinéraire. start_ref coupe le départ au début de cette route.
ROUTES = [
  {'id': 'tourmalet', 'name': 'Col du Tourmalet', 'side': 'ouest', 'bottom': 'Luz-Saint-Sauveur',
   'pts': [(-0.0034, 42.8723), (0.145297, 42.9083884)]},
  {'id': 'alpe-dhuez', 'name': "Alpe d'Huez", 'side': '21 virages', 'bottom': "Le Bourg-d'Oisans", 'top': "L'Alpe d'Huez",
   # virages 5, 3 et 1 : sans eux, OSRM coupe le 5 par une ruelle de Huez et monte à la station par la D 211F
   'pts': [(6.03066, 45.05471), (6.057561, 45.083686), (6.05582, 45.088157), (6.055444, 45.091551), (6.06994, 45.0924)],
   'start_ref': 'D 211'},
  {'id': 'ventoux', 'name': 'Mont Ventoux', 'side': 'sud', 'bottom': 'Bédoin',
   'pts': [(5.18066, 44.12404), (5.2783976, 44.1739649)],
   'note': "Part de la D 974 au pied de l'observatoire (≈1889 m) : la boucle sommitale (≈1898 m selon la BD TOPO) "
           "n'est pas dans le réseau routier d'OSRM, et le sommet est à 1910 m."},
  {'id': 'galibier', 'name': 'Col du Galibier', 'side': 'nord', 'bottom': 'Valloire',
   'pts': [(6.42964, 45.165), (6.407857, 45.0641384)]},
  {'id': 'peyresourde', 'name': 'Col de Peyresourde', 'side': 'est', 'bottom': 'Bagnères-de-Luchon',
   'pts': [(0.59123, 42.79106), (0.463075, 42.8023062)]},
]


def get(url):
  for k in range(4):
    try:
      with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)
    except OSError:
      if k == 3:
        raise
      time.sleep(2 ** k)


def route(pts, start_ref=None):
  """Itinéraire OSRM dans le sens de la montée : coordonnées (lon, lat) et routes empruntées, avec leur longueur."""
  q = ';'.join(f'{lon},{lat}' for lon, lat in pts)
  d = get(f'{OSRM}{q}?geometries=geojson&overview=false&steps=true&continue_straight=false')
  if d.get('code') != 'Ok':
    raise RuntimeError(d)
  steps = [s for leg in d['routes'][0]['legs'] for s in leg['steps']]
  if start_ref:
    steps = steps[[s.get('ref') for s in steps].index(start_ref):]
  roads, coords = {}, []
  for s in steps:
    k = s.get('ref') or s.get('name') or '?'
    roads[k] = roads.get(k, 0) + s['distance']
    c = s['geometry']['coordinates']
    coords += c[1:] if coords and c and coords[-1] == c[0] else c
  # filet : une boucle (même nœud visité deux fois) est retirée
  out, seen = [], {}
  for c in coords:
    k = (round(c[0], 6), round(c[1], 6))
    if k in seen:
      del out[seen[k] + 1:]
      seen = {kk: i for kk, i in seen.items() if i <= len(out) - 1}
    else:
      seen[k] = len(out)
      out.append(c)
  return out, roads


def resample(coords):
  """Points tous les STEP mètres le long de la ligne (projection équirectangulaire locale)."""
  lat0 = math.radians(sum(c[1] for c in coords) / len(coords))
  kx, ky = 6371008.8 * math.cos(lat0) * math.pi / 180, 6371008.8 * math.pi / 180
  xy = [(c[0] * kx, c[1] * ky) for c in coords]
  out, acc = [xy[0]], 0.0
  for (x0, y0), (x1, y1) in zip(xy, xy[1:]):
    seg = math.hypot(x1 - x0, y1 - y0)
    while acc + seg >= STEP:
      t = (STEP - acc) / seg
      x0, y0 = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
      seg -= STEP - acc
      acc = 0.0
      out.append((x0, y0))
    acc += seg
  if acc > STEP / 2:
    out.append(xy[-1])
  return [(x / kx, y / ky) for x, y in out]


def bdtopo(ll):
  """Segments ((lon, lat, z), (lon, lat, z)) des tronçons de route BD TOPO autour de la ligne, z connu."""
  w, s = min(p[0] for p in ll) - .002, min(p[1] for p in ll) - .002
  e, n = max(p[0] for p in ll) + .002, max(p[1] for p in ll) + .002
  cql = f'BBOX(geometrie,{s},{w},{n},{e}) AND nature IN {NATURES}'  # EPSG:4326 en WFS 2.0 : lat, lon
  segs, start = [], 0
  while True:
    q = urllib.parse.urlencode({'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature', 'typeNames': 'BDTOPO_V3:troncon_de_route',
                                'outputFormat': 'application/json', 'srsName': 'EPSG:4326', 'count': 5000, 'startIndex': start,
                                'cql_filter': cql})
    fs = get(f'{WFS}?{q}')['features']
    for f in fs:
      g = f['geometry']
      for line in [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']:
        segs += [(a, b) for a, b in zip(line, line[1:]) if a[2] > -999 and b[2] > -999]  # -1000 : z inconnu
    if len(fs) < 5000:
      return segs
    start += 5000


def road_z(ll, segs):
  """Altitude de la chaussée BD TOPO sous chaque point : tronçon à moins de 12 m et parallèle à la route (un pont
  ou un passage inférieur qui la croise ne compte pas). None là où aucun tronçon ne convient."""
  kx, ky = 111320 * math.cos(math.radians(ll[0][1])), 111320
  cell = lambda p: (int(p[0] * kx // 50), int(p[1] * ky // 50))
  grid = {}
  for a, b in segs:
    for p in (a, b, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)):
      grid.setdefault(cell(p), set()).add((tuple(a), tuple(b)))
  out = []
  for i, p in enumerate(ll):
    q, r = ll[min(i + 1, len(ll) - 1)], ll[max(i - 1, 0)]
    hx, hy = (q[0] - r[0]) * kx, (q[1] - r[1]) * ky
    hl, best, (cx, cy) = math.hypot(hx, hy) or 1, None, cell(p)
    for a, b in {s for dx in (-1, 0, 1) for dy in (-1, 0, 1) for s in grid.get((cx + dx, cy + dy), ())}:
      ax, ay, vx, vy = (a[0] - p[0]) * kx, (a[1] - p[1]) * ky, (b[0] - a[0]) * kx, (b[1] - a[1]) * ky
      l2 = vx * vx + vy * vy or 1e-9
      t = max(0, min(1, -(ax * vx + ay * vy) / l2))
      d = math.hypot(ax + t * vx, ay + t * vy)
      if d < 12 and abs(vx * hx + vy * hy) / (math.sqrt(l2) * hl) > .7 and (best is None or d < best[0]):
        best = (d, a[2] + t * (b[2] - a[2]))
    out.append(best and best[1])
  return out


def dem(pts):
  """Altitude du sol (MNT RGE ALTI) sous chaque point."""
  z = []
  for i in range(0, len(pts), 150):
    part = pts[i:i + 150]
    q = urllib.parse.urlencode({'lon': '|'.join(f'{p[0]:.6f}' for p in part), 'lat': '|'.join(f'{p[1]:.6f}' for p in part),
                                'resource': 'ign_rge_alti_wld', 'zonly': 'true'})
    e = get(f'{ALTI}?{q}')['elevations']
    if len(e) != len(part) or min(e) < -100:
      raise RuntimeError(f'altitudes invalides près du point {i}')
    z += e
    time.sleep(.2)
  return z


def altitudes(ll):
  """Altitude lissée de chaque point, et part des points pris sur la chaussée BD TOPO plutôt que sur le MNT."""
  z = road_z(ll, bdtopo(ll))
  miss = [i for i, v in enumerate(z) if v is None]
  for i, v in zip(miss, dem([ll[i] for i in miss])):
    z[i] = v
  return smooth(z), 1 - len(miss) / len(z)


def smooth(z):
  """Médiane puis deux moyennes glissantes ; la fenêtre rétrécit aux bouts pour garder l'altitude du col et du bas."""
  n = len(z)
  win = lambda j, h: range(j - min(h, j, n - 1 - j), j + min(h, j, n - 1 - j) + 1)
  z = [sorted(z[i] for i in win(j, MEDIAN))[min(MEDIAN, j, n - 1 - j)] for j in range(n)]
  for _ in range(2):
    z = [sum(z[i] for i in win(j, SMOOTH)) / len(win(j, SMOOTH)) for j in range(n)]
  return z


def sharp_turns(ll):
  """Virages qui retournent le cap de plus de 135° en moins de 100 m : mesure géométrique, pas le compte officiel
  des épingles (à l'Alpe d'Huez : 23, pour 21 épingles numérotées)."""
  lat0 = math.radians(ll[0][1])
  h = [math.atan2((b[1] - a[1]), (b[0] - a[0]) * math.cos(lat0)) for a, b in zip(ll, ll[1:])]
  turn = [0.0]
  for a, b in zip(h, h[1:]):
    turn.append(turn[-1] + (b - a + math.pi) % (2 * math.pi) - math.pi)
  w, n, last = 100 // STEP // 2, 0, -1e9
  for i in range(w, len(turn) - w):
    if abs(turn[i + w] - turn[i - w]) > math.radians(135) and i - last > 2 * w:
      n, last = n + 1, i
    elif abs(turn[i + w] - turn[i - w]) > math.radians(135):
      last = i
  return n


def build(R):
  coords, roads = route(R['pts'], R.get('start_ref'))
  ll = resample(coords[::-1])  # sens de la descente
  z, road = altitudes(ll)
  w = 100 // STEP
  grades = [(z[i] - z[i + w]) / (w * STEP) for i in range(len(z) - w)]
  down = sum(max(0, a - b) for a, b in zip(z, z[1:]))
  up = sum(max(0, b - a) for a, b in zip(z, z[1:]))
  length = (len(ll) - 1) * STEP
  props = {
    'id': R['id'], 'name': R['name'], 'side': R['side'], 'from': R.get('top', R['name']), 'to': R['bottom'],
    'direction': 'descent', **({'note': R['note']} if 'note' in R else {}),
    'roads': [k for k, v in sorted(roads.items(), key=lambda kv: -kv[1]) if v > 300],
    'length_m': length, 'step_m': STEP,
    'ele_top_m': round(z[0], 1), 'ele_bottom_m': round(z[-1], 1), 'ele_max_m': round(max(z), 1),
    'drop_m': round(z[0] - z[-1], 1), 'descent_m': round(down, 1), 'ascent_m': round(up, 1),
    'avg_grade_pct': round(100 * (z[0] - z[-1]) / length, 1), 'max_grade_100m_pct': round(100 * max(grades), 1),
    'turns_over_135deg': sharp_turns(ll),
    'elevation_road_pct': round(100 * road, 1),
    'sources': {'geometry': 'OSRM (router.project-osrm.org), données © OpenStreetMap contributors, ODbL 1.0',
                'elevation': 'IGN BD TOPO (tronçons de route en 3D), RGE ALTI ailleurs, data.geopf.fr, Licence Ouverte Etalab 2.0'},
    'license': 'ODbL-1.0',
  }
  feat = {'type': 'Feature', 'properties': props,
          'geometry': {'type': 'LineString', 'coordinates': [[round(p[0], 6), round(p[1], 6), round(e, 1)] for p, e in zip(ll, z)]}}
  return feat


def dump(feat, path):
  """Une coordonnée par ligne : diffs lisibles, fichier valide pour check-json."""
  g = feat['geometry']
  head = json.dumps({'type': 'FeatureCollection', 'features': [dict(feat, geometry={'type': g['type'], 'coordinates': []})]},
                    ensure_ascii=False, indent=2)
  coords = ',\n'.join('            ' + json.dumps(c, separators=(',', ':')) for c in g['coordinates'])
  text = head.replace('"coordinates": []', '"coordinates": [\n' + coords + '\n          ]')
  json.loads(text)
  path.write_text(text + '\n')


if __name__ == '__main__':
  OUT.mkdir(exist_ok=True)
  want = set(sys.argv[1:])
  for R in ROUTES:
    if want and R['id'] not in want:
      continue
    f = build(R)
    dump(f, OUT / f"{R['id']}.geojson")
    p = f['properties']
    print(f"{p['id']:12} {p['length_m'] / 1000:5.1f} km  {p['ele_top_m']:6.0f} → {p['ele_bottom_m']:4.0f} m  "
          f"-{p['drop_m']:.0f} m  {p['avg_grade_pct']}% (max {p['max_grade_100m_pct']}%)  "
          f"virages>135° {p['turns_over_135deg']}  BD TOPO {p['elevation_road_pct']}%  {', '.join(p['roads'])}")
    time.sleep(1)
