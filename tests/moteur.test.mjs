import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOEUD, HEURE, evaluer, limiteVent, mesureModele, plafondEstime, croiserReleve, ouverture, prochainCreneau, distance,
} from '../js/moteur.js';

const midi = Date.UTC(2026, 5, 20, 12);
const jour = { lever: midi - 8 * HEURE, coucher: midi + 8 * HEURE, polaire: null };
const ouvert = { etat: 'ouvert', saison: true };
const breveté = { profil: 'brevete', vent: 11, hauteurMin: 1500 };
const centre = { pays: 'FR', altitude: 4000 };
const beau = {
  vent: 3, rafale: 5, direction: 200, plafond: null, bas: 5, pluie: 0, visibilite: 30000,
  ventHaut: 12, tempHaut: -8, code: 0, orage: false, brouillard: false,
};
const juge = (plus = {}, options = {}) => evaluer({
  centre, mesure: { ...beau, ...plus }, instant: midi, soleil: jour, ouvert, reglages: breveté, ...options,
});

test('beau temps : feu vert', () => {
  const v = juge();
  assert.equal(v.etat, 'go'); assert.equal(v.raison, null);
});

test('vent : non au-dessus de la limite, limite à partir de 80 %', () => {
  assert.equal(juge({ vent: 11.1, rafale: 11.1 }).etat, 'non');
  assert.equal(juge({ vent: 9, rafale: 9 }).etat, 'limite');
  assert.equal(juge({ vent: 8.7, rafale: 8.7 }).etat, 'go');
});

test('les rafales comptent autant que le vent moyen', () => {
  const v = juge({ rafale: 12 });
  assert.equal(v.etat, 'non'); assert.equal(v.raison.id, 'rafale');
});

test('un élève est arrêté bien avant un breveté', () => {
  const reglages = { profil: 'eleve', vent: 7, hauteurMin: 3000 };
  assert.equal(juge({ vent: 6, rafale: 8 }, { reglages }).etat, 'non');
  assert.equal(juge({ vent: 6, rafale: 8 }).etat, 'go');
});

test('la règle du pays l\'emporte si elle est plus stricte, jamais l\'inverse', () => {
  assert.equal(limiteVent('GB', { profil: 'brevete', vent: 11 }).source, 'British Skydiving');
  assert.ok(limiteVent('GB', { profil: 'brevete', vent: 11 }).valeur < 10.3);
  assert.deepEqual(limiteVent('GB', { profil: 'brevete', vent: 6 }), { valeur: 6, source: null });
  assert.deepEqual(limiteVent('ES', { profil: 'brevete', vent: 11 }), { valeur: 11, source: null });
  const gb = juge({ vent: 5, rafale: 10.5 }, { centre: { pays: 'GB', altitude: 4000 }, reglages: { ...breveté, vent: 14 } });
  assert.equal(gb.etat, 'non');
});

test('plafond : non sous la hauteur mini, limite sous la hauteur pleine', () => {
  assert.equal(juge({ plafond: 1200 }).raison.id, 'plafond');
  assert.equal(juge({ plafond: 1200 }).etat, 'non');
  assert.equal(juge({ plafond: 2500 }).etat, 'limite');
  assert.equal(juge({ plafond: 4100 }).etat, 'go');
  assert.equal(juge({ bas: 50 }).etat, 'limite');
});

test('pluie, orage, pluie verglaçante', () => {
  assert.equal(juge({ pluie: 0.3 }).etat, 'non');
  assert.equal(juge({ pluie: 0.1 }).etat, 'limite');
  assert.equal(juge({ orage: true }).etat, 'non');
  assert.equal(juge({ code: 66 }).etat, 'non');
});

test('visibilité et brouillard', () => {
  assert.equal(juge({ visibilite: 4000 }).etat, 'non');
  assert.equal(juge({ visibilite: 6000 }).etat, 'limite');
  assert.equal(juge({ brouillard: true, visibilite: 9000 }).etat, 'non');
});

test('vent en altitude et froid', () => {
  assert.equal(juge({ ventHaut: 60 * NOEUD }).etat, 'limite');
  assert.equal(juge({ ventHaut: 75 * NOEUD }).etat, 'non');
  assert.equal(juge({ tempHaut: -30 }).etat, 'limite');
});

test('nuit et fin de journée', () => {
  assert.equal(juge({}, { instant: jour.coucher + 1 }).etat, 'nuit');
  assert.equal(juge({}, { instant: jour.coucher - 20 * 60000 }).etat, 'limite');
  assert.equal(juge({}, { soleil: { lever: null, coucher: null, polaire: 'nuit' } }).etat, 'nuit');
  assert.equal(juge({}, { soleil: { lever: null, coucher: null, polaire: 'jour' } }).etat, 'go');
});

test('centre fermé : fermé, mais la météo reste lisible', () => {
  const v = juge({}, { ouvert: { etat: 'ferme', saison: false } });
  assert.equal(v.etat, 'ferme'); assert.equal(v.meteo, 'go');
});

test('sans donnée météo : inconnu, jamais un feu vert', () => {
  assert.equal(juge({}, {}).etat, 'go');
  assert.equal(evaluer({ centre, mesure: null, instant: midi, soleil: jour, ouvert, reglages: breveté }).etat, 'inconnu');
});

test('une valeur essentielle manquante empêche le feu vert', () => {
  assert.notEqual(juge({ vent: null, rafale: null }).etat, 'go');
});

test('plafond estimé depuis la température et le point de rosée', () => {
  assert.equal(plafondEstime({ bas: 90, temperature: 10, rosee: 6 }), 500);
  assert.equal(plafondEstime({ bas: 40, temperature: 10, rosee: 6, moyen: 0 }), null);
  assert.equal(plafondEstime({ bas: 90, temperature: 5, rosee: 5 }), 30);
  assert.equal(plafondEstime({ bas: 10, temperature: 20, rosee: 2, moyen: 90, c700: 80, c600: 10 }), 3000);
});

test('rafales et pluie : on lit l\'heure qui suit', () => {
  const s = {
    vent: [4, 5], dir: [200, 210], rafale: [6, 9], bas: [0, 0], moyen: [0, 0], c700: [0, 0], c600: [0, 0],
    pluie: [0, 0.4], code: [0, 61], vis: [20000, 20000], temp: [10, 10], rosee: [2, 2], ventHaut: [10, 10], tempHaut: [-5, -5], elevation: 100,
  };
  const m = mesureModele(s, 0);
  assert.equal(m.rafale, 9); assert.equal(m.pluie, 0.4); assert.equal(m.vent, 4);
});

test('relevé METAR : proche il corrige, loin il ne fait qu\'aggraver, trop vieux il est ignoré', () => {
  const releve = { heure: midi - 20 * 60000, vent: 8, rafale: null, direction: 240, visibilite: 10000, plafond: 600, ciel: 'mesure', orage: false, precipitation: null, brouillard: false };
  const proche = croiserReleve({ ...beau, vent: 4, rafale: 6 }, releve, 5, midi);
  assert.equal(proche.vent, 8); assert.equal(proche.rafale, 8); assert.equal(proche.plafond, 600); assert.equal(proche.source, 'releve');
  const moyen = croiserReleve({ ...beau, vent: 9, rafale: 12, plafond: 400 }, releve, 25, midi);
  assert.equal(moyen.vent, 9); assert.equal(moyen.rafale, 12); assert.equal(moyen.plafond, 400);
  const loin = { ...beau };
  assert.equal(croiserReleve(loin, releve, 60, midi), loin);
  assert.equal(croiserReleve(loin, { ...releve, heure: midi - 3 * HEURE }, 5, midi), loin);
});

const quand = (iso, heure = 11) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return { iso, mois: d.getUTCMonth() + 1, jour: d.getUTCDay() || 7, heure };
};

test('ouverture : jours, saison, calendrier inconnu', () => {
  const c = { ouverture: [{ mois: [4, 5, 6, 7, 8, 9, 10], jours: [6, 7] }, { mois: [7, 8], jours: [3, 4, 5, 6, 7] }] };
  assert.equal(ouverture(c, quand('2027-05-15')).etat, 'ouvert'); // samedi
  assert.deepEqual(ouverture(c, quand('2027-05-12')), { etat: 'ferme', motif: 'jour' }); // mercredi
  assert.equal(ouverture(c, quand('2027-07-14')).etat, 'ouvert'); // mercredi d'été
  assert.deepEqual(ouverture(c, quand('2026-12-26')), { etat: 'ferme', motif: 'saison' });
  assert.equal(ouverture({ ouverture: [] }, quand('2027-05-15')).etat, 'inconnu');
  assert.equal(ouverture({ ouverture: [{ mois: [5], jours: null }] }, quand('2027-05-12')).etat, 'inconnu');
  assert.equal(ouverture({ ouverture: [{ mois: [5], jours: [6, 7], selon: true }] }, quand('2027-05-15')).etat, 'inconnu');
  assert.equal(ouverture({ ouverture: [{ mois: [5], jours: [6, 7], selon: true }] }, quand('2027-05-12')).etat, 'ferme');
});

test('ouverture : horaires publiés (Dubaï Desert, 7 h à 14 h)', () => {
  const c = { ouverture: [{ mois: [10, 11, 12, 1, 2, 3, 4], jours: [3, 4, 5, 6, 7], heures: [7, 14] }] };
  assert.equal(ouverture(c, quand('2026-12-23', 7.5)).etat, 'ouvert'); // mercredi
  assert.deepEqual(ouverture(c, quand('2026-12-23', 14)), { etat: 'ferme', motif: 'heure', heures: [7, 14] });
  assert.equal(ouverture(c, quand('2026-12-22', 9)).motif, 'jour'); // mardi
});

test('ouverture : une fermeture ou une ouverture datée passe avant les jours habituels', () => {
  const tous = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const langar = { fetes: true, ouverture: [{ mois: tous, jours: [1, 2, 3, 4, 5, 6, 7] }], dates: [{ du: '2026-12-23', au: '2026-12-31', etat: 'ferme' }] };
  assert.equal(ouverture(langar, quand('2026-12-22')).etat, 'ouvert');
  assert.deepEqual(ouverture(langar, quand('2026-12-23')), { etat: 'ferme', motif: 'dates', jusquau: '2026-12-31', unJour: false });
  assert.equal(ouverture(langar, quand('2027-01-01')).etat, 'ouvert');
  const empuria = { ouverture: [{ mois: [11, 12, 1], jours: [3, 4, 5, 6, 7], heures: [9, 17] }], dates: [{ du: '2026-12-23', au: '2027-01-10', etat: 'ouvert' }] };
  assert.equal(ouverture(empuria, quand('2026-12-28')).etat, 'ouvert'); // lundi, ouvert par exception
  assert.equal(ouverture(empuria, quand('2026-12-28', 18)).etat, 'ferme');
  assert.equal(ouverture(empuria, quand('2026-12-25')).etat, 'ouvert'); // date annoncée par le centre, même à Noël
  assert.equal(ouverture(empuria, quand('2027-01-11')).etat, 'ferme'); // lundi suivant
  const hinton = { ouverture: [{ mois: tous, jours: [2, 3, 4, 5, 6, 7] }], dates: [{ du: '2026-12-21', au: '2027-01-03', etat: 'averifier' }] };
  assert.deepEqual(ouverture(hinton, quand('2026-12-29')), { etat: 'inconnu', motif: 'dates' });
  assert.equal(ouverture(hinton, quand('2026-12-28')).etat, 'ferme'); // lundi, jamais ouvert
  assert.equal(ouverture(hinton, quand('2027-01-05')).etat, 'ouvert');
});

test('ouverture : à Noël et au Nouvel An, un horaire habituel ne suffit pas', () => {
  const tous = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const c = { pays: 'GB', ouverture: [{ mois: tous, jours: [4, 5, 6, 7] }] };
  for (const jour of ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01']) {
    assert.deepEqual(ouverture(c, quand(jour)), { etat: 'inconnu', motif: 'fete' }, jour);
    assert.equal(ouverture({ ...c, fetes: true }, quand(jour)).etat, 'ouvert', jour);
  }
  assert.equal(ouverture(c, quand('2026-12-27')).etat, 'ouvert'); // dimanche ordinaire
  assert.equal(ouverture({ ...c, pays: 'AE' }, quand('2026-12-25')).etat, 'ouvert'); // jour ordinaire à Dubaï
  assert.equal(ouverture({ ...c, pays: 'AE' }, quand('2027-01-01')).etat, 'inconnu');
});

test('ouverture : un centre sans activité récente n\'est jamais donné ouvert', () => {
  const c = { confirme: false, ouverture: [{ mois: [5], jours: [6, 7] }] };
  assert.deepEqual(ouverture(c, quand('2027-05-15')), { etat: 'inconnu', motif: 'activite' });
  assert.equal(ouverture(c, quand('2027-05-12')).etat, 'ferme');
});

test('prochain créneau d\'au moins deux heures', () => {
  const h = [0, 1, 2, 3, 4, 5, 6].map((i) => midi + i * HEURE);
  const e = ['go', 'non', 'go', 'go', 'go', 'non', 'go'];
  assert.deepEqual(prochainCreneau(h, e, ['go'], midi), { debut: h[2], fin: h[5] });
  assert.equal(prochainCreneau(h, e, ['limite'], midi), null);
  assert.deepEqual(prochainCreneau(h, e, ['go'], midi, 1), { debut: h[0], fin: h[1] });
});

test('distance Paris Lyon', () => {
  const d = distance(48.8566, 2.3522, 45.764, 4.8357);
  assert.ok(d > 388 && d < 396, String(d));
});
