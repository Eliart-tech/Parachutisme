// Lever et coucher du soleil, calculés sur place (pas d'appel réseau).
// Formules astronomiques classiques (Meeus, version courte), précision d'environ une minute.

const RAD = Math.PI / 180;
const JOUR = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITE = 23.4397 * RAD;

const versJulien = (ms) => ms / JOUR - 0.5 + J1970;
const depuisJulien = (j) => (j + 0.5 - J1970) * JOUR;

/**
 * Lever et coucher du jour solaire le plus proche de l'instant donné.
 * @param {number} instant millisecondes UTC
 * @returns {{lever:number|null, coucher:number|null, polaire:'jour'|'nuit'|null}}
 */
export function soleil(instant, lat, lon) {
  const lw = -lon * RAD;
  const phi = lat * RAD;
  const d = versJulien(instant) - J2000;
  const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
  const ds = 0.0009 + lw / (2 * Math.PI) + n;
  const M = RAD * (357.5291 + 0.98560028 * ds);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(OBLIQUITE) * Math.sin(L));
  const transit = (x) => J2000 + x + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const midi = transit(ds);
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosW > 1) return { lever: null, coucher: null, polaire: 'nuit' };
  if (cosW < -1) return { lever: null, coucher: null, polaire: 'jour' };
  const w = Math.acos(cosW);
  const couche = transit(0.0009 + (w + lw) / (2 * Math.PI) + n);
  return { lever: depuisJulien(2 * midi - couche), coucher: depuisJulien(couche), polaire: null };
}
