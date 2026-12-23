// Heures locales des centres. Le décalage de chaque fuseau est mis en cache par jour.

const JOUR = 86400000;
const formats = new Map();
const decalages = new Map();

function mesure(tz, ms) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    });
    formats.set(tz, f);
  }
  const p = {};
  for (const { type, value } of f.formatToParts(ms)) p[type] = +value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000;
}

/** Décalage du fuseau par rapport à UTC, en millisecondes, à l'instant donné. */
export function decalage(tz, ms) {
  const j = Math.floor(ms / JOUR);
  const cle = `${tz}|${j}`;
  let d = decalages.get(cle);
  if (d === undefined) {
    const debut = mesure(tz, j * JOUR);
    d = debut === mesure(tz, (j + 1) * JOUR) ? debut : null; // null : changement d'heure ce jour-là
    decalages.set(cle, d);
  }
  return d === null ? mesure(tz, ms) : d;
}

/** Date et heure locales : { iso, annee, mois, date, jour (1 lundi, 7 dimanche), heure (décimale), h, min }. */
export function local(tz, ms) {
  const d = new Date(ms + decalage(tz, ms));
  const h = d.getUTCHours();
  const min = d.getUTCMinutes();
  return {
    iso: d.toISOString().slice(0, 10), annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, date: d.getUTCDate(),
    jour: d.getUTCDay() || 7, heure: h + min / 60, h, min,
  };
}

/** Fuseau de l'appareil. */
export const FUSEAU = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

/** Instant UTC correspondant à minuit local, pour le jour local qui contient l'instant donné. */
export function minuit(tz, ms) {
  const l = local(tz, ms);
  const vise = Date.UTC(l.annee, l.mois - 1, l.date);
  return vise - decalage(tz, vise - decalage(tz, ms));
}
