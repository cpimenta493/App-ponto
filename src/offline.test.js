import { test } from 'node:test';
import assert from 'node:assert/strict';

// Ambiente mínimo de browser
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
let online = true;
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return online; } }, configurable: true });

const { comOffline } = await import('./offline.js');

function falsoServidor() {
  const bd = { registos: [], diario: [] };
  const rede = () => { if (!online) throw new Error('TypeError: Failed to fetch'); };
  return {
    bd,
    async sessao() { rede(); return { id: 'u1' }; },
    async sair() {},
    async eu() { rede(); return { id: 'u1', nome: 'Rui' }; },
    async obras() { rede(); return [{ id: 'o1', nome: 'Obra' }]; },
    async registos(uid, ini, fim) { rede(); return bd.registos.filter((r) => r.trabalhador_id === uid && new Date(r.entrada) >= ini && new Date(r.entrada) < fim); },
    async registosTodos() { rede(); return [...bd.registos]; },
    async criarRegistos(l) { rede(); if (l.some((r) => r.obra_id === 'mau')) throw new Error('obra inválida'); bd.registos.push(...l.map((r, i) => ({ id: `r${bd.registos.length + i}`, ...r }))); },
    async diario(o) { rede(); return bd.diario.filter((t) => t.obra_id === o); },
    async novoTopico(t) { rede(); const n = { id: `t${bd.diario.length}`, ...t }; bd.diario.push(n); return n; },
    async apagar() { rede(); }, async apagarTopico() { rede(); }, async corrigir() { rede(); }, async editarTopico() { rede(); }, async apagarVarios() { rede(); }, async enviarFotoDiario() { rede(); },
  };
}

test('sem rede: lê da cache, guarda ponto e diário na fila e envia quando volta a rede', async () => {
  const base = falsoServidor();
  const api = comOffline(base);
  const ini = new Date('2026-12-01'), fim = new Date('2027-01-01');
  online = true;
  assert.deepEqual(await api.obras(), [{ id: 'o1', nome: 'Obra' }]);
  await api.sessao();
  online = false;
  assert.deepEqual(await api.obras(), [{ id: 'o1', nome: 'Obra' }], 'obras vêm da cache');
  assert.deepEqual(await api.sessao(), { id: 'u1' }, 'continua com sessão');
  await assert.rejects(api.materiais?.('o1') ?? Promise.reject(new Error('x')));
  await api.criarRegistos([{ trabalhador_id: 'u1', obra_id: 'o1', entrada: new Date('2026-12-10T08:00'), saida: new Date('2026-12-10T12:00') },
    { trabalhador_id: 'u1', obra_id: 'mau', entrada: new Date('2026-12-11T08:00'), saida: new Date('2026-12-11T12:00') }]);
  online = true; // a leitura base precisa de rede; a fila junta-se ao resultado
  const vistos = await api.registos('u1', ini, fim);
  assert.equal(vistos.length, 2); assert.ok(vistos.every((r) => r.porEnviar));
  online = false;
  const t = await api.novoTopico({ obra_id: 'o1', data: '2026-12-10', texto: 'Teste', prioridade: 'alta' });
  assert.ok(t.porEnviar);
  await assert.rejects(api.editarTopico(t.id, { texto: 'x' }), /ainda não foi enviado/);
  assert.equal(api.porEnviar(), 3);
  // Sem rede a sincronização não envia nada
  assert.deepEqual(await api.sincronizar(), { enviados: 0, erros: [] });
  online = true;
  const r = await api.sincronizar();
  assert.equal(r.enviados, 2); assert.equal(r.erros.length, 1, 'o registo com erro é recusado e sai da fila');
  assert.equal(api.porEnviar(), 0);
  assert.equal(base.bd.registos.length, 1); assert.equal(base.bd.diario.length, 1);
});

test('apagar um item ainda por enviar tira-o da fila', async () => {
  mem.clear(); online = false;
  const api = comOffline(falsoServidor());
  await api.criarRegistos([{ trabalhador_id: 'u1', obra_id: 'o1', entrada: new Date('2026-12-10T08:00'), saida: new Date('2026-12-10T12:00') }]);
  const id = JSON.parse(localStorage.getItem('obrafacil.fila'))[0].id;
  await api.apagar(id);
  assert.equal(api.porEnviar(), 0);
});
