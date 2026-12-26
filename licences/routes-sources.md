# Routes des cols

Les fichiers `sources/routes/*.geojson` sont produits par `sources/routes.py` à partir de deux sources ouvertes.

## Géométrie

Itinéraires calculés par [OSRM](https://project-osrm.org/) (serveur de démonstration `router.project-osrm.org`) sur les
données [OpenStreetMap](https://www.openstreetmap.org/copyright).

© les contributeurs d'OpenStreetMap. Données disponibles sous la licence
[Open Database License 1.0 (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

Les tracés GeoJSON sont une base de données dérivée d'OpenStreetMap. Ils restent sous ODbL 1.0, et non sous la licence
Apache 2.0 du dépôt : toute redistribution doit citer OpenStreetMap et garder l'ODbL.

## Altitude

Institut national de l'information géographique et forestière (IGN), via la
[Géoplateforme](https://geoservices.ign.fr/) :

- [BD TOPO®](https://geoservices.ign.fr/bdtopo), tronçons de route en 3D (altitude de la chaussée) ;
- [RGE ALTI®](https://geoservices.ign.fr/rgealti), modèle numérique de terrain, là où aucun tronçon BD TOPO ne colle au
  tracé.

Données sous [Licence Ouverte Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
