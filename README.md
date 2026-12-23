# Feu vert

Tableau de bord en direct qui dit où et quand sauter en parachute : 378 centres dans 36 pays, toute l'Europe (hors Russie, Biélorussie et Ukraine) et Dubaï.

Une page web sans serveur, sans compte et sans clé. Les données arrivent directement dans le navigateur.

## Ce que l'écran montre

- **Le feu de porte** : combien de centres sont au vert, en limite ou au rouge. Un appui sur une lampe filtre tout l'écran.
- **La carte** : par verdict ou par critère (vent, rafales, nuages, pluie, visibilité, vent et froid à 4 000 m), avec radar de pluie en option.
- **La frise** : le nombre de centres jouables, heure par heure, sur sept jours. Un appui sur une heure rejoue la carte et la liste à ce moment-là.
- **La liste** : raison du verdict, prochain créneau et semaine en un coup d'œil. Tri, recherche, pays, PAC, tandem, 4 000 m, calendrier publié, centres suivis, rayon autour de toi.
- **La fiche** : chaque critère avec sa limite, la semaine heure par heure, trois jours de courbes, le vent selon la hauteur, le relevé de l'aéroport voisin, l'ouverture et les contacts.

Réglages : élève, breveté ou tandem, vent maximum, hauteur de sortie minimum, unité. Ils restent sur l'appareil. La position sert au tri par distance et n'est jamais enregistrée ni envoyée.

## Les règles du verdict

Le pire des neuf critères décide.

| Critère | Vert | Limite | Non | Origine |
|---|---|---|---|---|
| Vent au sol, rafales | jusqu'à 80 % de la limite | 80 à 100 % | au-dessus | Limites : FFP (7 m/s élève, 11 m/s breveté et tandem), British Skydiving (15 et 20 nœuds), DFV (8 m/s élève) |
| Nuages | rien sous le largage | largage plus bas possible, ou nuages épars | base sous la sortie minimum | FFP : 3 000 m pour un tandem ou un premier saut PAC |
| Pluie, neige, orage | sec | quelques gouttes | dès 0,2 mm/h, ou orage | Repère d'usage |
| Visibilité | 8 km ou plus | 5 à 8 km | moins de 5 km, ou brouillard | 5 km : British Skydiving |
| Vent vers 4 000 m | moins de 50 nœuds | 50 à 70 nœuds | plus de 70 nœuds | Repère d'usage |
| Froid vers 4 000 m | au-dessus de -25 °C | en dessous | | Repère d'usage |
| Jour | soleil levé | 45 dernières minutes | nuit | Calcul astronomique |
| Ouverture | jour publié | calendrier non publié, signalé à part | fermé | Site du centre |

La règle nationale s'applique quand elle est plus stricte que le réglage. S'il manque le vent, les rafales, la pluie ou les nuages, le centre passe en « sans donnée », jamais au vert.

Textes officiels : [FFP, directive technique 49](https://paramag.fr/wp-content/uploads/2026/04/Directive-Technique-49-modifiee-27-mars-2026.pdf) et [38](https://paramag.fr/contenus/download/DT_38_FFP.pdf), [British Skydiving, manuel d'exploitation](https://skydivetilstock.co.uk/wp-content/uploads/2026/08/Operations-Manual-June-2026.pdf), [DFV, AHB partie I](https://dfv.aero/downloads/AHB_Teil_I_Version_9_.pdf).

## Les données

| Donnée | Source | Rafraîchissement, page ouverte |
|---|---|---|
| Prévisions horaires sur 7 jours | [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, usage non commercial) | 60 min |
| Observations METAR de 525 aéroports voisins | [VATSIM](https://metar.vatsim.net/), secours [Iowa State University](https://mesonet.agron.iastate.edu/) | 5 min |
| Radar de pluie | [RainViewer](https://www.rainviewer.com/) | 10 min |
| Centres | fédérations nationales, sites des centres, [OpenStreetMap](https://www.openstreetmap.org/copyright) | relevé de décembre 2026 |
| Fond de carte, stations | [Natural Earth](https://www.naturalearthdata.com/), [OurAirports](https://ourairports.com/) | fixes |

Pour l'heure en cours, l'observation remplace la prévision à moins de 15 km. De 15 à 35 km, le pire des deux est retenu.

La hauteur des nuages est estimée par l'écart entre température et point de rosée. Contrôle du 23 décembre 2026 sur 147 aéroports : écart médian de 132 m avec la mesure, plutôt trop bas que trop haut.

## Limites à connaître

- NOTAM, avion en maintenance, planning complet et fermetures de dernière minute ne sont pas vus. Les jours fériés ne sont connus que pour Noël et le Nouvel An, où l'ouverture passe en « à vérifier ». Appelle avant de prendre la route.
- 162 centres ne publient pas leur calendrier : ils apparaissent « à vérifier », avec un anneau vert au lieu d'une lampe pleine.
- 22 centres n'ont pas de trace d'activité récente en ligne : leur fiche le dit.
- Au-delà de trois jours, la prévision est une tendance.
- Open-Meteo accepte 10 000 unités par jour et par connexion. Un chargement complet en coûte environ 530, et la page garde ses prévisions une heure.
- Sur place, le directeur technique et le pilote décident.

## Lancer en local

```bash
npm start
```

Puis ouvrir http://localhost:8080. Il n'y a rien à installer ni à compiler. Les tests demandent Node 22 :

```bash
npm test
```

## Corriger ou ajouter un centre

Tout est dans `data/centres.json`. Un centre :

```json
{
  "id": "fr-exemple", "nom": "Exemple", "pays": "FR", "ville": "Ville", "terrain": "Aérodrome", "oaci": "LFXX",
  "lat": 48.0, "lon": 2.0, "tz": "Europe/Paris", "site": "https://…", "tel": "+33 …",
  "altitude": 4000, "avion": null, "pac": true, "tandem": true,
  "ouverture": [{ "mois": [3, 4, 5], "jours": [6, 7], "heures": [9, 19] }],
  "ouvertureTexte": "Week-ends de mars à mai", "source": "https://…", "confirme": true
}
```

- `jours` : 1 pour lundi, 7 pour dimanche, `null` si le centre ne précise pas ses jours (ouverture à vérifier). `heures` est facultatif.
- `selon: true` : seulement certains de ces jours, ou un mois entamé (« de mi-mars à... »), donc à vérifier.
- `dates` : ouvertures ou fermetures datées, prioritaires sur le reste (`[{ "du": "2026-12-20", "au": "2027-01-05", "etat": "ferme" }]`). `etat` vaut `ouvert`, `ferme` ou `averifier`.
- `fetes: true` : le centre annonce aussi être ouvert les jours de fête. Sinon, les 24, 25, 26 et 31 décembre et le 1er janvier passent en « à vérifier ».
- `ouverture: []` : calendrier non publié.

`npm test` contrôle le format du fichier.

## Police

La page est dessinée pour ABChanel Corpo et l'utilise si elle est installée sur l'appareil. Ses fichiers ne sont pas dans ce dépôt public pour une raison de licence : ailleurs, Helvetica Neue ou Arial prend le relais.
