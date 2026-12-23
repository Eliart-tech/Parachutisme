import test from 'node:test';
import assert from 'node:assert/strict';
import { lireMetar } from '../js/metar.js';

const T = Date.UTC(2026, 11, 23, 14, 10);
const presque = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);

test('vent, rafale, plafond, température', () => {
  const m = lireMetar('LFPO 231400Z 24015G27KT 9999 -RA SCT012 BKN020 OVC045 09/06 Q1012 NOSIG', T);
  assert.equal(m.station, 'LFPO');
  assert.equal(m.heure, Date.UTC(2026, 11, 23, 14, 0));
  presque(m.vent, 7.72); presque(m.rafale, 13.89);
  assert.equal(m.direction, 240);
  assert.equal(m.visibilite, 10000);
  presque(m.plafond, 609.6, 0.5);
  assert.equal(m.precipitation, 'faible');
  assert.equal(m.temperature, 9); assert.equal(m.rosee, 6); assert.equal(m.qnh, 1012);
  assert.equal(m.orage, false);
});

test('CAVOK : ciel mesuré, sans plafond', () => {
  const m = lireMetar('OMDB 231400Z 33008KT CAVOK 26/12 Q1016 NOSIG', T);
  assert.equal(m.cavok, true); assert.equal(m.plafond, null); assert.equal(m.ciel, 'mesure');
  assert.equal(m.visibilite, 10000);
});

test('vent variable, brouillard, ciel invisible', () => {
  const m = lireMetar('EDDM 231420Z VRB02KT 0300 R26L/0600N FG VV001 M02/M02 Q1030', T);
  assert.equal(m.direction, null); presque(m.vent, 1.03);
  assert.equal(m.visibilite, 300); assert.equal(m.brouillard, true);
  presque(m.plafond, 30.5, 0.5); assert.equal(m.temperature, -2);
});

test('orage : TSRA et CB', () => {
  assert.equal(lireMetar('LIRF 231420Z 18012KT 6000 TSRA FEW015CB SCT030 14/12 Q1008', T).orage, true);
  assert.equal(lireMetar('LIRF 231420Z 18012KT 9999 FEW015CB SCT030 14/12 Q1008', T).orage, true);
  assert.equal(lireMetar('LIRF 231420Z 18012KT 9999 RETS SCT030 14/12 Q1008', T).orage, false);
});

test('la tendance (TEMPO, BECMG) ne compte pas comme une observation', () => {
  const m = lireMetar('EGLL 231420Z 21010KT 9999 SCT025 11/07 Q1015 TEMPO 4000 +SHRA BKN008', T);
  assert.equal(m.plafond, null); assert.equal(m.precipitation, null); assert.equal(m.visibilite, 10000);
});

test('stations automatiques et vent en m/s', () => {
  const m = lireMetar('EPKK 231430Z AUTO 25006MPS 210V280 9999 // NCD 03/01 Q1020', T);
  assert.equal(m.vent, 6); assert.equal(m.ciel, 'mesure');
  const sans = lireMetar('EHLE 231425Z AUTO 26014KT 9999NDV ///015/// 08/05 Q1011', T);
  assert.equal(sans.visibilite, 10000); assert.equal(sans.plafond, null); assert.equal(sans.ciel, 'inconnu');
});

test('changement de mois', () => {
  const m = lireMetar('LFPO 312330Z 24005KT CAVOK 05/01 Q1020', Date.UTC(2027, 0, 1, 0, 10));
  assert.equal(m.heure, Date.UTC(2026, 11, 31, 23, 30));
});

test('visibilité en miles, altimètre en pouces', () => {
  const m = lireMetar('ETAR 231456Z AUTO 24004KT 1 1/2SM BR OVC004 04/03 A2992', T);
  assert.equal(m.visibilite, 2414); assert.equal(m.qnh, 1013);
});

test('texte illisible : null', () => {
  assert.equal(lireMetar('', T), null);
  assert.equal(lireMetar('<html>', T), null);
});
