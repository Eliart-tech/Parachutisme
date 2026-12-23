// Lecture d'un METAR : l'observation réelle faite sur l'aéroport voisin.

const NOEUD = 0.514444;
const PIED = 0.3048;
const PHENOMENES = 'DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|SQ|PO|FC|SS|DS';
const RE_TEMPS = new RegExp(`^(\\+|-|VC|RE)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:${PHENOMENES})*)$`);

function heureUtc(jjhhmm, maintenant) {
  const j = +jjhhmm.slice(0, 2), h = +jjhhmm.slice(2, 4), m = +jjhhmm.slice(4, 6);
  const ref = new Date(maintenant);
  let t = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), j, h, m);
  if (t > maintenant + 86400000) t = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - 1, j, h, m);
  return t;
}

const degres = (s) => (s[0] === 'M' ? -Number(s.slice(1)) : Number(s));

/**
 * @returns {null|object} vent et rafale en m/s, hauteurs et visibilité en mètres.
 * `plafond` : base de la première couche fragmentée ou couverte (BKN, OVC, VV), ou null.
 * `ciel` : 'mesure' si une couche ou un ciel clair est rapporté, 'inconnu' sinon.
 */
export function lireMetar(brut, maintenant = Date.now()) {
  const net = String(brut).trim().replace(/=+$/, '').replace(/^(METAR|SPECI)\s+/, '').replace(/^COR\s+/, '');
  const tete = net.match(/^([A-Z][A-Z0-9]{3})\s+(\d{6})Z\b/);
  if (!tete) return null;
  const r = {
    station: tete[1], heure: heureUtc(tete[2], maintenant), brut: net,
    vent: null, rafale: null, direction: null,
    visibilite: null, couches: [], plafond: null, ciel: 'inconnu', cavok: false,
    orage: false, precipitation: null, brouillard: false,
    temperature: null, rosee: null, qnh: null,
  };
  const corps = net.slice(tete[0].length).split(/\s(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0].trim();
  const mots = corps.split(/\s+/);
  let entier = null; // visibilité américaine du type « 1 1/2SM »

  for (const mot of mots) {
    let m;
    if ((m = mot.match(/^(\d{3}|VRB|\/\/\/)P?(\d{2,3})(?:GP?(\d{2,3}))?(KT|MPS|KMH)$/))) {
      const k = m[4] === 'KT' ? NOEUD : m[4] === 'KMH' ? 1 / 3.6 : 1;
      r.vent = +m[2] * k;
      r.rafale = m[3] ? +m[3] * k : null;
      r.direction = /^\d/.test(m[1]) ? +m[1] : null;
    } else if (mot === 'CAVOK') {
      r.cavok = true; r.visibilite = 10000; r.ciel = 'mesure';
    } else if ((m = mot.match(/^(\d{4})(?:NDV)?$/)) && r.visibilite === null) {
      r.visibilite = +m[1] === 9999 ? 10000 : +m[1];
    } else if (/^\d$/.test(mot)) {
      entier = +mot;
    } else if ((m = mot.match(/^[PM]?(\d+)(?:\/(\d+))?SM$/))) {
      const v = m[2] ? +m[1] / +m[2] + (entier || 0) : +m[1];
      r.visibilite = Math.min(10000, Math.round(v * 1609)); entier = null;
    } else if ((m = mot.match(/^(FEW|SCT|BKN|OVC)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/))) {
      const hauteur = m[2] === '///' ? null : +m[2] * 100 * PIED;
      r.couches.push({ type: m[1], hauteur, convectif: m[3] === 'CB' || m[3] === 'TCU' ? m[3] : null });
      r.ciel = 'mesure';
      if ((m[1] === 'BKN' || m[1] === 'OVC') && hauteur !== null) {
        r.plafond = r.plafond === null ? hauteur : Math.min(r.plafond, hauteur);
      }
      if (m[3] === 'CB') r.orage = true;
    } else if ((m = mot.match(/^VV(\d{3}|\/\/\/)$/))) {
      r.plafond = m[1] === '///' ? 30 : +m[1] * 100 * PIED; r.ciel = 'mesure';
    } else if (/^(NSC|NCD|SKC|CLR)$/.test(mot)) {
      r.ciel = 'mesure';
    } else if ((m = mot.match(/^(M?\d{2})\/(M?\d{2}|\/\/)$/))) {
      r.temperature = degres(m[1]); r.rosee = m[2] === '//' ? null : degres(m[2]);
    } else if ((m = mot.match(/^Q(\d{4})$/))) {
      r.qnh = +m[1];
    } else if ((m = mot.match(/^A(\d{4})$/))) {
      r.qnh = Math.round(+m[1] * 0.338639);
    } else if ((m = mot.match(RE_TEMPS)) && (m[2] || m[3])) {
      if (m[1] === 'RE') continue; // temps récent, plus actuel
      const ici = m[1] !== 'VC';
      if (m[2] === 'TS') r.orage = true;
      if (ici && /FG/.test(m[3]) && !/^(MI|BC|PR)$/.test(m[2] || '')) r.brouillard = true;
      if (ici && /(DZ|RA|SN|SG|PL|GR|GS|UP)/.test(m[3])) {
        r.precipitation = m[1] === '-' ? 'faible' : m[1] === '+' ? 'forte' : 'modérée';
      }
    }
  }
  return r;
}
