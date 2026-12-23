// Feu vert : état de l'application, actualisation des données et affichage.
import { HEURE, PROFILS, distance, estNuit, limiteVent, mesureModele } from './moteur.js';
import { FUSEAU, local } from './temps.js';
import { DERNIERE, PREMIERE, caler, calculerSemaine, rattacherStations, releveProche, verdictA } from './calcul.js';
import { garder, previsions, profilAltitude, radar as lireRadar, releves as lireReleves, reprendre } from './meteo.js';
import { creerCarte } from './carte.js';
import { NOMS, lampe } from './lampes.js';
import * as g from './graphes.js';
import * as f from './format.js';
import * as t from './textes.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = f.echappe;
const MEMOIRE = 'feu-vert';
const MIN = 60000;
const PERIODES = { previsions: 60 * MIN, releves: 5 * MIN, radar: 10 * MIN };
const nomsPays = new Intl.DisplayNames(['fr'], { type: 'region' });
const nomPays = (cc) => nomsPays.of(cc) || cc;
const sansAccent = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const memoire = (() => { try { return JSON.parse(localStorage.getItem(MEMOIRE)) || {}; } catch { return {}; } })();
const etat = {
  centres: [], parId: new Map(), releves: new Map(),
  maintenant: Date.now(), choisi: null, fiche: null, montres: 40, position: null, couleur: 'verdict', radar: false,
  reglages: { profil: 'brevete', vent: PROFILS.brevete.vent, hauteurMin: PROFILS.brevete.hauteurMin, unite: 'ms', ignorerOuverture: false, ...memoire.reglages },
  filtres: { texte: '', pays: '', rayon: '', pac: false, tandem: false, haut: false, publie: false, suivis: false, lampe: null },
  tri: 'meilleur', suivis: new Set(memoire.suivis || []),
  dates: { previsions: 0, releves: 0, radar: 0 }, essais: { previsions: 0, releves: 0, radar: 0 }, progres: null, attente: false, erreur: null,
};
if (!PROFILS[etat.reglages.profil]) etat.reglages.profil = 'brevete';
if (!f.UNITES[etat.reglages.unite]) etat.reglages.unite = 'ms';
let carte = null;
let laFrise = null;

function memoriser() {
  try { localStorage.setItem(MEMOIRE, JSON.stringify({ reglages: etat.reglages, suivis: [...etat.suivis] })); } catch { /* navigation privée */ }
}

/* Calcul */

const instant = () => (etat.choisi === null ? etat.maintenant : etat.choisi + HEURE / 2);

function recalculer() {
  for (const c of etat.centres) if (c.serie) calculerSemaine(c, etat.reglages, etat.releves, etat.maintenant);
  juger();
}
function juger() {
  const ici = instant();
  for (const c of etat.centres) c.vue = verdictA(c, ici, etat.reglages, etat.choisi === null ? etat.releves : null);
}

const incertain = (c) => c.vue?.ouvert.etat === 'inconnu';
function passe(c) {
  const F = etat.filtres;
  return (!F.texte || c.cherche.includes(F.texte)) && (!F.pays || c.pays === F.pays)
    && (!F.pac || c.pac) && (!F.tandem || c.tandem) && (!F.haut || c.altitude >= 3900)
    && (!F.suivis || etat.suivis.has(c.id)) && (!F.rayon || !etat.position || c.km <= +F.rayon)
    && (!F.publie || c.ouverture?.length);
}
const categorie = (c) => c.vue?.etat || 'inconnu';

function trier(liste) {
  const parNom = (a, b) => a.nom.localeCompare(b.nom, 'fr');
  const note = (c) => {
    const e = categorie(c);
    if (e === 'go') return incertain(c) ? 1 + c.vue.charge / 10 : c.vue.charge / 10;
    if (e === 'limite') return (incertain(c) ? 3 : 2) + c.vue.charge / 10;
    if (c.prochain) return 10 + (c.prochain.debut - etat.maintenant) / HEURE + (c.prochain.averifier ? 0.5 : 0);
    if (c.prochainLimite) return 1000 + (c.prochainLimite.debut - etat.maintenant) / HEURE;
    return c.serie ? 5000 : 9000;
  };
  const cles = {
    meilleur: note,
    vertes: (c) => -(c.heuresVertes || 0),
    vent: (c) => c.vue?.mesure?.vent ?? 999,
    km: (c) => c.km ?? 99999,
    nom: () => 0,
  };
  const cle = cles[etat.tri] || note;
  return liste.map((c) => [cle(c), c]).sort((a, b) => a[0] - b[0] || parNom(a[1], b[1])).map((x) => x[1]);
}

/* Affichage */

const rendus = new WeakMap();
/** Remplace le contenu d'un élément seulement s'il a changé : la sélection et le défilement ne sautent pas. */
function poser(element, html) {
  if (rendus.get(element) === html) return false;
  rendus.set(element, html);
  element.innerHTML = html;
  return true;
}

let demande = 0;
/** Regroupe les demandes d'affichage en une seule par image. */
function afficher() {
  if (demande) return;
  demande = requestAnimationFrame(() => { demande = 0; dessiner(); });
}

function dessiner() {
  const base = etat.centres.filter(passe);
  const n = { go: 0, averifier: 0, limite: 0, non: 0, ferme: 0, nuit: 0, inconnu: 0 };
  for (const c of base) { const e = categorie(c); n[e === 'go' && incertain(c) ? 'averifier' : e] += 1; }
  const L = etat.filtres.lampe;
  const liste = L ? base.filter((c) => (L === 'averifier' ? categorie(c) === 'go' && incertain(c) : L === 'go' ? categorie(c) === 'go' && !incertain(c) : categorie(c) === L)) : base;
  afficherPhrase(base, n);
  afficherFeu(n);
  afficherCarte(liste);
  afficherFrise(base);
  afficherListe(trier(liste));
  if (etat.fiche) afficherFiche();
  document.title = `${n.go ? `(${n.go}) ` : ''}Feu vert, météo de saut en direct`;
}

function quandTexte() {
  if (etat.choisi === null) return 'maintenant';
  return `${f.jourRelatif(etat.choisi, FUSEAU, etat.maintenant)} à ${f.heure(etat.choisi, FUSEAU)}`;
}

function afficherPhrase(base, n) {
  const pret = etat.centres.some((c) => c.serie);
  let titre;
  let detail = '';
  if (!etat.centres.length || (!pret && !etat.erreur)) titre = 'Lecture de la météo';
  else if (!base.length) titre = 'Aucun centre avec ces filtres';
  else if (!pret && etat.erreur) titre = 'Prévisions indisponibles';
  else if (n.go) titre = `${f.pluriel(n.go, 'centre', 'centres')} au feu vert ${quandTexte()}`;
  else {
    const prochains = base.filter((c) => c.prochain && c.prochain.debut > etat.maintenant).sort((a, b) => (a.prochain.averifier - b.prochain.averifier) || (a.prochain.debut - b.prochain.debut));
    titre = `Aucun feu vert ${quandTexte()}.`;
    if (etat.choisi === null && prochains.length) {
      const p = prochains[0];
      titre += ` Le prochain : ${p.nom}, ${f.jourRelatif(p.prochain.debut, p.tz, etat.maintenant)} à ${f.heure(p.prochain.debut, p.tz)}${t.locale(p, p.prochain.debut)}`;
    }
  }
  if (pret && n.averifier) {
    const autre = n.go ? ['autre centre a', 'autres centres ont'] : ['centre a', 'centres ont'];
    detail = `${f.pluriel(n.averifier, ...autre)} la bonne météo, mais l'ouverture reste à vérifier : appelle avant.`;
  }
  const P = $('#phrase');
  if (P.textContent !== titre) P.textContent = titre;
  const [r, p] = [etat.dates.releves, etat.dates.previsions].map((x) => (x ? f.heure(x, FUSEAU) : ''));
  const fraicheur = r && r === p ? [`relevés et prévisions lus à ${r}`] : [r && `relevés lus à ${r}`, p && `prévisions lues à ${p}`].filter(Boolean);
  const jour = f.jourLong(etat.maintenant, FUSEAU);
  $('#sousphrase').textContent = detail;
  $('#fraicheur').textContent = `${jour[0].toUpperCase()}${jour.slice(1)}, ${f.heure(etat.maintenant, FUSEAU)}${fraicheur.length ? `, ${fraicheur.join(', ')}` : ''}.`;

  const A = $('#alerte');
  let message = '';
  if (etat.erreur) {
    const sans = etat.centres.filter((c) => !c.serie).length;
    const vieux = !etat.dates.previsions ? 'Rien à afficher pour l\'instant.' : sans ? `Il manque ${f.pluriel(sans, 'centre', 'centres')}.` : `Affichage des prévisions de ${f.heure(etat.dates.previsions, FUSEAU)}.`;
    message = etat.erreur.name === 'QuotaAtteint'
      ? `Open-Meteo limite ta connexion (${etat.erreur.message}). ${vieux}`
      : `${etat.erreur.message}. ${vieux}`;
  } else if (etat.attente) message = 'Open-Meteo demande une minute de pause, la suite arrive.';
  else if (etat.progres) message = `Prévisions en cours, ${etat.progres[0]} lots sur ${etat.progres[1]}.`;
  A.hidden = !message;
  poser(A, message ? h(message) + (etat.erreur ? ' <button type="button" id="reessayer">Réessayer</button>' : '') : '');
}

function afficherFeu(n) {
  for (const b of $$('#feu button')) {
    const l = b.dataset.lampe;
    $('b', b).textContent = f.nombre(n[l]);
    b.classList.toggle('allume', n[l] > 0);
    b.setAttribute('aria-pressed', String(etat.filtres.lampe === l));
  }
  $('#feu').classList.toggle('filtre', ['go', 'limite', 'non'].includes(etat.filtres.lampe));
  const reste = [['averifier', 'à vérifier'], ['ferme', n.ferme > 1 ? 'fermés' : 'fermé'], ['nuit', 'de nuit'], ['inconnu', 'sans donnée']]
    .filter(([k]) => n[k] || etat.filtres.lampe === k)
    .map(([k, mot]) => `<button type="button" data-lampe="${k}" aria-pressed="${etat.filtres.lampe === k}">${f.nombre(n[k])} ${mot}</button>`).join('');
  $('#reste').innerHTML = reste;
}

const LEGENDES = {
  vent: (u, l) => `vert jusqu'à ${f.vitesse(l * 0.8, u)}, orange jusqu'à ${f.vitesse(l, u)}, rouge au-delà. La flèche va dans le sens du vent.`,
  plafond: (u, l, m) => `base des nuages. Rouge sous ${f.hauteur(m)}, orange sous l'altitude de largage.`,
  pluie: () => 'vert sec, orange quelques gouttes, rouge dès 0,2 mm par heure ou orage.',
  visibilite: () => 'vert dès 8 km, orange dès 5 km, rouge en dessous.',
  ventHaut: (u) => `vert jusqu'à ${f.vitesse(50 * 0.514444, u)}, orange jusqu'à ${f.vitesse(70 * 0.514444, u)}, rouge au-delà.`,
  froid: () => 'orange sous \u221225 °C.',
};
LEGENDES.rafale = LEGENDES.vent;

function afficherCarte(liste) {
  if (!carte) return;
  const u = etat.reglages.unite;
  const parCritere = etat.couleur !== 'verdict';
  $('.cadre').classList.toggle('par-critere', parCritere);
  carte.majPoints(liste.map((c) => {
    const p = { id: c.id, pays: c.pays, lat: c.lat, lon: c.lon, rang: c.rang, etat: categorie(c), averifier: incertain(c), info: `${h(c.nom)}<i>${h(t.raison(c, c.vue, u))}</i>` };
    if (parCritere) {
      const x = c.vue?.criteres.find((k) => k.id === etat.couleur);
      if (x) p.info = `${h(c.nom)}<i>${t.LIBELLES[x.id]} : ${h(t.valeur(x, u, c.tz))}</i>`;
      p.etat = x?.etat || 'inconnu';
      p.averifier = false;
      p.valeur = x ? h(t.etiquette(x, u)) : '';
      if (etat.couleur === 'vent' || etat.couleur === 'rafale') p.direction = c.vue?.mesure?.direction ?? null;
    }
    return p;
  }), etat.fiche);
  const cles = parCritere
    ? `<span>${h(LEGENDES[etat.couleur](u, etat.reglages.vent, etat.reglages.hauteurMin))}</span>`
    : [['go', 'feu vert'], ['averifier', 'météo bonne, ouverture à vérifier'], ['limite', 'limite'], ['non', 'non'], ['ferme', 'fermé'], ['nuit', 'nuit']]
      .map(([e, mot]) => `<span>${lampe(e === 'averifier' ? 'go' : e, { averifier: e === 'averifier' })}${mot}</span>`).join('');
  const pluie = etat.radar && etat.dates.radar ? `<span>Radar de ${f.heure(etat.dates.radar, FUSEAU)} : plus c'est foncé, plus il pleut.</span>` : '';
  poser($('#legende'), cles + pluie);
}

function afficherFrise(base) {
  const jours = g.septJours(FUSEAU, etat.maintenant);
  const depart = Math.floor(etat.maintenant / HEURE) * HEURE;
  const rang = new Map(jours.map((j, k) => [j.iso, k]));
  const cases = jours.map(() => new Array(g.HEURES_PAR_JOUR).fill(null));
  const parHeure = new Map();
  for (let x = 0; x < 168; x++) {
    const q = local(FUSEAU, depart + x * HEURE);
    const k = rang.get(q.iso);
    if (k === undefined || q.h < PREMIERE || q.h > DERNIERE) continue;
    const c = { t: depart + x * HEURE, go: 0, averifier: 0, limite: 0 };
    cases[k][q.h - PREMIERE] = c;
    parHeure.set(x, c);
  }
  for (const c of base) {
    if (!c.etats) continue;
    const dec = Math.round((depart - c.serie.t0) / HEURE);
    for (const [x, case_] of parHeure) {
      const e = c.etats[x + dec];
      const doute = c.averifier[x + dec];
      if (etat.filtres.publie && doute) continue;
      if (e === 'go') case_[doute ? 'averifier' : 'go'] += 1; else if (e === 'limite') case_.limite += 1;
    }
  }
  const conteneur = $('#defile');
  const style = getComputedStyle(conteneur);
  const dispo = conteneur.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  laFrise = g.frise({ cases, jours, tz: FUSEAU, largeur: dispo >= 680 ? dispo : 7 * 118 + 34, choisi: etat.choisi, maintenant: etat.maintenant });
  laFrise.cases = cases.flat().filter(Boolean);
  const E = $('#frise');
  E.innerHTML = laFrise.svg;
  const actuelle = laFrise.cases.findIndex((c) => c.t === etat.choisi);
  E.setAttribute('aria-valuemin', '0');
  E.setAttribute('aria-valuemax', String(laFrise.cases.length - 1));
  E.setAttribute('aria-valuenow', String(Math.max(0, actuelle)));
  E.setAttribute('aria-valuetext', etat.choisi === null ? 'maintenant' : infoFrise(laFrise.cases[actuelle]));
  $('#maintenant').hidden = etat.choisi === null;
  $('#info').textContent = etat.choisi !== null && actuelle >= 0 ? infoFrise(laFrise.cases[actuelle]) : 'Appuie sur une heure pour voir la carte et la liste à ce moment-là.';
}
function infoFrise(c) {
  if (!c) return '';
  const j = f.jourRelatif(c.t, FUSEAU, etat.maintenant);
  return `${j[0].toUpperCase()}${j.slice(1)} à ${f.heure(c.t, FUSEAU)} : ${f.pluriel(c.go, 'feu vert', 'feux verts')}, ${f.nombre(c.averifier)} à vérifier, ${f.pluriel(c.limite, 'limite', 'limites')}.`;
}

function ligne(c) {
  const e = categorie(c);
  const doute = e === 'go' && incertain(c);
  const jours = c.etats ? g.septJours(c.tz, etat.maintenant) : null;
  const pourquoi = [t.raison(c, c.vue, etat.reglages.unite)];
  if (e !== 'go' && c.etats) pourquoi.push(t.suite(c, etat.maintenant));
  const lieu = [c.cherche.startsWith(sansAccent(c.ville)) || sansAccent(c.nom).includes(sansAccent(c.ville)) ? '' : c.ville, nomPays(c.pays), etat.position ? f.distanceTexte(c.km) : ''].filter(Boolean).join(', ');
  return `<li><a class="ligne" href="#${c.id}" data-id="${c.id}">${lampe(e, { averifier: doute })}<span class="cache">${doute ? 'Feu vert à vérifier' : NOMS[e]} :</span>`
    + `<span><span class="qui"><span class="nom">${h(c.nom)}</span> <span class="ou">${h(lieu)}</span></span><span class="pourquoi">${h(pourquoi.join('. '))}</span></span>`
    + `${jours ? g.ruban(c, jours) + `<span class="cache">${h(g.rubanTexte(c, jours, etat.maintenant))}</span>` : '<span></span>'}</a></li>`;
}

function afficherListe(liste) {
  $('#nombre').textContent = f.pluriel(liste.length, 'centre', 'centres');
  const jours = g.septJours(FUSEAU, etat.maintenant);
  const choisi = etat.choisi === null ? null : local(FUSEAU, etat.choisi).iso;
  $('#jours').innerHTML = jours.map((j) => `<span class="${j.iso === choisi ? 'actif' : ''}">${f.jourCourt(j.t, FUSEAU).slice(0, 3)}</span>`).join('');
  const U = $('#lignes');
  const foyer = U.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const html = liste.slice(0, etat.montres).map(ligne).join('') || `<li class="vide">Aucun centre avec ces filtres. <button type="button" id="effacer" class="retour">Effacer les filtres</button></li>`;
  if (poser(U, html) && foyer) U.querySelector(`[data-id="${foyer}"]`)?.focus({ preventScroll: true });
  const reste = liste.length - etat.montres;
  $('#plus').hidden = reste <= 0;
  $('#plus').textContent = `Afficher ${Math.min(80, reste)} centres de plus`;
}

/* Fiche d'un centre */

const profils = new Map();
async function chargerProfil(c) {
  const p = profils.get(c.id);
  if (p && (p.enCours || p.donnees && Date.now() - p.quand < PERIODES.previsions)) return;
  profils.set(c.id, { enCours: true });
  try {
    profils.set(c.id, { donnees: await profilAltitude(c), quand: Date.now() });
  } catch (e) {
    profils.set(c.id, { erreur: e.name === 'QuotaAtteint' ? 'Open-Meteo limite ta connexion pour l\'instant.' : 'Vent en altitude indisponible pour l\'instant.', quand: Date.now() });
  }
  if (etat.fiche === c.id) afficher();
}

function noticeNotam(cc) {
  if (cc === 'FR') return ['SOFIA-Briefing', 'https://sofia-briefing.aviation-civile.gouv.fr/'];
  if (cc === 'GB' || cc === 'JE') return ['NATS', 'https://nats-uk.ead-it.com/'];
  return ['EAD, Eurocontrol', 'https://www.ead.eurocontrol.int/'];
}

let lesCourbes = null;
function afficherFiche() {
  const c = etat.parId.get(etat.fiche);
  const F = $('#fiche');
  if (!c) return;
  const u = etat.reglages.unite;
  const v = c.vue;
  const e = categorie(c);
  const doute = e === 'go' && incertain(c);
  const jours = g.septJours(c.tz, etat.maintenant);
  const autreFuseau = local(c.tz, etat.maintenant).heure !== local(FUSEAU, etat.maintenant).heure;
  const allumee = e === 'ferme' || e === 'nuit' ? null : e;
  const lieu = [`${h(c.ville)}, ${h(nomPays(c.pays))}`];
  if (etat.position) lieu.push(`à ${f.distanceTexte(c.km)} de toi`);
  if (autreFuseau) lieu.push(`il y est ${f.heure(etat.maintenant, c.tz)}`);

  const titre = doute ? 'Météo au vert, ouverture à vérifier' : e === 'go' ? 'Feu vert' : e === 'ferme' || e === 'nuit' ? t.raison(c, v, u) : `${NOMS[e]}. ${t.raison(c, v, u)}`;
  const lignes = [];
  if (v && (e === 'ferme' || e === 'nuit') && v.meteo !== 'inconnu') lignes.push(`La météo seule serait ${v.meteo === 'go' ? 'bonne' : v.meteo === 'limite' ? 'limite' : 'mauvaise'}`);
  if (e !== 'go' && c.etats) lignes.push(t.suite(c, etat.maintenant));
  else if (c.etats && etat.choisi === null) lignes.push(c.prochain?.debut <= etat.maintenant ? `Le créneau tient jusqu'à ${f.heure(c.prochain.fin, c.tz)}` : 'Le créneau se referme dans l\'heure');
  const quand = etat.choisi === null ? 'Maintenant' : `${f.jourLong(etat.choisi, c.tz)}, ${f.heure(etat.choisi, c.tz)}`;

  let html = `<div class="fiche-tete"><button type="button" class="retour" data-action="fermer">Retour à la liste</button>`
    + `<button type="button" class="suivre" data-action="suivre" aria-pressed="${etat.suivis.has(c.id)}">${etat.suivis.has(c.id) ? 'Ne plus suivre' : 'Suivre ce centre'}</button></div>`
    + `<h2>${h(c.nom)}</h2><p class="lieu">${lieu.join(', ')}</p>`
    + `<div class="verdict"><span class="petit-feu" aria-hidden="true"><i class="${allumee === 'go' ? 'go' : ''}"></i><i class="${allumee === 'limite' ? 'limite' : ''}"></i><i class="${allumee === 'non' ? 'non' : ''}"></i></span>`
    + `<p><strong>${h(titre)}</strong>${h(lignes.join('. '))}</p></div>`;
  if (!c.confirme) html += '<p>Aucune trace d\'activité récente trouvée en ligne pour ce centre. Appelle avant tout.</p>';

  if (v) {
    const ouvert = { ouvert: ['go', etat.reglages.ignorerOuverture ? 'ignorée, selon ton réglage' : 'jour d\'ouverture'], inconnu: ['averifier', t.motifDoute(v.ouvert)], ferme: ['ferme', t.motifFermeture(v.ouvert, local(c.tz, v.instant)).toLowerCase()] }[v.ouvert.etat];
    html += `<h3>${h(quand[0].toUpperCase() + quand.slice(1))}</h3><table class="criteres"><tbody>`
      + v.criteres.map((x) => `<tr><th scope="row"><span class="critere">${lampe(x.etat || 'inconnu')}<span>${t.LIBELLES[x.id]}<span class="cache"> : ${x.etat ? NOMS[x.etat] : 'sans donnée'}</span></span></span></th>`
        + `<td class="valeur">${h(t.valeur(x, u, c.tz))}<small>${h(t.regle(x, u, v.instant))}</small></td><td class="mesure">${g.jauge(x)}</td></tr>`).join('')
      + `<tr><th scope="row"><span class="critere">${lampe(ouvert[0] === 'averifier' ? 'go' : ouvert[0], { averifier: ouvert[0] === 'averifier' })}Ouverture</span></th><td class="valeur" colspan="2">${h(ouvert[1])}</td></tr></tbody></table>`;
  }
  if (c.etats) html += `<h3>La semaine, heure par heure</h3>${g.grille(c, jours, etat.choisi, etat.maintenant)}`;
  if (c.serie) html += '<h3>Prévisions sur trois jours</h3><p class="lecture-texte" id="lecture"></p><div id="courbes"></div>';

  const P = profils.get(c.id);
  html += '<h3>Vent selon la hauteur</h3>';
  if (P?.donnees) {
    const i = Math.max(0, Math.min(P.donnees.n - 1, Math.floor((instant() - P.donnees.t0) / HEURE)));
    html += g.altitude(P.donnees.a(i).filter((x) => x.hauteur < 5700), u);
  } else html += `<p>${h(P?.erreur || 'Lecture en cours.')}</p>`;

  const R = releveProche(c, etat.releves, etat.maintenant);
  html += '<h3>Relevé d\'aéroport le plus proche</h3>';
  html += R
    ? `<p>${h(R.nom)} (${R.code}), à ${f.distanceTexte(R.km)}, ${f.age(R.metar.heure, etat.maintenant)}. ${h(t.metarEnClair(R.metar, u))}${R.utile ? '' : ' Trop loin ou trop différent en altitude pour corriger la prévision.'}</p><p class="brut">${h(R.metar.brut)}</p>`
    : '<p>Pas de relevé récent à moins de 120 km. Le verdict vient des prévisions seules.</p>';

  const [notamNom, notamLien] = noticeNotam(c.pays);
  const lien = (url, texte) => `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(texte)}</a>`;
  const formations = [c.pac && 'PAC', c.tandem && 'tandem'].filter(Boolean).join(', ');
  const infos = [
    ['Ouverture', `${h(c.ouvertureTexte || 'Non publiée')}${c.source ? `<br>${lien(c.source, 'Vérifier la source')}` : ''}`],
    c.altitude && ['Largage', f.hauteur(c.altitude)],
    c.avion && ['Avion', h(c.avion)],
    formations && ['Propose', formations],
    ['Terrain', `${h(c.terrain || c.ville)}${c.oaci ? ` (${h(c.oaci)})` : ''}`],
    c.tel && ['Téléphone', `<a href="tel:${c.tel.replace(/ /g, '')}">${h(c.tel)}</a>`],
    c.site && ['Site', lien(c.site, new URL(c.site).hostname.replace(/^www\./, ''))],
    ['Y aller', lien(`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`, 'Ouvrir l\'itinéraire')],
    c.pays !== 'AE' && ['NOTAM', lien(notamLien, notamNom)],
  ].filter(Boolean);
  html += `<h3>Pratique</h3><dl class="infos">${infos.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;

  const haut = F.scrollTop;
  const foyer = F.contains(document.activeElement) ? document.activeElement.dataset.action : null;
  if (poser(F, html)) {
    F.scrollTop = haut;
    if (foyer) $(`[data-action="${foyer}"]`, F)?.focus({ preventScroll: true });
    if (c.serie) dessinerCourbes(c);
  }
}

function dessinerCourbes(c) {
  const s = c.serie;
  const E = $('#courbes');
  const N = 72;
  let i0 = Math.floor((etat.maintenant - s.t0) / HEURE);
  if (etat.choisi !== null) i0 = Math.max(i0, Math.floor((etat.choisi - s.t0) / HEURE) - 24);
  i0 = Math.max(0, Math.min(i0, s.n - 1 - N));
  const mesures = Array.from({ length: N }, (_, k) => {
    const i = i0 + k;
    return { ...mesureModele(s, i), t: s.t0 + i * HEURE, nuit: estNuit(c.soleils[i], s.t0 + (i + 0.5) * HEURE) };
  });
  const lim = limiteVent(c.pays, etat.reglages).valeur;
  const pleine = c.altitude || 4000;
  lesCourbes = g.courbes(c, {
    mesures, limite: lim, minimum: Math.min(etat.reglages.hauteurMin, pleine), pleine, unite: etat.reglages.unite,
    depuis: s.t0 + i0 * HEURE, nHeures: N, largeur: Math.max(300, E.clientWidth),
  });
  lesCourbes.mesures = mesures;
  lesCourbes.tz = c.tz;
  E.innerHTML = lesCourbes.svg;
  const k = etat.choisi === null ? 0 : mesures.findIndex((m) => m.t === etat.choisi);
  lire(Math.max(0, k));
}
function lire(k) {
  const m = lesCourbes?.mesures[k];
  if (!m) return;
  const u = etat.reglages.unite;
  $('#courbes .lecture')?.setAttribute('d', lesCourbes.trait(k));
  $('#lecture').textContent = `${f.jourCourt(m.t, lesCourbes.tz)}, ${f.heure(m.t, lesCourbes.tz)} : vent ${f.vitesse(m.vent, u, false)}, rafales ${f.vitesse(m.rafale, u)}, ${m.plafond === null ? 'ciel libre' : `nuages à ${f.hauteur(m.plafond)}`}, ${f.pluie(m.pluie)}, ${f.degres(m.temperature)}.`;
}

let ouverteIci = false;
/** Ferme la fiche sans laisser d'étape en trop dans l'historique : le retour du téléphone reste cohérent. */
function fermer() {
  if (ouverteIci) { history.back(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  ouvrir('');
}
function choisirCentre(id) {
  if (etat.fiche) location.replace(`#${id}`); else location.hash = id;
}

function ouvrir(id) {
  const c = etat.parId.get(id);
  const F = $('#fiche');
  etat.fiche = c ? id : null;
  F.hidden = !c;
  $('#liste').hidden = !!c && matchMedia('(min-width: 1000px)').matches;
  document.documentElement.classList.toggle('fiche-ouverte', !!c);
  if (c) {
    rendus.delete(F);
    chargerProfil(c);
    carte?.montrer(c);
    afficherFiche();
    F.scrollTop = 0;
    F.focus({ preventScroll: true });
  }
  afficher();
}

/* Données en direct */

/** Heure affichée : celle de la prévision la plus ancienne à l'écran. */
function daterPrevisions() {
  etat.dates.previsions = etat.centres.reduce((t, c) => (c.serie ? Math.min(t, c.recue) : t), Infinity);
  if (etat.dates.previsions === Infinity) etat.dates.previsions = 0;
}

let previsionsEnCours = false;
async function actualiserPrevisions() {
  if (previsionsEnCours) return;
  const aLire = etat.centres.filter((c) => !c.serie || Date.now() - c.recue > PERIODES.previsions - MIN);
  if (!aLire.length) return;
  previsionsEnCours = true;
  etat.erreur = null;
  etat.essais.previsions = Date.now();
  etat.progres = [0, Math.ceil(aLire.length / 50)];
  afficher();
  try {
    await previsions(aLire, {
      surLot(id, serie) { caler(etat.parId.get(id), serie, Date.now()); },
      surProgres(n, total) { etat.attente = false; etat.progres = [n, total]; recalculer(); afficher(); },
      surAttente() { etat.attente = true; afficher(); },
    });
  } catch (e) {
    etat.erreur = e;
  }
  previsionsEnCours = false;
  daterPrevisions();
  garder(etat.centres.filter((c) => c.serie).map((c) => [c.id, c.serie, c.recue]));
  etat.progres = null;
  etat.attente = false;
  recalculer();
  afficher();
}

async function actualiserReleves() {
  etat.essais.releves = Date.now();
  try {
    const codes = [...new Set(etat.centres.flatMap((c) => c.stations.slice(0, 3).map((s) => s.code)))];
    etat.releves = await lireReleves(codes);
    etat.dates.releves = Date.now();
    recalculer();
    afficher();
  } catch { /* les prévisions suffisent, on retentera dans cinq minutes */ }
}

async function actualiserRadar() {
  etat.essais.radar = Date.now();
  try {
    const r = await lireRadar();
    if (!etat.radar) return;
    etat.dates.radar = r.heure;
    carte.pluie(r.tuiles);
  } catch {
    etat.dates.radar = 0;
  }
  afficher();
}

/** Toutes les 20 secondes, onglet visible : avance l'horloge et rafraîchit ce qui est périmé. */
function battement() {
  if (document.hidden) return;
  const avant = etat.maintenant;
  etat.maintenant = Date.now();
  if (Math.floor(avant / MIN) !== Math.floor(etat.maintenant / MIN)) {
    if (etat.choisi !== null && etat.choisi + HEURE <= etat.maintenant) etat.choisi = null;
    if (Math.floor(avant / HEURE) !== Math.floor(etat.maintenant / HEURE)) recalculer(); else juger();
    afficher();
  }
  const perime = (quoi) => etat.maintenant - Math.max(etat.dates[quoi], etat.essais[quoi]) > PERIODES[quoi];
  if (perime('releves')) actualiserReleves();
  // S'il manque des centres, on ne redemande qu'eux au bout de dix minutes.
  if (etat.erreur ? etat.maintenant - etat.essais.previsions > 10 * MIN : perime('previsions')) actualiserPrevisions();
  if (etat.radar && etat.maintenant - etat.essais.radar > PERIODES.radar) actualiserRadar();
}

/* Réglages et commandes */

function afficherReglages() {
  const r = etat.reglages;
  $(`#profil input[value=${r.profil}]`).checked = true;
  $(`#unite input[value=${r.unite}]`).checked = true;
  $('#ventmax').textContent = f.vitesse(r.vent, r.unite);
  $('#hauteur').value = String(r.hauteurMin);
  $('#ignorer').checked = r.ignorerOuverture;
  $('#resume').textContent = `${PROFILS[r.profil].nom}, vent max ${f.vitesse(r.vent, r.unite)}, sortie mini ${f.hauteur(r.hauteurMin)}`;
}
function regler(changement) {
  Object.assign(etat.reglages, changement);
  memoriser();
  afficherReglages();
  recalculer();
  afficher();
}
function choisirHeure(x) {
  etat.choisi = x;
  juger();
  afficher();
}

function brancher() {
  $('#deplier').addEventListener('click', () => {
    const ouvert = $('#champs').classList.toggle('ouvert');
    $('#deplier').setAttribute('aria-expanded', String(ouvert));
    $('#deplier .lien').textContent = ouvert ? 'Fermer' : 'Modifier';
  });
  $('#profil').addEventListener('change', (e) => { const p = PROFILS[e.target.value]; regler({ profil: e.target.value, vent: p.vent, hauteurMin: p.hauteurMin }); });
  $('#unite').addEventListener('change', (e) => regler({ unite: e.target.value }));
  $('#hauteur').addEventListener('change', (e) => regler({ hauteurMin: +e.target.value }));
  $('#ignorer').addEventListener('change', (e) => regler({ ignorerOuverture: e.target.checked }));
  $('#champs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pas]');
    if (!b) return;
    const k = f.UNITES[etat.reglages.unite];
    const pas = etat.reglages.unite === 'ms' ? 0.5 : 1;
    const valeur = Math.round((etat.reglages.vent * k.facteur) / pas) * pas + Number(b.dataset.pas) * pas;
    regler({ vent: Math.min(16, Math.max(2, valeur / k.facteur)) });
  });

  $('.feu-bloc').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lampe]');
    if (!b) return;
    etat.filtres.lampe = etat.filtres.lampe === b.dataset.lampe ? null : b.dataset.lampe;
    etat.montres = 40;
    if (etat.fiche) fermer();
    afficher();
  });

  $('#couleur').addEventListener('change', (e) => { etat.couleur = e.target.value; afficher(); });
  $('.carte-bloc').addEventListener('click', (e) => { const b = e.target.closest('[data-vue]'); if (b) carte?.aller(b.dataset.vue); });
  $('#radar').addEventListener('change', (e) => {
    etat.radar = e.target.checked;
    if (etat.radar) actualiserRadar(); else { carte?.pluie(null); afficher(); }
  });
  $('#moi').addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!navigator.geolocation) { b.textContent = 'Position indisponible'; return; }
    b.textContent = 'Recherche…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      b.textContent = 'Autour de moi';
      etat.position = { lat: coords.latitude, lon: coords.longitude };
      for (const c of etat.centres) c.km = distance(etat.position.lat, etat.position.lon, c.lat, c.lon);
      etat.tri = 'km';
      $('#tri').value = 'km';
      $('#rayon').hidden = false;
      carte?.situer(etat.position.lat, etat.position.lon);
      afficher();
    }, () => { b.textContent = 'Position refusée'; setTimeout(() => { b.textContent = 'Autour de moi'; }, 4000); }, { timeout: 12000, maximumAge: 600000 });
  });

  const E = $('#frise');
  const sous = (e) => laFrise?.sous(e.clientX - E.getBoundingClientRect().left);
  E.addEventListener('click', (e) => { const c = sous(e); if (c) choisirHeure(c.t); });
  E.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { const c = sous(e); if (c) $('#info').textContent = infoFrise(c); } });
  E.addEventListener('pointerleave', () => afficher());
  E.addEventListener('keydown', (e) => {
    const cases = laFrise?.cases;
    if (!cases) return;
    const i = Math.max(0, cases.findIndex((c) => c.t === etat.choisi));
    const vers = { ArrowRight: i + (etat.choisi === null ? 0 : 1), ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageDown: i - g.HEURES_PAR_JOUR, PageUp: i + g.HEURES_PAR_JOUR, End: cases.length - 1 }[e.key];
    if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); choisirHeure(null); return; }
    if (vers === undefined) return;
    e.preventDefault();
    const c = cases[Math.max(0, Math.min(cases.length - 1, vers))];
    choisirHeure(c.t);
    const x = laFrise.abscisse(c.t);
    if (x !== null) $('#defile').scrollTo({ left: x - $('#defile').clientWidth / 2 });
  });
  $('#maintenant').addEventListener('click', () => { choisirHeure(null); $('#defile').scrollTo({ left: 0 }); });

  $('#recherche').addEventListener('input', (e) => { etat.filtres.texte = sansAccent(e.target.value.trim()); etat.montres = 40; afficher(); });
  $('#pays').addEventListener('change', (e) => { etat.filtres.pays = e.target.value; etat.montres = 40; afficher(); });
  $('#tri').addEventListener('change', (e) => { etat.tri = e.target.value; if (etat.tri === 'km' && !etat.position) $('#moi').click(); afficher(); });
  $('#rayon').addEventListener('change', (e) => { etat.filtres.rayon = e.target.value; afficher(); });
  $('.coches').addEventListener('change', (e) => { etat.filtres[e.target.dataset.filtre] = e.target.checked; etat.montres = 40; afficher(); });
  $('#plus').addEventListener('click', () => { etat.montres += 80; afficher(); });
  document.addEventListener('click', (e) => {
    if (e.target.closest('#reessayer')) actualiserPrevisions();
    if (e.target.closest('#effacer')) {
      Object.assign(etat.filtres, { texte: '', pays: '', rayon: '', pac: false, tandem: false, haut: false, publie: false, suivis: false, lampe: null });
      $('#recherche').value = ''; $('#pays').value = ''; $('#rayon').value = '';
      $$('.coches input').forEach((x) => { x.checked = false; });
      afficher();
    }
  });

  const F = $('#fiche');
  F.addEventListener('click', (e) => {
    const cellule = e.target.closest('[data-t]');
    if (cellule) { choisirHeure(+cellule.dataset.t); return; }
    const b = e.target.closest('[data-action]');
    if (b?.dataset.action === 'fermer') fermer();
    if (b?.dataset.action === 'suivre') {
      if (etat.suivis.has(etat.fiche)) etat.suivis.delete(etat.fiche); else etat.suivis.add(etat.fiche);
      memoriser();
      afficher();
    }
  });
  F.addEventListener('pointermove', (e) => { const s = e.target.closest('.courbes'); if (s) lire(lesCourbes.rangSous(e.clientX - s.getBoundingClientRect().left)); });
  F.addEventListener('pointerdown', (e) => { const s = e.target.closest('.courbes'); if (s) lire(lesCourbes.rangSous(e.clientX - s.getBoundingClientRect().left)); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && etat.fiche && !e.target.closest('#frise')) fermer(); });
  addEventListener('hashchange', () => {
    const id = etat.fiche;
    ouvrir(location.hash.slice(1));
    ouverteIci = !!etat.fiche && (ouverteIci || !id);
    if (!etat.fiche && id) $(`.ligne[data-id="${id}"]`)?.focus({ preventScroll: true });
  });

  let largeur = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === largeur) return;
    largeur = innerWidth;
    rendus.delete($('#fiche'));
    if (etat.fiche) $('#liste').hidden = matchMedia('(min-width: 1000px)').matches;
    afficher();
  });
  document.addEventListener('visibilitychange', battement);
  setInterval(battement, 20000);
}

async function demarrer() {
  afficherReglages();
  brancher();
  let donnees;
  try {
    donnees = await Promise.all(['centres', 'pays', 'villes', 'stations'].map(async (n) => {
      const r = await fetch(new URL(`../data/${n}.json`, import.meta.url));
      if (!r.ok) throw new Error(`Fichier ${n} illisible`);
      return r.json();
    }));
  } catch (e) {
    etat.erreur = new Error('La liste des centres n\'a pas pu être lue');
    afficher();
    return;
  }
  const [centres, pays, villes, stations] = donnees;
  const terrains = new Map();
  for (const c of centres) {
    const cle = `${c.lat.toFixed(2)},${c.lon.toFixed(2)}`;
    c.rang = terrains.get(cle) || 0;
    terrains.set(cle, c.rang + 1);
    c.cherche = sansAccent(`${c.nom} ${c.ville} ${c.terrain || ''} ${nomPays(c.pays)} ${c.oaci || ''}`);
    etat.parId.set(c.id, c);
  }
  etat.centres = centres;
  rattacherStations(centres, stations);
  const compte = new Map();
  for (const c of centres) compte.set(c.pays, (compte.get(c.pays) || 0) + 1);
  $('#pays').insertAdjacentHTML('beforeend', [...compte].sort((a, b) => nomPays(a[0]).localeCompare(nomPays(b[0]), 'fr')).map(([cc, n]) => `<option value="${cc}">${h(nomPays(cc))} (${n})</option>`).join(''));
  carte = creerCarte($('#carte'), $('#medaillon'), { pays, villes, surChoix: choisirCentre });

  for (const [id, serie, recue] of await reprendre()) {
    const c = etat.parId.get(id);
    if (c && Date.now() - recue < 24 * HEURE) caler(c, serie, recue);
  }
  daterPrevisions();
  recalculer();
  afficher();
  if (location.hash) ouvrir(location.hash.slice(1));
  actualiserReleves();
  actualiserPrevisions();
}

demarrer();
