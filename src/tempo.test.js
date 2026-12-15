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

import { montarDia, sobrepoe, mes } from './tempo.js';
test('dia manual com pausa dá dois registos', () => {
  const p = montarDia({ data: '2026-12-10', entrada: '08:00', pausaIni: '12:00', pausaFim: '13:00', saida: '17:00' });
  assert.equal(p.length, 2);
  assert.equal((p[0].saida - p[0].entrada) / 60000 + (p[1].saida - p[1].entrada) / 60000, 480);
  assert.equal(montarDia({ data: '2026-12-10', entrada: '08:00', saida: '12:00' }).length, 1);
  assert.throws(() => montarDia({ data: '2026-12-10', entrada: '08:00', pausaIni: '13:00', pausaFim: '12:00', saida: '17:00' }));
  assert.throws(() => montarDia({ data: '2026-12-10', entrada: '08:00', pausaIni: '12:00', saida: '17:00' }));
});
test('sobreposição', () => {
  const p = montarDia({ data: '2026-12-10', entrada: '08:00', saida: '12:00' });
  assert.equal(sobrepoe(p, [{ entrada: new Date('2026-12-10T11:00'), saida: new Date('2026-12-10T14:00') }]), true);
  assert.equal(sobrepoe(p, [{ entrada: new Date('2026-12-10T12:00'), saida: new Date('2026-12-10T14:00') }]), false);
});
test('grelha do mês começa à segunda', () => {
  const m = mes(new Date(2026, 11, 14));
  assert.equal(m.grelha.getDay(), 1);
  assert.equal(m.grelha.getDate(), 30); // 30 nov. 2026
});

import { diasEntre } from './tempo.js';
test('vários dias', () => {
  assert.deepEqual(diasEntre('2026-12-04', '2026-12-08'), ['2026-12-04', '2026-12-07', '2026-12-08']);
  assert.equal(diasEntre('2026-12-04', '2026-12-08', false).length, 5);
  assert.deepEqual(diasEntre('2026-12-05', ''), ['2026-12-05']);
  assert.throws(() => diasEntre('2026-12-08', '2026-12-04'));
});

test('semanasEntre divide em semanas de segunda a domingo', async () => {
  const { semanasEntre } = await import('./tempo.js');
  assert.deepEqual(semanasEntre('2026-11-30', '2026-12-13'), [
    { de: '2026-11-30', ate: '2026-12-06' }, { de: '2026-12-07', ate: '2026-12-13' },
  ]);
  assert.deepEqual(semanasEntre('2026-12-02', '2026-12-09'), [
    { de: '2026-12-02', ate: '2026-12-06' }, { de: '2026-12-07', ate: '2026-12-09' },
  ]);
  assert.deepEqual(semanasEntre('2026-12-06', '2026-12-06'), [{ de: '2026-12-06', ate: '2026-12-06' }]);
  assert.equal(semanasEntre('2026-10-01', '2026-10-31').length, 5);
});
