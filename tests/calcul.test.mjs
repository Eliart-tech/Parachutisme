import test from 'node:test';
import assert from 'node:assert/strict';
import { caler, calculerSemaine, ouvertureDe, rattacherStations, releveProche, verdictA } from '../js/calcul.js';
import { HEURE, limiteVent } from '../js/moteur.js';
import { lireMetar } from '../js/metar.js';

const T0 = Date.parse('2026-06-22T00:00:00Z'); // lundi
const N = 170;
const serie = (x = {}) => {
  const s = { t0: T0, n: N, elevation: 100 };
  const base = { vent: 3, rafale: 5, dir: 200, bas: 0, moyen: 0, pluie: 0, code: 0, vis: 20000, temp: 20, rosee: 8, ventHaut: 10, tempHaut: -10, c700: 0, c600: 0, ...x };
  for (const [k, v] of Object.entries(base)) s[k] = typeof v === 'function' ? Array.from({ length: N }, (_, i) => v(i)) : new Array(N).fill(v);
  return s;
};
const centre = (x = {}) => ({ id: 't', nom: 'Test', pays: 'FR', lat: 48.4, lon: 2.4, altitude: 4000, tandem: true, tz: 'Europe/Paris', ouverture: [{ mois: [6], jours: [6, 7] }], ...x });
const reglages = { profil: 'brevete', vent: 11, hauteurMin: 1500, unite: 'ms', ignorerOuverture: false };
const midi = (jour) => T0 + (jour * 24 + 10) * HEURE;

test('la semaine : nuit, jours de fermeture, puis feu vert le samedi', () => {
  const c = centre();
  caler(c, serie(), T0);
  calculerSemaine(c, reglages, new Map(), midi(0));
  assert.equal(c.etats[0], 'nuit');
  assert.equal(c.etats[10], 'ferme');
  assert.equal(c.etats[5 * 24 + 10], 'go');
  const l = new Date(c.prochain.debut);
  assert.equal(l.getUTCDate(), 27);
  assert.equal(c.prochain.averifier, false);
});

test('ignorer les jours d\'ouverture ouvre la semaine entière', () => {
  const c = centre();
  caler(c, serie(), T0);
  calculerSemaine(c, { ...reglages, ignorerOuverture: true }, new Map(), midi(0));
  assert.equal(c.etats[10], 'go');
  assert.ok(c.prochain.debut <= midi(0));
});

test('calendrier non publié : feu vert possible, mais à vérifier', () => {
  const c = centre({ ouverture: null });
  caler(c, serie(), T0);
  calculerSemaine(c, reglages, new Map(), midi(0));
  assert.equal(c.etats[10], 'go');
  assert.equal(c.averifier[10], true);
  assert.equal(c.prochain.averifier, true);
});

test('un tandem dans un centre qui n\'en fait pas : fermé, quels que soient les autres réglages', () => {
  const q = { iso: '2026-06-27', mois: 6, jour: 6, heure: 12 };
  assert.deepEqual(ouvertureDe(centre({ tandem: false }), q, { ...reglages, profil: 'tandem', ignorerOuverture: true }), { etat: 'ferme', motif: 'service' });
  assert.equal(ouvertureDe(centre({ tandem: false }), q, reglages).etat, 'ouvert');
  assert.equal(ouvertureDe(centre({ tandem: null }), q, { ...reglages, profil: 'tandem' }).etat, 'ouvert');
});

test('le relevé voisin corrige la prévision du moment, pas celle des heures suivantes', () => {
  const c = centre({ ouverture: null });
  caler(c, serie(), T0);
  rattacherStations([c], [['LFXX', 'Voisine', 48.45, 2.45, 90], ['LFYY', 'Lointaine', 52, 2.4, 90]]);
  assert.deepEqual(c.stations.map((s) => s.code), ['LFXX']);
  const t = midi(0);
  const releves = new Map([['LFXX', lireMetar('LFXX 221000Z 20025G38KT 9999 SCT040 20/08 Q1015', t)]]);
  assert.equal(verdictA(c, t, reglages, releves).etat, 'non');
  assert.equal(verdictA(c, t, reglages).etat, 'go');
  calculerSemaine(c, reglages, releves, t);
  assert.equal(c.etats[10], 'non');
  assert.equal(c.etats[11], 'go');
});

test('un relevé d\'une autre altitude ou trop vieux ne corrige rien', () => {
  const c = centre({ ouverture: null });
  caler(c, serie(), T0);
  rattacherStations([c], [['LFXX', 'Sommet', 48.45, 2.45, 1400]]);
  const t = midi(0);
  const releves = new Map([['LFXX', lireMetar('LFXX 221000Z 20025G38KT 9999 SCT040 20/08 Q1015', t)]]);
  assert.equal(releveProche(c, releves, t).utile, false);
  assert.equal(verdictA(c, t, reglages, releves).etat, 'go');
  assert.equal(releveProche(c, releves, t + 5 * HEURE), null);
});

test('hors des sept jours connus : pas de verdict plutôt qu\'un verdict inventé', () => {
  const c = centre();
  caler(c, serie(), T0);
  assert.equal(verdictA(c, T0 - HEURE, reglages), null);
  assert.equal(verdictA(c, T0 + 400 * HEURE, reglages), null);
  assert.equal(verdictA(centre(), midi(0), reglages), null);
});

test('Jersey suit les limites britanniques', () => {
  assert.deepEqual(limiteVent('JE', reglages), limiteVent('GB', reglages));
  assert.equal(limiteVent('JE', reglages).source, 'British Skydiving');
});
