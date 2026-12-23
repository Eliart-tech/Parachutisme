// Graphiques en SVG et en HTML, sans bibliothèque. Chaque fonction renvoie du texte à insérer.
import { DERNIERE, PREMIERE } from './calcul.js';
import { HEURE, NOEUD, REPERES } from './moteur.js';
import { local } from './temps.js';
import * as f from './format.js';
import { NOMS } from './lampes.js';

export const HEURES_PAR_JOUR = DERNIERE - PREMIERE + 1;
const r1 = (x) => Math.round(x * 10) / 10;

/** Les sept jours à partir d'aujourd'hui dans un fuseau : [{ iso, t (midi UTC environ) }]. */
export function septJours(tz, maintenant) {
  return Array.from({ length: 7 }, (_, k) => {
    const l = local(tz, maintenant + k * 24 * HEURE);
    return { iso: l.iso, jour: l.jour, t: maintenant + k * 24 * HEURE };
  });
}

/** Suites d'heures consécutives remplissant la condition : [[début, longueur], …]. */
function suites(n, ok) {
  const s = [];
  for (let x = 0; x < n; x++) {
    if (!ok(x)) continue;
    const d = s[s.length - 1];
    if (d && d[0] + d[1] === x) d[1] += 1; else s.push([x, 1]);
  }
  return s;
}

/** Verdicts d'un centre rangés par jour et par heure locale, de 5 h à 22 h. */
export function parJour(c, jours) {
  const cases = jours.map(() => new Array(HEURES_PAR_JOUR).fill(null));
  const rang = new Map(jours.map((j, k) => [j.iso, k]));
  c.etats.forEach((etat, i) => {
    const q = c.quand[i];
    const k = rang.get(q.iso);
    if (k === undefined || q.h < PREMIERE || q.h > DERNIERE) return;
    cases[k][q.h - PREMIERE] = { etat, averifier: c.averifier[i], t: c.serie.t0 + i * HEURE, i };
  });
  return cases;
}

/** Ruban de la semaine pour une ligne de liste : vert pleine hauteur, limite à mi-hauteur, socle gris si le centre est ouvert de jour. */
export function ruban(c, jours) {
  const plat = parJour(c, jours).flat();
  const bloc = (etat, y, h, doute) => suites(plat.length, (x) => plat[x]?.etat === etat && (doute === undefined || plat[x].averifier === doute))
    .map(([x, l]) => `M${x * 2} ${y}h${l * 2}v${h}h-${l * 2}z`).join('');
  const socle = suites(plat.length, (x) => ['go', 'limite', 'non'].includes(plat[x]?.etat)).map(([x, l]) => `M${x * 2} 15h${l * 2}v1h-${l * 2}z`).join('');
  const jour = HEURES_PAR_JOUR * 2;
  const traits = jours.slice(1).map((_, k) => `M${(k + 1) * jour} 0v16`).join('');
  return `<svg class="ruban" viewBox="0 0 ${7 * jour} 16" preserveAspectRatio="none" aria-hidden="true">`
    + `<path class="trait" d="${traits}"/><path class="socle" d="${socle}"/><path class="limite" d="${bloc('limite', 8, 7)}"/><path class="averifier" d="${bloc('go', 1, 14, true)}"/><path class="go" d="${bloc('go', 1, 14, false)}"/></svg>`;
}

/** Résumé parlé du ruban, pour les lecteurs d'écran. */
export function rubanTexte(c, jours, maintenant) {
  const jourOk = parJour(c, jours).map((h, k) => [k, h.filter((x) => x?.etat === 'go').length]).filter(([, n]) => n);
  return jourOk.length ? `Heures vertes : ${jourOk.map(([k, n]) => `${f.jourRelatif(jours[k].t, c.tz, maintenant)} ${n}`).join(', ')}.` : 'Aucune heure verte sur 7 jours.';
}

const rond = (x) => [4, 8, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 250, 300, 400].find((v) => v >= x) || Math.ceil(x / 100) * 100;

/**
 * Frise : combien de centres au vert, à vérifier ou en limite, heure par heure.
 * cases : [{ t, go, averifier, limite } | null] rangées par jour puis par heure.
 */
export function frise({ cases, jours, tz, largeur, choisi, maintenant }) {
  const H = 116, haut = 20, pied = 24, gauche = 34;
  const parColonne = (largeur - gauche) / jours.length;
  const pas = (parColonne - 10) / HEURES_PAR_JOUR;
  const socle = H - pied;
  const sommet = rond(Math.max(1, ...cases.flat().map((c) => (c ? c.go + c.averifier + c.limite : 0))));
  const ech = (socle - haut) / sommet;
  const traces = { go: '', averifier: '', limite: '' };
  let jourTxt = '', graduations = '';
  let xChoisi = null, xMaintenant = null;
  cases.forEach((heures, k) => {
    const x0 = gauche + k * parColonne;
    jourTxt += `<text class="jour${heures.some((c) => c && c.t === choisi) ? ' actif' : ''}" x="${r1(x0)}" y="${H - 6}">${f.jourCourt(jours[k].t, tz)}</text>`;
    graduations += `<path class="filet" d="M${r1(x0)} ${socle}h${r1(pas * HEURES_PAR_JOUR)}"/>`;
    heures.forEach((c, h) => {
      const x = x0 + h * pas;
      if (!c) return;
      if (c.t === choisi) xChoisi = x + pas / 2;
      if (c.t <= maintenant && maintenant < c.t + HEURE) xMaintenant = x + pas / 2;
      const l = Math.max(1, pas - 1.5);
      let bas = socle;
      for (const serie of ['go', 'averifier', 'limite']) {
        if (!c[serie]) continue;
        const joint = bas === socle ? 0 : 1;
        const b = Math.max(1, c[serie] * ech - joint);
        traces[serie] += `M${r1(x)} ${r1(bas - joint)}v${r1(-b)}h${r1(l)}v${r1(b)}z`;
        bas -= b + joint;
      }
    });
  });
  const repere = (x, classe, texte) => (x === null ? '' : `<path class="${classe}" d="M${r1(x)} ${haut - 4}V${socle}"/>`
    + `<text class="${classe}" x="${r1(Math.min(x, largeur - 4))}" y="11" text-anchor="${x < 60 ? 'start' : x > largeur - 70 ? 'end' : 'middle'}">${texte}</text>`);
  const marque = xChoisi !== null ? repere(xChoisi, 'choisi', `${f.jourCourt(choisi, tz)}, ${f.heure(choisi, tz)}`) : repere(xMaintenant, 'choisi', 'maintenant');
  return {
    svg: `<svg width="${largeur}" height="${H}" viewBox="0 0 ${largeur} ${H}" aria-hidden="true">`
      + `<path class="filet" d="M${gauche} ${haut}H${largeur - 10}"/><text class="axe" x="0" y="${haut + 4}">${sommet}</text><text class="axe" x="0" y="${socle}">0</text>`
      + `${graduations}${Object.entries(traces).map(([k, d]) => `<path class="${k}" d="${d}"/>`).join('')}${marque}${jourTxt}</svg>`,
    /** Case sous une abscisse. */
    sous(x) {
      const k = Math.floor((x - gauche) / parColonne);
      const h = Math.floor((x - gauche - k * parColonne) / pas);
      return cases[k]?.[Math.min(h, HEURES_PAR_JOUR - 1)] || null;
    },
    abscisse(t) {
      for (let k = 0; k < cases.length; k++) {
        const h = cases[k].findIndex((c) => c?.t === t);
        if (h >= 0) return gauche + k * parColonne + (h + 0.5) * pas;
      }
      return null;
    },
  };
}

/** Grille jour par heure d'un centre. Hauteur du bloc = qualité, la couleur ne fait que doubler. */
export function grille(c, jours, choisi, maintenant) {
  const cases = parJour(c, jours);
  const heures = Array.from({ length: HEURES_PAR_JOUR }, (_, k) => PREMIERE + k);
  const tete = heures.map((h) => `<th scope="col">${h % 3 === 0 ? h : `<span class="cache">${h}</span>`}</th>`).join('');
  const corps = jours.map((j, k) => {
    const cellules = cases[k].map((x) => {
      if (!x) return '<td></td>';
      const passe = x.t + HEURE <= maintenant;
      const nom = `${f.jourRelatif(x.t, c.tz, maintenant)}, ${f.heure(x.t, c.tz)} : ${NOMS[x.etat].toLowerCase()}${x.etat === 'go' && x.averifier ? ', ouverture à vérifier' : ''}`;
      return `<td class="${x.etat === 'go' && x.averifier ? 'averifier' : x.etat}${passe ? ' passe' : ''}${x.t === choisi ? ' choisi' : ''}"${passe ? '' : ` data-t="${x.t}"`} title="${f.echappe(nom)}"><i></i><span class="cache">${NOMS[x.etat]}</span></td>`;
    }).join('');
    return `<tr><th scope="row">${f.jourCourt(j.t, c.tz)}</th>${cellules}</tr>`;
  }).join('');
  return `<table class="grille"><thead><tr><th><span class="cache">Jour</span></th>${tete}</tr></thead><tbody>${corps}</tbody></table>`;
}

const PLAFOND_MAX = 4500;

/** Trois graphiques alignés sur la même échelle de temps : vent, hauteur libre, pluie. */
export function courbes(c, { mesures, limite, minimum, pleine, unite, depuis, nHeures, largeur }) {
  const g = 40, d = 58, w = largeur - g - d;
  const x = (k) => g + (k / (nHeures - 1)) * w;
  const debut = depuis;
  const points = mesures;
  let y0 = 0;
  const morceaux = [];
  const ECART = 44;
  const hautTotal = 24 + 128 + ECART + 112 + ECART + 56 + 26;
  const largeurHeure = w / (nHeures - 1);
  const minuits = Array.from({ length: nHeures }, (_, k) => k).filter((k) => local(c.tz, debut + k * HEURE).h === 0);
  // Fond de chaque graphique : nuits en gris clair, un filet à minuit.
  const fond = (y, h) => `<path class="nuits" d="${suites(nHeures, (k) => points[k]?.nuit).map(([a, l]) => {
    const gauche = Math.max(g, x(a) - largeurHeure / 2);
    const droite = Math.min(g + w, x(a + l - 1) + largeurHeure / 2);
    return `M${r1(gauche)} ${y}H${r1(droite)}V${y + h}H${r1(gauche)}z`;
  }).join('')}"/><path class="filet" d="${minuits.map((k) => `M${r1(x(k))} ${y}v${h}`).join('')}"/>`;

  // 1. Vent au sol
  y0 = 24;
  const maxVent = Math.max(limite * 1.35, ...points.map((p) => p?.rafale || 0)) * 1.05;
  const yv = (v) => y0 + 128 - (v / maxVent) * 128;
  const ligne = (cle, y) => points.map((p, k) => (p && Number.isFinite(p[cle]) ? `${k && points[k - 1] && Number.isFinite(points[k - 1][cle]) ? 'L' : 'M'}${r1(x(k))} ${r1(y(p[cle]))}` : '')).join('');
  const dernier = (cle) => { for (let k = nHeures - 1; k >= 0; k--) if (points[k] && Number.isFinite(points[k][cle])) return points[k][cle]; return 0; };
  let yVent = yv(dernier('vent')), yRaf = yv(dernier('rafale'));
  if (Math.abs(yVent - yRaf) < 14) { const m = (yVent + yRaf) / 2; yRaf = m - 7; yVent = m + 7; }
  morceaux.push(
    `${fond(y0, 128)}<text class="titre" x="0" y="${y0 - 11}">Vent au sol, ${f.echappe(f.UNITES[unite].nom)}</text>`
    + `<path class="filet" d="M${g} ${y0 + 128}H${g + w}"/>`
    + `<path class="limite-trait" d="M${g} ${r1(yv(limite))}H${g + w}"/><text class="axe" x="${g - 6}" y="${r1(yv(limite) + 4)}" text-anchor="end">${f.vitesse(limite, unite, false)}</text>`
    + `<text class="axe" x="${g - 6}" y="${y0 + 131}" text-anchor="end">0</text>`
    + `<path class="rafale" d="${ligne('rafale', yv)}"/><path class="vent" d="${ligne('vent', yv)}"/>`
    + `<text class="serie" x="${g + w + 6}" y="${r1(yRaf + 4)}">rafales</text><text class="serie fort" x="${g + w + 6}" y="${r1(yVent + 4)}">vent</text>`,
  );

  // 2. Hauteur libre sous les nuages : les nuages sont dessinés en gris, le ciel libre reste vide.
  const y1 = y0 + 128 + ECART;
  const yh = (h) => y1 + 112 - (Math.min(h, PLAFOND_MAX) / PLAFOND_MAX) * 112;
  const nuages = points.map((p, k) => (p && p.plafond !== null && p.plafond < PLAFOND_MAX ? `M${r1(x(k) - largeurHeure / 2)} ${y1}h${r1(largeurHeure)}V${r1(yh(p.plafond))}h${r1(-largeurHeure)}z` : '')).join('');
  morceaux.push(
    `${fond(y1, 112)}<text class="titre" x="0" y="${y1 - 13}">Hauteur libre sous les nuages, m</text>`
    + `<path class="nuage" d="${nuages}"/><path class="filet" d="M${g} ${y1 + 112}H${g + w}"/>`
    + `<path class="limite-trait" d="M${g} ${r1(yh(minimum))}H${g + w}"/><text class="axe" x="${g - 6}" y="${r1(yh(minimum) + 4)}" text-anchor="end">${f.nombre(minimum)}</text>`
    + (pleine - minimum > 900 ? `<path class="filet" d="M${g} ${r1(yh(pleine))}H${g + w}"/><text class="axe" x="${g - 6}" y="${r1(yh(pleine) + 4)}" text-anchor="end">${f.nombre(pleine)}</text>` : ''),
  );

  // 3. Pluie
  const y2 = y1 + 112 + ECART;
  const maxPluie = Math.max(1, ...points.map((p) => p?.pluie || 0));
  const gouttes = points.map((p, k) => (p?.pluie >= REPERES.gouttes ? `M${r1(x(k) - largeurHeure / 2 + 0.75)} ${y2 + 56}v${r1(-Math.max(2, (p.pluie / maxPluie) * 56))}h${r1(Math.max(1, largeurHeure - 1.5))}V${y2 + 56}z` : '')).join('');
  morceaux.push(
    `${fond(y2, 56)}<text class="titre" x="0" y="${y2 - 13}">Pluie, mm par heure</text><path class="filet" d="M${g} ${y2 + 56}H${g + w}"/><path class="pluie" d="${gouttes}"/>`
    + `<text class="axe" x="${g - 6}" y="${y2 + 8}" text-anchor="end">${f.nombre(maxPluie, 1)}</text><text class="axe" x="${g - 6}" y="${y2 + 59}" text-anchor="end">0</text>`,
  );

  // Heures et jours
  let axe = '';
  for (let k = 0; k < nHeures; k++) {
    const q = local(c.tz, debut + k * HEURE);
    if (q.h === 12) axe += `<text class="jour" x="${r1(x(k))}" y="${hautTotal - 6}" text-anchor="middle">${f.jourCourt(debut + k * HEURE, c.tz)}</text>`;
  }
  morceaux.push(axe, `<path class="lecture" d=""/>`);
  return {
    svg: `<svg class="courbes" width="${largeur}" height="${hautTotal}" viewBox="0 0 ${largeur} ${hautTotal}" role="img" aria-label="Vent, hauteur sous les nuages et pluie sur ${nHeures} heures. Les valeurs heure par heure sont dans le tableau dessous.">${morceaux.join('')}</svg>`,
    rangSous: (px) => Math.max(0, Math.min(nHeures - 1, Math.round(((px - g) / w) * (nHeures - 1)))),
    trait: (k) => [[y0, 128], [y1, 112], [y2, 56]].map(([y, h]) => `M${r1(x(k))} ${y}v${h}`).join(''),
  };
}

/** Jauge d'un critère : barre remplie jusqu'à la valeur, repères aux seuils. */
export function jauge(critere) {
  const { id, valeur } = critere;
  const barre = (part, reperes) => {
    const p = Math.max(0, Math.min(1, part));
    return `<span class="jauge ${critere.etat || 'inconnu'}" aria-hidden="true"><i style="width:${r1(p * 100)}%"></i>${reperes.map((x) => `<u style="left:${r1(Math.min(1, x) * 100)}%"></u>`).join('')}</span>`;
  };
  if (id !== 'jour' && id !== 'plafond' && !Number.isFinite(valeur)) return '';
  switch (id) {
    case 'vent': case 'rafale': return barre(valeur / (critere.limite * 1.6), [1 / 1.6]);
    case 'plafond': return barre((valeur ?? PLAFOND_MAX) / PLAFOND_MAX, [critere.limite / PLAFOND_MAX, critere.pleine / PLAFOND_MAX]);
    case 'pluie': return barre(valeur / 1, [REPERES.pluieMin]);
    case 'visibilite': return barre(valeur / 10000, [0.5, 0.8]);
    case 'ventHaut': return barre(valeur / (90 * NOEUD), [50 / 90, 70 / 90]);
    case 'froid': return barre((valeur + 45) / 55, [20 / 55]);
    default: return '';
  }
}

/** Vent et température selon la hauteur au-dessus du terrain. */
export function altitude(niveaux, unite) {
  const max = Math.max(20, ...niveaux.map((n) => n.vent));
  const lignes = [...niveaux].reverse().map((n) => `<tr><th scope="row">${f.nombre(Math.round(n.hauteur / 50) * 50)}</th>`
    + `<td><svg class="girouette" viewBox="0 0 20 20" role="img" aria-label="vent ${f.venantDe(n.direction)}"><path transform="rotate(${Math.round(n.direction + 180) % 360} 10 10)" d="M10 2l4.6 14-4.6-3-4.6 3z"/></svg></td>`
    + `<td class="barre"><i style="width:${r1((n.vent / max) * 100)}%"></i></td><td class="droite">${f.vitesse(n.vent, unite, false)}</td><td class="droite">${f.nombre(Math.round(n.temperature))}</td></tr>`).join('');
  return `<table class="altitude"><thead><tr><th scope="col">Hauteur, m</th><th scope="col"><span class="cache">Direction</span></th><th scope="col"></th><th scope="col" class="droite">Vent, ${f.UNITES[unite].nom}</th><th scope="col" class="droite">Temp., °C</th></tr></thead><tbody>${lignes}</tbody></table>`;
}
