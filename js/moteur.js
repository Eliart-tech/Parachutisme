// Moteur de décision : fonctions pures, sans réseau ni affichage, testées dans tests/.
// Unités internes : m/s, mètres, °C, millisecondes UTC.

export const NOEUD = 0.514444;
export const HEURE = 3600000;

/** Limites de vent par profil. Valeurs FFP (directives techniques 38 et 49, éd. mars 2026). */
export const PROFILS = {
  eleve: { nom: 'Élève', vent: 7, hauteurMin: 3000 },
  brevete: { nom: 'Breveté', vent: 11, hauteurMin: 1500 },
  tandem: { nom: 'Tandem', vent: 11, hauteurMin: 3000 },
};

/** Règles nationales vérifiées dans les textes officiels. Ailleurs, ta propre limite s'applique. */
export const REGLES_NATIONALES = {
  FR: { nom: 'FFP', eleve: 7, brevete: 11, tandem: 11 },
  GB: { nom: 'British Skydiving', eleve: 15 * NOEUD, brevete: 20 * NOEUD, tandem: 20 * NOEUD },
  DE: { nom: 'DFV', eleve: 8 },
};
REGLES_NATIONALES.JE = REGLES_NATIONALES.GB;

/** Repères. Seule la visibilité de 5 km vient d'un texte, les autres sont des usages de terrain. */
export const REPERES = {
  prudence: 0.8,
  visibiliteMin: 5000,
  visibilitePrudence: 8000,
  pluieMin: 0.2,
  gouttes: 0.05,
  ventHautPrudence: 50 * NOEUD,
  ventHautMax: 70 * NOEUD,
  froid: -25,
  plafondCouvert: 60,
  nuagesEpars: 45,
  finDeJour: 45 * 60000,
  releveProche: 15,
  releveUtile: 35,
  releveAgeMax: 100 * 60000,
};

const RANG = { go: 0, limite: 1, non: 2 };
const pire = (a, b) => (RANG[b] > RANG[a] ? b : a);
const connu = (x) => x !== null && x !== undefined && !Number.isNaN(x);

/** Limite de vent réellement appliquée sur un terrain : la plus basse entre la tienne et la règle du pays. */
export function limiteVent(pays, reglages) {
  const regle = REGLES_NATIONALES[pays];
  const nationale = regle ? regle[reglages.profil] : undefined;
  if (connu(nationale) && nationale < reglages.vent - 1e-9) return { valeur: nationale, source: regle.nom };
  if (connu(nationale) && Math.abs(nationale - reglages.vent) < 1e-9) return { valeur: nationale, source: regle.nom };
  return { valeur: reglages.vent, source: null };
}

/** Prévision d'une heure. Rafales et pluie de l'API couvrent l'heure écoulée : on lit donc l'heure suivante. */
export function mesureModele(s, i) {
  const j = Math.min(i + 1, s.vent.length - 1);
  const m = {
    vent: s.vent[i], direction: s.dir[i], rafale: s.rafale[j],
    bas: s.bas[i], moyen: s.moyen[i], c700: s.c700[i], c600: s.c600[i],
    pluie: s.pluie[j], code: s.code[i], visibilite: s.vis[i],
    temperature: s.temp[i], rosee: s.rosee[i],
    ventHaut: s.ventHaut[i], tempHaut: s.tempHaut[i],
    source: 'modele',
  };
  if (connu(m.rafale) && connu(m.vent)) m.rafale = Math.max(m.rafale, m.vent);
  m.plafond = plafondEstime(m, s.elevation || 0);
  m.orage = [95, 96, 99].includes(m.code);
  m.brouillard = [45, 48].includes(m.code);
  return m;
}

/**
 * Base de la première couche qui bouche le ciel, en mètres au-dessus du sol, ou null si rien ne gêne.
 * Couche basse : 125 m par degré d'écart entre température et point de rosée, si elle couvre 60 % du ciel.
 * Contrôlé sur 147 aéroports le 23/12/2026 : écart médian de 130 m avec le plafond relevé.
 */
export function plafondEstime(m, altitudeTerrain = 0) {
  if (connu(m.bas) && m.bas >= REPERES.plafondCouvert && connu(m.temperature) && connu(m.rosee)) {
    const h = 125 * Math.max(0, m.temperature - m.rosee);
    return Math.round(Math.min(3000, Math.max(30, h)) / 10) * 10;
  }
  if (connu(m.moyen) && m.moyen >= REPERES.plafondCouvert) {
    if (connu(m.c700) && m.c700 >= 50) return Math.max(1500, 3000 - Math.round(altitudeTerrain / 100) * 100);
    if (connu(m.c600) && m.c600 >= 50) return Math.max(2500, 4200 - Math.round(altitudeTerrain / 100) * 100);
  }
  return null;
}

/**
 * Croise la prévision et le relevé METAR voisin.
 * Moins de 15 km : la mesure l'emporte. De 15 à 35 km : on garde le pire des deux. Au-delà : sans effet.
 */
export function croiserReleve(modele, releve, km, instant) {
  if (!releve || km > REPERES.releveUtile || instant - releve.heure > REPERES.releveAgeMax) return modele;
  const proche = km <= REPERES.releveProche;
  const m = { ...modele, source: 'releve' };
  if (connu(releve.vent)) {
    // Un METAR ne signale une rafale que si elle dépasse le vent moyen d'au moins 10 nœuds.
    const rafale = connu(releve.rafale) ? releve.rafale
      : Math.min(connu(modele.rafale) ? modele.rafale : Infinity, releve.vent + 9 * NOEUD);
    m.vent = proche || !connu(modele.vent) ? releve.vent : Math.max(modele.vent, releve.vent);
    m.rafale = proche || !connu(modele.rafale) ? Math.max(rafale, releve.vent) : Math.max(modele.rafale, rafale);
    if (proche && connu(releve.direction)) m.direction = releve.direction;
  }
  if (connu(releve.visibilite)) {
    // « 9999 » veut dire 10 km ou plus.
    m.visibilite = proche || !connu(modele.visibilite) ? releve.visibilite : Math.min(modele.visibilite, releve.visibilite);
  }
  if (connu(releve.plafond)) {
    m.plafond = proche || !connu(modele.plafond) ? releve.plafond : Math.min(modele.plafond, releve.plafond);
  } else if (proche && releve.ciel === 'mesure' && connu(modele.plafond)) {
    // Ciel sans plafond relevé : garanti seulement sous 1 500 m (définition de CAVOK et NSC).
    m.plafond = Math.max(modele.plafond, 1500);
  }
  if (releve.orage) m.orage = true;
  if (releve.brouillard) m.brouillard = true;
  if (releve.precipitation) m.pluie = Math.max(m.pluie || 0, releve.precipitation === 'faible' ? 0.2 : 1);
  else if (proche) m.pluie = Math.min(m.pluie || 0, 0.1);
  return m;
}

/** Jours où un horaire hebdomadaire ne prouve rien : seul compte un centre qui annonce ces dates (fetes: true, ou dates). */
const NOEL = ['12-24', '12-25', '12-26'];
const NOUVEL_AN = ['12-31', '01-01'];
const SANS_NOEL = ['AE', 'TR', 'RS'];
const jourDeFete = (centre, jour) => !centre.fetes && (NOUVEL_AN.includes(jour) || (NOEL.includes(jour) && !SANS_NOEL.includes(centre.pays)));

/**
 * Ouverture annoncée par le centre à une date et une heure locales.
 * quand : { iso: '2026-12-23', mois: 1 à 12, jour: 1 (lundi) à 7, heure: décimale }.
 * etat 'inconnu' : à vérifier. motif : 'calendrier', 'dates', 'activite', 'fete', ou null si rien n'est publié.
 */
export function ouverture(centre, quand) {
  const regles = centre.ouverture || [];
  const date = (centre.dates || []).find((d) => d.du <= quand.iso && (!d.au || quand.iso <= d.au));
  if (date && date.etat === 'ferme') return { etat: 'ferme', motif: 'dates', jusquau: date.au, unJour: date.du === date.au };
  const duMois = regles.filter((r) => r.mois.includes(quand.mois));
  const aLHeure = (r) => !r.heures || (quand.heure >= r.heures[0] && (r.heures[1] === null || quand.heure < r.heures[1]));
  if (date && date.etat === 'ouvert') {
    const r = duMois.find((x) => x.jours && x.jours.includes(quand.jour)) || duMois[0];
    return !r || aLHeure(r) ? { etat: 'ouvert', motif: null } : { etat: 'ferme', motif: 'heure', heures: r.heures };
  }
  if (!regles.length) return { etat: 'inconnu', motif: null };
  if (!duMois.length) return { etat: 'ferme', motif: 'saison' };
  const duJour = duMois.filter((r) => !r.jours || r.jours.includes(quand.jour));
  if (!duJour.length) return { etat: 'ferme', motif: 'jour' };
  const valables = duJour.filter(aLHeure);
  if (!valables.length) return { etat: 'ferme', motif: 'heure', heures: duJour[0].heures };
  const doute = date?.etat === 'averifier' ? 'dates'
    : !valables.some((r) => r.jours && !r.selon) ? 'calendrier'
      : centre.confirme === false ? 'activite'
        : jourDeFete(centre, quand.iso.slice(5)) ? 'fete' : null;
  return { etat: doute ? 'inconnu' : 'ouvert', motif: doute };
}

function seuilVent(id, valeur, limite) {
  if (!connu(valeur)) return { id, etat: null, valeur: null, limite };
  const ratio = valeur / limite;
  return { id, valeur, limite, ratio, etat: ratio > 1 ? 'non' : ratio > REPERES.prudence ? 'limite' : 'go' };
}

export const estNuit = (soleil, instant) => soleil.polaire === 'nuit' || (soleil.lever !== null && (instant < soleil.lever || instant > soleil.coucher));

/**
 * Verdict d'un centre à un instant.
 * etat : 'go' | 'limite' | 'non' | 'nuit' | 'ferme' | 'inconnu'. meteo : le verdict sans tenir compte de l'ouverture.
 */
export function evaluer({ centre, mesure, instant, soleil, ouvert, reglages }) {
  if (!mesure) return { etat: ouvert.etat === 'ferme' ? 'ferme' : 'inconnu', meteo: 'inconnu', criteres: [], raison: null, charge: 9 };
  const R = REPERES;
  const lim = limiteVent(centre.pays, reglages);
  const pleine = centre.altitude || 4000;
  const mini = Math.min(reglages.hauteurMin, pleine);
  const c = [];

  c.push({ ...seuilVent('vent', mesure.vent, lim.valeur), direction: mesure.direction, source: lim.source });
  c.push(seuilVent('rafale', mesure.rafale, lim.valeur));

  const p = mesure.plafond;
  let nuages = 'go';
  if (connu(p)) nuages = p < mini ? 'non' : p < pleine ? 'limite' : 'go';
  else if (connu(mesure.bas) && mesure.bas >= R.nuagesEpars) nuages = 'limite';
  c.push({ id: 'plafond', etat: nuages, valeur: connu(p) ? p : null, limite: mini, pleine, epars: mesure.bas });

  let pluie = 'go';
  if (mesure.orage || (connu(mesure.pluie) && mesure.pluie >= R.pluieMin) || [56, 57, 66, 67].includes(mesure.code)) pluie = 'non';
  else if (connu(mesure.pluie) && mesure.pluie >= R.gouttes) pluie = 'limite';
  c.push({ id: 'pluie', etat: pluie, valeur: mesure.pluie, orage: !!mesure.orage, neige: [71, 73, 75, 77, 85, 86].includes(mesure.code) });

  const v = mesure.visibilite;
  let vis = connu(v) ? (v < R.visibiliteMin ? 'non' : v < R.visibilitePrudence ? 'limite' : 'go') : null;
  if (mesure.brouillard) vis = 'non';
  c.push({ id: 'visibilite', etat: vis, valeur: v, limite: R.visibiliteMin, brouillard: !!mesure.brouillard });

  const vh = mesure.ventHaut;
  c.push({ id: 'ventHaut', valeur: vh, limite: R.ventHautPrudence, ratio: connu(vh) ? vh / R.ventHautMax : 0,
    etat: connu(vh) ? (vh > R.ventHautMax ? 'non' : vh > R.ventHautPrudence ? 'limite' : 'go') : null });

  const th = mesure.tempHaut;
  c.push({ id: 'froid', valeur: th, limite: R.froid, etat: connu(th) ? (th < R.froid ? 'limite' : 'go') : null });

  let jour = 'go';
  const nuit = estNuit(soleil, instant);
  if (nuit) jour = 'non';
  else if (soleil.coucher !== null && soleil.coucher - instant < R.finDeJour) jour = 'limite';
  c.push({ id: 'jour', etat: jour, lever: soleil.lever, coucher: soleil.coucher, polaire: soleil.polaire });

  // Sans vent, rafales, pluie ou nuages connus, pas de feu vert possible.
  const manque = !connu(mesure.vent) || !connu(mesure.rafale) || !connu(mesure.pluie) || (!connu(mesure.bas) && !connu(p));
  let meteo = c.filter((x) => x.id !== 'jour' && x.etat).reduce((e, x) => pire(e, x.etat), 'go');
  if (manque && meteo !== 'non') meteo = 'inconnu';
  const avecJour = meteo === 'inconnu' ? 'inconnu' : pire(meteo, jour);
  const etat = ouvert.etat === 'ferme' ? 'ferme' : nuit ? 'nuit' : avecJour;
  const ordre = ['pluie', 'plafond', 'visibilite', 'rafale', 'vent', 'ventHaut', 'jour', 'froid'];
  const cible = nuit ? meteo : avecJour;
  const raison = cible === 'go' || cible === 'inconnu' ? null
    : c.filter((x) => x.etat === cible && !(nuit && x.id === 'jour')).sort((a, b) => ordre.indexOf(a.id) - ordre.indexOf(b.id))[0] || null;
  const charge = Math.max(c[0].ratio || 0, c[1].ratio || 0, (mesure.bas || 0) / 125, (c[5].ratio || 0));
  return { etat, meteo, criteres: c, raison, charge, nuit, ouvert, limite: lim };
}

/**
 * Prochain créneau : première suite d'au moins `duree` heures à l'état voulu.
 * `etats` est la liste des verdicts heure par heure, `heures` leurs instants de début.
 */
export function prochainCreneau(heures, etats, accepte, depuis, duree = 2) {
  let debut = null;
  for (let i = 0; i <= etats.length; i++) {
    const ok = i < etats.length && heures[i] + HEURE > depuis && accepte.includes(etats[i]);
    if (ok && debut === null) debut = i;
    if (!ok && debut !== null) {
      if (i - debut >= duree) return { debut: heures[debut], fin: heures[i - 1] + HEURE };
      debut = null;
    }
  }
  return null;
}

/** Distance à vol d'oiseau en kilomètres. */
export function distance(a, b, c, d) {
  const p = Math.PI / 180;
  const h = Math.sin(((c - a) * p) / 2) ** 2 + Math.cos(a * p) * Math.cos(c * p) * Math.sin(((d - b) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
