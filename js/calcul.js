// Applique le moteur à tous les centres, heure par heure. Aucun affichage ici.
import { HEURE, REPERES, croiserReleve, distance, estNuit, evaluer, mesureModele, ouverture, prochainCreneau } from './moteur.js';
import { soleil } from './soleil.js';
import { local } from './temps.js';

/** Plage horaire affichée dans les frises, en heure locale du centre. */
export const PREMIERE = 5;
export const DERNIERE = 21;

const quands = new Map();
function quandsDe(tz, t0, n) {
  const cle = `${tz}|${t0}|${n}`;
  if (!quands.has(cle)) {
    if (quands.size > 200) quands.clear();
    quands.set(cle, Array.from({ length: n }, (_, i) => local(tz, t0 + i * HEURE)));
  }
  return quands.get(cle);
}

/** Les stations METAR les plus proches, en écartant celles d'une autre vallée (plus de 300 m d'écart d'altitude). */
export function rattacherStations(centres, stations) {
  for (const c of centres) {
    c.stations = stations
      .map(([code, nom, lat, lon, alt]) => ({ code, nom, km: distance(c.lat, c.lon, lat, lon), alt }))
      .filter((s) => s.km < 120)
      .sort((a, b) => a.km - b.km)
      .slice(0, 4);
  }
}

/** Range une série de prévisions sur son centre et prépare ce qui ne dépend pas des réglages. */
export function caler(c, serie, recue) {
  c.serie = serie;
  c.recue = recue;
  c.quand = quandsDe(c.tz, serie.t0, serie.n);
  const parJour = new Map();
  c.soleils = c.quand.map((q, i) => {
    if (!parJour.has(q.iso)) parJour.set(q.iso, soleil(serie.t0 + (i + 12 - q.h) * HEURE, c.lat, c.lon));
    return parJour.get(q.iso);
  });
}

/** Ouverture du centre pour le profil choisi. */
export function ouvertureDe(c, quand, reglages) {
  if (reglages.profil === 'tandem' && c.tandem === false) return { etat: 'ferme', motif: 'service' };
  if (reglages.ignorerOuverture) return { etat: 'ouvert', motif: null };
  return ouverture(c, quand);
}

/** Relevé METAR exploitable le plus proche : récent, et à une altitude comparable. */
export function releveProche(c, releves, instant) {
  for (const s of c.stations || []) {
    const metar = releves.get(s.code);
    if (!metar || instant - metar.heure > REPERES.releveAgeMax) continue;
    const comparable = !c.serie || Math.abs((s.alt ?? 0) - (c.serie.elevation ?? 0)) <= 300;
    return { ...s, metar, utile: comparable && s.km <= REPERES.releveUtile };
  }
  return null;
}

/** Verdict complet à un instant. direct : on corrige la prévision par le relevé voisin. */
export function verdictA(c, instant, reglages, releves = null) {
  const s = c.serie;
  if (!s) return null;
  const i = Math.floor((instant - s.t0) / HEURE);
  if (i < 0 || i >= s.n) return null;
  let mesure = mesureModele(s, i);
  let releve = null;
  if (releves) {
    releve = releveProche(c, releves, instant);
    if (releve?.utile) mesure = croiserReleve(mesure, releve.metar, releve.km, instant);
  }
  const ouvert = ouvertureDe(c, local(c.tz, instant), reglages);
  const v = evaluer({ centre: c, mesure, instant, soleil: soleil(instant, c.lat, c.lon), ouvert, reglages });
  return { ...v, mesure, releve, i, instant };
}

/** Verdicts des sept jours, heure par heure, jugés au milieu de chaque heure. */
export function calculerSemaine(c, reglages, releves, maintenant) {
  const s = c.serie;
  if (!s) return;
  const n = s.n - 1;
  c.etats = new Array(n);
  c.averifier = new Array(n);
  const ici = Math.floor((maintenant - s.t0) / HEURE);
  for (let i = 0; i < n; i++) {
    const q = c.quand[i];
    const milieu = s.t0 + (i + 0.5) * HEURE;
    // De nuit, inutile de juger la météo ni le calendrier : deux heures sur trois en hiver.
    if (estNuit(c.soleils[i], milieu)) { c.etats[i] = 'nuit'; c.averifier[i] = false; continue; }
    const ouvert = ouvertureDe(c, { ...q, heure: q.heure + 0.5 }, reglages);
    c.averifier[i] = ouvert.etat === 'inconnu';
    c.etats[i] = ouvert.etat === 'ferme' ? 'ferme'
      : evaluer({ centre: c, mesure: mesureModele(s, i), instant: milieu, soleil: c.soleils[i], ouvert, reglages }).etat;
  }
  if (ici >= 0 && ici < n) {
    const direct = verdictA(c, maintenant, reglages, releves);
    c.etats[ici] = direct.etat;
  }
  chercherCreneaux(c, maintenant);
}

export function chercherCreneaux(c, maintenant) {
  const s = c.serie;
  const heures = c.etats.map((_, i) => s.t0 + i * HEURE);
  const marquer = (creneau) => {
    if (!creneau) return null;
    const i = Math.round((creneau.debut - s.t0) / HEURE);
    return { ...creneau, averifier: c.averifier[i] };
  };
  c.prochain = marquer(prochainCreneau(heures, c.etats, ['go'], maintenant));
  c.prochainLimite = c.prochain ? null : marquer(prochainCreneau(heures, c.etats, ['go', 'limite'], maintenant));
  c.heuresVertes = c.etats.reduce((t, e, i) => t + (e === 'go' && heures[i] + HEURE > maintenant ? 1 : 0), 0);
}
