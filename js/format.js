// Mise en forme des valeurs, en français.
import { local } from './temps.js';

const FINE = '\u202f';
export const UNITES = {
  ms: { nom: 'm/s', facteur: 1, decimales: 1 },
  kt: { nom: 'kt', facteur: 1 / 0.514444, decimales: 0 },
  kmh: { nom: 'km/h', facteur: 3.6, decimales: 0 },
};
const JOURS = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MOIS = ['', 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const CARDINAUX = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const connu = (x) => x !== null && x !== undefined && Number.isFinite(x);

export const echappe = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function nombre(x, decimales = 0) {
  if (!connu(x)) return 'inconnu';
  const a = Math.abs(x).toFixed(decimales);
  let [entier, reste] = a.split('.');
  entier = entier.replace(/\B(?=(\d{3})+$)/g, FINE);
  if (reste && +reste === 0) reste = '';
  const signe = x < 0 && +a !== 0 ? '\u2212' : '';
  return signe + entier + (reste ? `,${reste}` : '');
}

export function vitesse(ms, unite, avecNom = true) {
  if (!connu(ms)) return 'inconnu';
  const u = UNITES[unite] || UNITES.ms;
  return nombre(ms * u.facteur, u.decimales) + (avecNom ? FINE + u.nom : '');
}

export const hauteur = (m) => (connu(m) ? `${nombre(Math.round(m / 10) * 10)}${FINE}m` : 'inconnu');
export const degres = (t) => (connu(t) ? `${nombre(Math.round(t))}${FINE}°C` : 'inconnu');
export const pluie = (mm) => (!connu(mm) ? 'inconnu' : mm < 0.05 ? 'pas de pluie' : `${nombre(mm, 1)}${FINE}mm/h`);
export function distanceTexte(km) {
  return `${nombre(km < 10 ? Math.max(1, km) : Math.round(km))}${FINE}km`;
}
export function visibilite(m) {
  if (!connu(m)) return 'inconnu';
  if (m >= 10000) return `10${FINE}km ou plus`;
  return m >= 1000 ? `${nombre(m / 1000, 1)}${FINE}km` : `${nombre(Math.round(m / 50) * 50)}${FINE}m`;
}
export const provenance = (deg) => (connu(deg) ? CARDINAUX[Math.round(deg / 45) % 8] : null);

/** « 14 h » ou « 14 h 05 ». */
export function heure(ms, tz) {
  const l = local(tz, ms);
  return heureDecimale(l.h + l.min / 60);
}
export function heureDecimale(x) {
  const h = Math.floor(x + 1e-9);
  const m = Math.round((x - h) * 60);
  return `${h}${FINE}h${m ? FINE + String(m).padStart(2, '0') : ''}`;
}
/** « mercredi 23 décembre ». */
export function jourLong(ms, tz) {
  const l = local(tz, ms);
  return `${JOURS[l.jour]} ${l.date === 1 ? '1er' : l.date} ${MOIS[l.mois]}`;
}
/** « mer. 23 ». */
export function jourCourt(ms, tz) {
  const l = local(tz, ms);
  return `${JOURS[l.jour].slice(0, 3)}. ${l.date}`;
}
/** « aujourd'hui », « demain », ou le jour en toutes lettres. */
export function jourRelatif(ms, tz, maintenant) {
  const a = local(tz, ms).iso;
  if (a === local(tz, maintenant).iso) return 'aujourd\'hui';
  if (a === local(tz, maintenant + 86400000).iso) return 'demain';
  const l = local(tz, ms);
  return `${JOURS[l.jour]} ${l.date === 1 ? '1er' : l.date}`;
}
/** « demain, 9 h à 13 h ». */
export function creneau(c, tz, maintenant) {
  if (!c) return null;
  const debut = c.debut <= maintenant ? 'dès maintenant' : heure(c.debut, tz);
  const j = jourRelatif(c.debut, tz, maintenant);
  return c.debut <= maintenant ? `${debut}, jusqu'à ${heure(c.fin, tz)}` : `${j}, ${debut} à ${heure(c.fin, tz)}`;
}
/** « de nord-est », « d'ouest », ou rien si la direction est inconnue. */
export const venantDe = (deg) => { const d = provenance(deg); return d ? (/^[eo]/.test(d) ? `d'${d}` : `de ${d}`) : ''; };
/** « il y a 12 min ». */
export function age(ms, maintenant) {
  const min = Math.max(0, Math.round((maintenant - ms) / 60000));
  if (min < 1) return 'à l\'instant';
  if (min < 90) return `il y a ${min}${FINE}min`;
  return `il y a ${Math.round(min / 60)}${FINE}h`;
}
export const pluriel = (n, un, plusieurs) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;
export const listeJours = (jours) => {
  if (jours.length === 7) return 'tous les jours';
  const t = [...jours].sort((a, b) => a - b);
  const suite = t.every((j, i) => !i || j === t[i - 1] + 1);
  if (t.length > 2 && suite) return `du ${JOURS[t[0]]} au ${JOURS[t[t.length - 1]]}`;
  const noms = t.map((j) => JOURS[j]);
  return noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}` : noms[0];
};
