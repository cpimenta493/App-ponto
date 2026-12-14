import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duracao, minutos, porDia, dataLonga, hora } from './tempo.js';

test('duração no formato da folha', () => {
  assert.equal(duracao(240), '04h 00m');
  assert.equal(duracao(2400), '40h 00m');
  assert.equal(duracao(65), '01h 05m');
});

test('resumo diário soma os pares entrada/saída', () => {
  const r = [
    { entrada: '2026-11-23T13:00:00Z', saida: '2026-11-23T17:00:00Z' },
    { entrada: '2026-11-23T08:00:00Z', saida: '2026-11-23T12:00:00Z' },
    { entrada: '2026-11-24T08:00:00Z', saida: '2026-11-24T12:00:00Z' },
  ];
  const d = porDia(r);
  assert.equal(d.length, 2);
  assert.equal(d[0].total, 480);
  assert.equal(hora(d[0].registos[0].entrada), '08:00');
  assert.equal(minutos({ entrada: '2026-11-23T08:00:00Z', saida: null }, new Date('2026-11-23T09:30:00Z')), 90);
});

test('data longa em português', () => {
  assert.equal(dataLonga('2026-11-23T08:00:00Z'), 'seg., 23 nov. 2026');
  // No verão Lisboa = UTC+1: 23:30 UTC de domingo já é segunda-feira.
  assert.equal(dataLonga('2026-07-05T23:30:00Z'), 'seg., 6 jul. 2026');
});
