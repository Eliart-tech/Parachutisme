import test from 'node:test';
import assert from 'node:assert/strict';
import { local, minuit, decalage } from '../js/temps.js';
import * as f from '../js/format.js';

test('heure locale : Paris et Dubaï', () => {
  const t = Date.UTC(2026, 11, 23, 14, 30);
  assert.deepEqual(local('Europe/Paris', t), { iso: '2026-12-23', annee: 2026, mois: 12, date: 23, jour: 3, heure: 15.5, h: 15, min: 30 });
  assert.equal(local('Asia/Dubai', t).h, 18);
  assert.equal(local('Asia/Dubai', Date.UTC(2026, 11, 23, 21)).iso, '2026-12-24');
});

test('changement d\'heure du 28 mars 2027', () => {
  assert.equal(decalage('Europe/Paris', Date.UTC(2027, 2, 28, 0, 30)), 3600000);
  assert.equal(decalage('Europe/Paris', Date.UTC(2027, 2, 28, 1, 30)), 7200000);
  assert.equal(minuit('Europe/Paris', Date.UTC(2027, 2, 28, 12)), Date.UTC(2027, 2, 27, 23));
  assert.equal(minuit('Europe/Paris', Date.UTC(2027, 2, 29, 12)), Date.UTC(2027, 2, 28, 22));
});

test('nombres, vitesses et heures à la française', () => {
  assert.equal(f.nombre(12345), '12\u202f345');
  assert.equal(f.nombre(7.5, 1), '7,5');
  assert.equal(f.nombre(11, 1), '11');
  assert.equal(f.nombre(-0.04, 1), '0');
  assert.equal(f.nombre(-12), '\u221212');
  assert.equal(f.vitesse(11, 'ms'), '11\u202fm/s');
  assert.equal(f.vitesse(11, 'kt'), '21\u202fkt');
  assert.equal(f.vitesse(null, 'ms'), 'inconnu');
  assert.equal(f.heureDecimale(8.5), '8\u202fh\u202f30');
  assert.equal(f.heureDecimale(14), '14\u202fh');
  assert.equal(f.visibilite(10000), '10\u202fkm ou plus');
  assert.equal(f.provenance(350), 'nord');
  assert.equal(f.echappe('<a href="x">'), '&#60;a href=&#34;x&#34;&#62;');
});

test('jours relatifs et créneaux', () => {
  const t = Date.UTC(2026, 11, 23, 14, 30);
  const c = { debut: Date.UTC(2026, 11, 24, 8), fin: Date.UTC(2026, 11, 24, 12) };
  assert.equal(f.creneau(c, 'Europe/Paris', t), 'demain, 9\u202fh à 13\u202fh');
  assert.equal(f.creneau({ debut: t - 1, fin: t + 5400000 }, 'Europe/Paris', t), 'dès maintenant, jusqu\'à 17\u202fh');
  assert.equal(f.jourLong(Date.UTC(2027, 0, 1, 12), 'Europe/Paris'), 'vendredi 1er janvier');
  assert.equal(f.listeJours([4, 5, 6, 7, 1]), 'lundi, jeudi, vendredi, samedi et dimanche');
  assert.equal(f.listeJours([3, 4, 5, 6, 7]), 'du mercredi au dimanche');
});
