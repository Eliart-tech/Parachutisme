import test from 'node:test';
import assert from 'node:assert/strict';
import { soleil } from '../js/soleil.js';

const minutes = (ms) => ms / 60000;
const proche = (ms, iso, tolerance = 3) => {
  const ecart = Math.abs(minutes(ms) - minutes(Date.parse(iso)));
  assert.ok(ecart <= tolerance, `${new Date(ms).toISOString()} au lieu de ${iso} (${ecart.toFixed(1)} min)`);
};

test('Paris, 23 décembre 2026 : lever 08:43, coucher 16:56', () => {
  const s = soleil(Date.UTC(2026, 11, 23, 12), 48.8566, 2.3522);
  proche(s.lever, '2026-12-23T07:43:00Z');
  proche(s.coucher, '2026-12-23T15:56:00Z');
});

test('Dubaï, 23 décembre 2026 : lever 07:01, coucher 17:35', () => {
  const s = soleil(Date.UTC(2026, 11, 23, 8), 25.0905, 55.1392);
  proche(s.lever, '2026-12-23T03:01:00Z');
  proche(s.coucher, '2026-12-23T13:35:00Z');
});

test('Paris au solstice d\'été : lever 05:47, coucher 21:58', () => {
  const s = soleil(Date.UTC(2026, 5, 21, 12), 48.8566, 2.3522);
  proche(s.lever, '2026-06-21T03:47:00Z');
  proche(s.coucher, '2026-06-21T19:58:00Z');
});

test('Tromsø : nuit polaire en décembre, jour polaire en juin', () => {
  assert.equal(soleil(Date.UTC(2026, 11, 23, 12), 69.68, 18.92).polaire, 'nuit');
  assert.equal(soleil(Date.UTC(2026, 5, 21, 12), 69.68, 18.92).polaire, 'jour');
});

test('Le jour choisi suit la date locale, pas la date UTC', () => {
  // 22 h à Dubaï le 23 : le soleil du 23 est couché, on ne renvoie pas celui du 25.
  const s = soleil(Date.UTC(2026, 11, 23, 18), 25.0905, 55.1392);
  proche(s.coucher, '2026-12-23T13:35:00Z', 5);
});
