// Les phrases : raison d'un verdict, valeurs et règles des critères.
import { HEURE, REPERES } from './moteur.js';
import { FUSEAU, decalage, local } from './temps.js';
import * as f from './format.js';

const JOURS = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const dateLongue = (iso) => f.jourLong(Date.parse(`${iso}T12:00:00Z`), 'UTC').replace(/^\S+ /, '');

/** Pourquoi le centre est fermé, en quelques mots. */
export function motifFermeture(ouvert, quand) {
  switch (ouvert.motif) {
    case 'saison': return 'Fermé en cette saison';
    case 'jour': return `Fermé le ${JOURS[quand.jour]}`;
    case 'heure': {
      const [a, b] = ouvert.heures;
      return `Fermé à cette heure, ouvert ${b === null ? `dès ${f.heureDecimale(a)}` : `de ${f.heureDecimale(a)} à ${f.heureDecimale(b)}`}`;
    }
    case 'dates': return ouvert.jusquau ? `Fermé ${ouvert.unJour ? 'le' : 'jusqu\'au'} ${dateLongue(ouvert.jusquau)}` : 'Sauts suspendus, reprise sans date';
    case 'service': return 'Pas de tandem ici';
    default: return 'Fermé';
  }
}

/** Pourquoi l'ouverture reste à vérifier. */
export function motifDoute(ouvert) {
  switch (ouvert.motif) {
    case 'calendrier': return 'jours exacts à vérifier, appelle avant';
    case 'dates': return 'fermeture possible à ces dates, appelle avant';
    case 'activite': return 'activité à vérifier, appelle avant';
    case 'fete': return 'jour de fête, appelle avant';
    default: return 'calendrier non publié, appelle avant';
  }
}

/** Le critère qui bloque, avec sa valeur. */
export function motifCritere(x, unite, instant) {
  switch (x.id) {
    case 'vent': return `Vent ${f.vitesse(x.valeur, unite)}, limite ${f.vitesse(x.limite, unite, false)}`;
    case 'rafale': return `Rafales ${f.vitesse(x.valeur, unite)}, limite ${f.vitesse(x.limite, unite, false)}`;
    case 'plafond': return x.valeur !== null ? `Nuages à ${f.hauteur(x.valeur)}` : `Nuages bas épars, ${Math.round(x.epars)} % du ciel`;
    case 'pluie': return x.orage ? 'Orage' : x.neige ? 'Neige' : x.etat === 'limite' ? 'Quelques gouttes' : `Pluie ${f.pluie(x.valeur)}`;
    case 'visibilite': return x.brouillard ? 'Brouillard' : `Visibilité ${f.visibilite(x.valeur)}`;
    case 'ventHaut': return `Vent en altitude ${f.vitesse(x.valeur, unite)}`;
    case 'froid': return `${f.degres(x.valeur)} en altitude`;
    case 'jour': return `Coucher du soleil dans ${Math.max(1, Math.round((x.coucher - instant) / 60000))}\u202fmin`;
    default: return '';
  }
}

/** Phrase courte d'un verdict, pour la liste et la fiche. */
export function raison(c, v, unite) {
  if (!v) return 'Météo en attente';
  const quand = local(c.tz, v.instant);
  if (v.etat === 'ferme') return motifFermeture(v.ouvert, quand);
  if (v.etat === 'nuit') {
    const j = v.criteres.find((x) => x.id === 'jour');
    if (j.polaire) return 'Nuit polaire';
    return v.instant < j.lever ? `Nuit, soleil à ${f.heure(j.lever, c.tz)}` : `Nuit depuis ${f.heure(j.coucher, c.tz)}`;
  }
  if (v.etat === 'inconnu') return 'Donnée météo manquante';
  if (v.raison) return motifCritere(v.raison, unite, v.instant);
  const [vent, rafale] = v.criteres;
  const base = `Vent ${f.vitesse(vent.valeur, unite, false)}, rafales ${f.vitesse(rafale.valeur, unite)}`;
  return v.ouvert.etat === 'inconnu' ? `${base}, appelle avant` : base;
}

/** Précise que l'heure donnée est celle du centre, s'il n'est pas sur le fuseau de l'appareil. */
export const locale = (c, t) => (decalage(c.tz, t) === decalage(FUSEAU, t) ? '' : ' (heure locale)');

/** Quand revenir : le prochain créneau, ou l'absence de créneau. */
export function suite(c, maintenant) {
  if (!c.etats) return '';
  const quand = (x) => (x.debut <= maintenant ? `jusqu'à ${f.heure(x.fin, c.tz)}` : f.creneau(x, c.tz, maintenant)) + locale(c, x.debut);
  if (c.prochain) return `Vert ${quand(c.prochain)}${c.prochain.averifier ? ', appelle avant' : ''}`;
  if (c.prochainLimite) return `Limite ${quand(c.prochainLimite)}`;
  return 'Rien de jouable sur 7 jours';
}

export const LIBELLES = {
  vent: 'Vent au sol', rafale: 'Rafales', plafond: 'Nuages', pluie: 'Pluie', visibilite: 'Visibilité',
  ventHaut: 'Vent à 4\u202f000\u202fm', froid: 'Air à 4\u202f000\u202fm', jour: 'Jour', ouverture: 'Ouverture',
};

/** Valeur lisible d'un critère. */
export function valeur(x, unite, tz) {
  switch (x.id) {
    case 'vent': case 'rafale': case 'ventHaut': return f.vitesse(x.valeur, unite);
    case 'plafond':
      if (x.valeur !== null) return `base à ${f.hauteur(x.valeur)}`;
      return x.etat === 'limite' ? `épars, ${Math.round(x.epars)} % du ciel` : 'ciel dégagé';
    case 'pluie': return x.orage ? 'orage' : x.neige ? 'neige' : f.pluie(x.valeur);
    case 'visibilite': return x.brouillard ? 'brouillard' : f.visibilite(x.valeur);
    case 'froid': return f.degres(x.valeur);
    case 'jour':
      if (x.polaire) return x.polaire === 'jour' ? 'soleil de minuit' : 'nuit polaire';
      return `de ${f.heure(x.lever, tz)} à ${f.heure(x.coucher, tz)}`;
    default: return '';
  }
}

/** Le seuil appliqué, sous la valeur. */
export function regle(x, unite, instant) {
  switch (x.id) {
    case 'vent': {
      const d = x.valeur > 0.5 ? f.venantDe(x.direction) : '';
      return `${d ? `${d}, ` : ''}limite ${f.vitesse(x.limite, unite)}${x.source ? ` (${x.source})` : ''}`;
    }
    case 'rafale': return `limite ${f.vitesse(x.limite, unite)}`;
    case 'plafond': return `mini ${f.hauteur(x.limite)}, largage ${f.hauteur(x.pleine)}`;
    case 'pluie': return 'non dès 0,2\u202fmm/h';
    case 'visibilite': return 'mini 5\u202fkm';
    case 'ventHaut': return `prudence dès ${f.vitesse(REPERES.ventHautPrudence, unite)}`;
    case 'froid': return 'prudence sous \u221225\u202f°C';
    case 'jour': {
      if (x.polaire || instant < x.lever || instant > x.coucher) return '';
      const reste = x.coucher - instant;
      return reste < 6 * HEURE ? `coucher dans ${reste < 2 * HEURE ? `${Math.round(reste / 60000)} min` : `${Math.round(reste / HEURE)} h`}` : '';
    }
    default: return '';
  }
}

/** Valeur courte pour les étiquettes de la carte. */
export function etiquette(x, unite) {
  switch (x.id) {
    case 'vent': case 'rafale': case 'ventHaut': return f.vitesse(x.valeur, unite, false);
    case 'plafond': return x.valeur !== null ? f.nombre(Math.round(x.valeur / 100) * 100) : '';
    case 'pluie': return x.valeur >= REPERES.gouttes ? f.nombre(x.valeur, 1) : '';
    case 'visibilite': return Number.isFinite(x.valeur) && x.valeur < 10000 ? `${f.nombre(x.valeur / 1000, x.valeur < 5000 ? 1 : 0)} km` : '';
    case 'froid': return Number.isFinite(x.valeur) ? `${f.nombre(Math.round(x.valeur))}°` : '';
    default: return '';
  }
}

/** Décodage d'un METAR en une phrase. */
export function metarEnClair(m, unite) {
  const types = { FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuages fragmentés', OVC: 'ciel couvert' };
  const d = f.venantDe(m.direction);
  const morceaux = [];
  if (m.vent !== null) morceaux.push(`vent ${f.vitesse(m.vent, unite)}${d && m.vent > 0.5 ? ` ${d}` : ''}${m.rafale ? `, rafales ${f.vitesse(m.rafale, unite)}` : ''}`);
  if (m.visibilite !== null) morceaux.push(`visibilité ${f.visibilite(m.visibilite)}`);
  if (m.brouillard) morceaux.push('brouillard');
  if (m.orage) morceaux.push('orage ou cumulonimbus');
  if (m.precipitation) morceaux.push(`précipitation ${m.precipitation}`);
  if (m.couches.length) morceaux.push(m.couches.map((c) => `${types[c.type]}${c.hauteur !== null ? ` à ${f.hauteur(c.hauteur)}` : ''}`).join(', '));
  else if (m.ciel === 'mesure' && m.plafond === null) morceaux.push('pas de nuage gênant sous 1\u202f500\u202fm');
  if (m.temperature !== null) morceaux.push(f.degres(m.temperature));
  const t = morceaux.join(', ');
  return t ? `${t[0].toUpperCase()}${t.slice(1)}.` : '';
}
