import test from 'node:test';
import assert from 'node:assert/strict';
import { QuotaAtteint, previsions } from '../js/meteo.js';

const centres = Array.from({ length: 170 }, (_, i) => ({ id: `c${i}`, lat: 40 + i / 10, lon: 5 }));
const heures = Array.from({ length: 3 }, (_, i) => 1_800_000_000 + i * 3600);

/** Remplace le réseau : refuser(n) dit si le n-ième appel tombe sur le quota. */
function simuler(t, refuser) {
  const appels = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const lat = new URL(url).searchParams.get('latitude').split(',');
    appels.push(lat.length);
    if (refuser(appels.length)) return new Response(JSON.stringify({ error: true, reason: 'Daily API request limit exceeded. Please try again tomorrow.' }), { status: 429 });
    return new Response(JSON.stringify(lat.map(() => ({ elevation: 100, hourly: { time: heures, wind_speed_10m: [3, 4, 5] } }))));
  });
  return appels;
}

test('prévisions : tous les centres sont lus, par lots de 50', async (t) => {
  const appels = simuler(t, () => false);
  const lus = new Map();
  await previsions(centres, { surLot: (id, s) => lus.set(id, s) });
  assert.deepEqual(appels, [50, 50, 50, 20]);
  assert.equal(lus.size, 170);
  assert.deepEqual(lus.get('c169').vent, [3, 4, 5]);
  assert.deepEqual(lus.get('c0').rafale, [null, null, null]);
});

test('prévisions : un lot refusé pour quota n\'empêche pas de lire les autres', async (t) => {
  const appels = simuler(t, (n) => n === 1);
  const lus = new Set();
  await assert.rejects(previsions(centres, { surLot: (id) => lus.add(id) }), (e) => e instanceof QuotaAtteint && /jour/.test(e.message));
  assert.equal(appels.length, 4);
  assert.equal(lus.size, 120);
  assert.ok(!lus.has('c0') && lus.has('c50'));
});
