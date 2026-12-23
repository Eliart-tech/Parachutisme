import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const centres = lire('centres.json');

test('chaque centre a un identifiant unique, un nom, un pays, une position et un fuseau valides', () => {
  assert.equal(new Set(centres.map((c) => c.id)).size, centres.length);
  for (const c of centres) {
    assert.match(c.id, /^[a-z0-9-]+$/, c.id);
    assert.ok(c.nom && c.ville && /^[A-Z]{2}$/.test(c.pays), c.id);
    assert.ok(c.lat > 24 && c.lat < 72 && c.lon > -32 && c.lon < 60, `${c.id} hors zone`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('fr', { timeZone: c.tz }), c.id);
  }
});

test('les règles d\'ouverture sont bien formées', () => {
  for (const c of centres) {
    for (const r of c.ouverture) {
      assert.ok(r.mois.length && r.mois.every((m) => m >= 1 && m <= 12), c.id);
      assert.ok(r.jours === null || (r.jours.length && r.jours.every((j) => j >= 1 && j <= 7)), c.id);
      assert.ok(r.selon === undefined || r.selon === true, c.id);
      if (r.heures) assert.ok(r.heures[0] >= 0 && (r.heures[1] === null || r.heures[1] > r.heures[0]), c.id);
    }
    assert.ok(c.fetes === undefined || c.fetes === true, c.id);
    for (const d of c.dates || []) {
      assert.match(d.du, /^\d{4}-\d{2}-\d{2}$/, c.id);
      assert.ok(d.au === null || d.au >= d.du, c.id);
      assert.ok(['ouvert', 'ferme', 'averifier'].includes(d.etat), c.id);
    }
  }
});

test('liens, téléphones et altitudes sont plausibles', () => {
  for (const c of centres) {
    if (c.site) assert.match(c.site, /^https?:\/\/[^\s]+$/, c.id);
    if (c.source) assert.match(c.source, /^https?:\/\/[^\s]+$/, c.id);
    if (c.tel) assert.match(c.tel, /^\+\d[\d ]{7,17}$/, c.id);
    if (c.altitude !== null) assert.ok(c.altitude >= 900 && c.altitude <= 6000, `${c.id} ${c.altitude}`);
  }
});

test('Dubaï et tous les pays attendus sont présents', () => {
  assert.equal(centres.filter((c) => c.pays === 'AE').length, 2);
  for (const p of ['FR', 'ES', 'PT', 'IT', 'DE', 'GB', 'NL', 'BE', 'CH', 'AT', 'PL', 'CZ', 'SE', 'NO', 'DK', 'FI', 'GR']) {
    assert.ok(centres.some((c) => c.pays === p), p);
  }
});

test('stations et villes : tableaux complets', () => {
  const stations = lire('stations.json');
  assert.ok(stations.length > 800 && stations.every((s) => /^[A-Z0-9]{4}$/.test(s[0]) && Number.isFinite(s[2]) && Number.isFinite(s[3])));
  assert.ok(lire('villes.json').length > 150);
  assert.equal(lire('pays.json').type, 'FeatureCollection');
});
