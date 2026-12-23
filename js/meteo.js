// Données en direct : prévisions Open-Meteo, relevés METAR, radar RainViewer.
import { lireMetar } from './metar.js';

const API = 'https://api.open-meteo.com/v1/forecast';
const LOT = 50;
const EN_PARALLELE = 3;
const RESERVE = 'feu-vert-1';
const CHAMPS = {
  vent: 'wind_speed_10m', rafale: 'wind_gusts_10m', dir: 'wind_direction_10m',
  bas: 'cloud_cover_low', moyen: 'cloud_cover_mid', pluie: 'precipitation', code: 'weather_code', vis: 'visibility',
  temp: 'temperature_2m', rosee: 'dew_point_2m',
  ventHaut: 'wind_speed_600hPa', tempHaut: 'temperature_600hPa', c700: 'cloud_cover_700hPa', c600: 'cloud_cover_600hPa',
};
const NIVEAUX = [1000, 950, 925, 900, 850, 800, 700, 600, 500];

const attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

export class QuotaAtteint extends Error {
  constructor(message) { super(message); this.name = 'QuotaAtteint'; }
}

/** Lit une adresse jusqu'au bout, corps compris, dans le délai donné. */
async function lire(url, delai = 30000) {
  const arret = new AbortController();
  const minuteur = setTimeout(() => arret.abort(), delai);
  try {
    const r = await fetch(url, { signal: arret.signal, cache: 'no-store' });
    return { statut: r.status, ok: r.ok, texte: await r.text() };
  } finally {
    clearTimeout(minuteur);
  }
}
const enJson = (texte) => { try { return JSON.parse(texte); } catch { return null; } };

/** Appel Open-Meteo : patiente une minute si le quota par minute est atteint, réessaie une panne ou une réponse coupée. */
async function openMeteo(parametres, surAttente) {
  const url = `${API}?${parametres}`;
  for (let essai = 0; ; essai++) {
    const reponse = await lire(url).catch(() => null);
    const contenu = reponse && enJson(reponse.texte);
    if (reponse?.ok && contenu) return contenu;
    if (reponse?.statut === 429) {
      const raison = contenu?.reason || '';
      if (/minut/i.test(raison) && essai < 2) { surAttente?.(); await attendre(61000); continue; }
      throw new QuotaAtteint(/hour/i.test(raison) ? 'quota de l\'heure atteint' : 'quota du jour atteint');
    }
    if (reponse && !reponse.ok && reponse.statut < 500) throw new Error(`Open-Meteo refuse la demande (${reponse.statut})`);
    if (essai >= 2) throw new Error('Open-Meteo ne répond pas');
    await attendre(2000 * 3 ** essai);
  }
}

function enSerie(r) {
  const s = { t0: r.hourly.time[0] * 1000, n: r.hourly.time.length, elevation: r.elevation };
  for (const [nom, champ] of Object.entries(CHAMPS)) s[nom] = r.hourly[champ] || new Array(s.n).fill(null);
  return s;
}

/**
 * Prévisions horaires sur 7 jours pour tous les centres, par lots de 50.
 * surLot(id, serie) est appelé au fil de l'eau pour afficher sans attendre la fin.
 */
export async function previsions(centres, { surLot, surProgres, surAttente } = {}) {
  const lots = [];
  for (let i = 0; i < centres.length; i += LOT) lots.push(centres.slice(i, i + LOT));
  let faits = 0;
  let erreur = null;
  let quota = null;
  const file = [...lots];
  const ouvrier = async () => {
    while (file.length && !erreur) {
      const lot = file.shift();
      try {
        const rep = await openMeteo(
          `latitude=${lot.map((c) => c.lat).join(',')}&longitude=${lot.map((c) => c.lon).join(',')}`
          + `&hourly=${Object.values(CHAMPS).join(',')}&past_hours=1&forecast_hours=169&wind_speed_unit=ms&timeformat=unixtime`,
          surAttente,
        );
        const liste = Array.isArray(rep) ? rep : [rep];
        lot.forEach((c, k) => { if (liste[k]?.hourly) surLot?.(c.id, enSerie(liste[k])); });
        faits += 1;
        surProgres?.(faits, lots.length);
      } catch (e) {
        // Une panne arrête tout. Un refus de quota est gratuit, et une connexion partagée change parfois d'adresse : on demande la suite.
        if (e instanceof QuotaAtteint) quota = e; else erreur = e;
      }
    }
  };
  await Promise.all(Array.from({ length: EN_PARALLELE }, ouvrier));
  if (erreur || quota) throw erreur || quota;
}

/** Vent et température par niveau de pression pour un seul centre, sur 72 heures. */
export async function profilAltitude(centre) {
  const champs = NIVEAUX.flatMap((n) => [`wind_speed_${n}hPa`, `wind_direction_${n}hPa`, `temperature_${n}hPa`, `geopotential_height_${n}hPa`]);
  const r = await openMeteo(
    `latitude=${centre.lat}&longitude=${centre.lon}&hourly=${champs.join(',')}&past_hours=1&forecast_hours=169&wind_speed_unit=ms&timeformat=unixtime`,
  );
  const h = r.hourly;
  return {
    t0: h.time[0] * 1000,
    n: h.time.length,
    a: (i) => NIVEAUX.map((n) => ({
      hauteur: h[`geopotential_height_${n}hPa`]?.[i] - r.elevation,
      vent: h[`wind_speed_${n}hPa`]?.[i],
      direction: h[`wind_direction_${n}hPa`]?.[i],
      temperature: h[`temperature_${n}hPa`]?.[i],
    })).filter((x) => Number.isFinite(x.hauteur) && Number.isFinite(x.vent) && x.hauteur > 50),
  };
}

/** Derniers METAR des stations demandées. Source principale VATSIM, secours Iowa State University. */
export async function releves(codes) {
  const maintenant = Date.now();
  const trouves = new Map();
  const ranger = (texte) => {
    const m = lireMetar(texte, maintenant);
    if (m && (!trouves.has(m.station) || trouves.get(m.station).heure < m.heure)) trouves.set(m.station, m);
  };
  const paquets = [];
  for (let i = 0; i < codes.length; i += 250) paquets.push(codes.slice(i, i + 250));
  try {
    const textes = await Promise.all(paquets.map(async (p) => {
      const r = await lire(`https://metar.vatsim.net/metar.php?id=${p.join(',')}`, 15000);
      if (!r.ok) throw new Error(`METAR ${r.statut}`);
      return r.texte;
    }));
    textes.join('\n').split('\n').forEach(ranger);
  } catch { /* on passe au secours */ }
  if (trouves.size < codes.length / 4) {
    await Promise.all(paquets.map(async (p) => {
      const r = await lire(`https://mesonet.agron.iastate.edu/api/1/currents.json?${p.map((c) => `station=${c}`).join('&')}`, 20000);
      if (!r.ok) throw new Error(`METAR ${r.statut}`);
      for (const d of enJson(r.texte)?.data || []) if (d.raw) ranger(d.raw);
    }));
  }
  if (!trouves.size) throw new Error('Aucun relevé METAR reçu');
  return trouves;
}

/** Dernière image du radar de pluie : modèle d'adresse des tuiles et heure de l'image. */
export async function radar() {
  const r = await lire('https://api.rainviewer.com/public/weather-maps.json', 12000);
  if (!r.ok) throw new Error(`Radar ${r.statut}`);
  const j = enJson(r.texte);
  const image = j?.radar?.past?.at(-1);
  if (!image) throw new Error('Radar sans image');
  return { heure: image.time * 1000, tuiles: `${j.host}${image.path}/256/{z}/{x}/{y}/2/1_1.png` };
}

/** Garde les dernières prévisions sur l'appareil : affichage immédiat au retour, et moins d'appels. Liste de [id, série, heure de réception]. */
export async function garder(liste) {
  try {
    const c = await caches.open(RESERVE);
    await c.put('/feu-vert/previsions', new Response(JSON.stringify(liste)));
  } catch { /* réserve indisponible : sans gravité */ }
}
export async function reprendre() {
  try {
    const r = await (await caches.open(RESERVE)).match('/feu-vert/previsions');
    return r ? await r.json() : [];
  } catch {
    return [];
  }
}
