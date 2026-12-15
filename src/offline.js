// Modo offline: sem rede, a app mostra os últimos dados que viu e guarda no telemóvel
// os registos de ponto e os tópicos do diário criados entretanto. Quando volta a rede, envia-os.
const PREF = 'obrafacil.cache.';
const FILA = 'obrafacil.fila';

// Leituras guardadas em cache (o último resultado de cada consulta)
const LEITURAS = ['eu', 'obras', 'registos', 'registosTodos', 'trabalhadores', 'materiais', 'movimentos', 'fases', 'fotos',
  'ficheiros', 'diario', 'fotosDiario', 'resumoObras'];

export function semRede(e) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network/i.test(String(e?.message ?? e));
}

const lerJson = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const gravarJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço: ignora a cache */ } };
const chave = (nome, args) => PREF + nome + ':' + JSON.stringify(args);

export const fila = () => lerJson(FILA, []);
const gravarFila = (f) => gravarJson(FILA, f);
const tempId = () => `offline-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Registos e tópicos ainda por enviar, no formato em que a app os mostra
function registosPendentes() {
  return fila().filter((x) => x.tipo === 'registo').map(({ id, dados: r }) => ({
    id, trabalhador_id: r.trabalhador_id, obra_id: r.obra_id, entrada: r.entrada, saida: r.saida, estado: 'pendente', porEnviar: true,
  }));
}
function topicosPendentes() {
  return fila().filter((x) => x.tipo === 'topico').map((x) => ({ ...x.dados, id: x.id, resolvido: false, criado_em: x.quando, porEnviar: true }));
}

export function comOffline(base, aoMudar = () => {}) {
  const api = Object.create(base);
  for (const nome of LEITURAS) {
    if (typeof base[nome] !== 'function') continue;
    api[nome] = async (...args) => {
      const k = chave(nome, args);
      try {
        const r = await base[nome](...args);
        gravarJson(k, r);
        return r;
      } catch (e) {
        if (!semRede(e)) throw e;
        const c = localStorage.getItem(k);
        if (c === null) throw new Error('Sem rede e sem dados guardados neste telemóvel para este ecrã.');
        return JSON.parse(c);
      }
    };
  }
  // Juntar o que ainda está por enviar às leituras
  const regs = api.registos, regsTodos = api.registosTodos, diario = api.diario;
  const noPeriodo = (r, ini, fim) => new Date(r.entrada) >= new Date(ini) && new Date(r.entrada) < new Date(fim);
  api.registos = async (uid, ini, fim) => [...await regs(uid, ini, fim), ...registosPendentes().filter((r) => r.trabalhador_id === uid && noPeriodo(r, ini, fim))]
    .sort((a, b) => new Date(a.entrada) - new Date(b.entrada));
  api.registosTodos = async (ini, fim) => [...await regsTodos(ini, fim), ...registosPendentes().filter((r) => noPeriodo(r, ini, fim))];
  api.diario = async (obraId) => [...topicosPendentes().filter((t) => t.obra_id === obraId), ...await diario(obraId)];

  // A sessão continua válida sem rede (o utilizador fica guardado)
  api.sessao = async () => {
    const u = await base.sessao().catch(() => null);
    if (u) { gravarJson(PREF + 'sessao', u); return u; }
    return semRede() ? lerJson(PREF + 'sessao', null) : null;
  };
  api.sair = async () => { localStorage.removeItem(PREF + 'sessao'); return base.sair(); };

  // Escritas que funcionam sem rede: ficam na fila
  api.criarRegistos = async (lista) => {
    try { return await base.criarRegistos(lista); } catch (e) {
      if (!semRede(e)) throw e;
      const quando = new Date().toISOString();
      gravarFila([...fila(), ...lista.map((r) => ({ id: tempId(), tipo: 'registo', quando,
        dados: { ...r, entrada: new Date(r.entrada).toISOString(), saida: new Date(r.saida).toISOString() } }))]);
      aoMudar();
    }
  };
  api.novoTopico = async (t) => {
    try { return await base.novoTopico(t); } catch (e) {
      if (!semRede(e)) throw e;
      const item = { id: tempId(), tipo: 'topico', dados: t, quando: new Date().toISOString() };
      gravarFila([...fila(), item]);
      aoMudar();
      return { ...t, id: item.id, porEnviar: true };
    }
  };
  // O que ainda não foi enviado só se pode apagar (sai da fila)
  const naFila = (id) => String(id).startsWith('offline-');
  const tirarDaFila = (id) => gravarFila(fila().filter((x) => x.id !== id));
  for (const nome of ['apagar', 'apagarTopico']) {
    const orig = base[nome];
    api[nome] = async (id) => { if (naFila(id)) { tirarDaFila(id); aoMudar(); return; } return orig.call(base, id); };
  }
  for (const nome of ['corrigir', 'editarTopico', 'enviarFotoDiario']) {
    const orig = base[nome];
    api[nome] = async (a, ...r) => {
      const id = typeof a === 'object' ? a?.id : a;
      if (naFila(id)) throw new Error('Este item ainda não foi enviado (sem rede). Pode apagá-lo e voltar a criar, ou esperar pela rede.');
      return orig.call(base, a, ...r);
    };
  }
  api.apagarVarios = async (ids) => {
    const locais = ids.filter(naFila), remotos = ids.filter((i) => !naFila(i));
    locais.forEach(tirarDaFila);
    if (remotos.length) await base.apagarVarios(remotos);
    if (locais.length) aoMudar();
  };

  /** Envia o que está na fila. Devolve { enviados, erros: [mensagens] }. Para no primeiro erro de rede. */
  let aSincronizar = false;
  api.sincronizar = async () => {
    if (aSincronizar) return { enviados: 0, erros: [] };
    aSincronizar = true;
    let enviados = 0; const erros = [];
    try {
      for (const item of fila()) {
        try {
          if (item.tipo === 'registo') await base.criarRegistos([item.dados]);
          else if (item.tipo === 'topico') await base.novoTopico(item.dados);
          enviados++;
        } catch (e) {
          if (semRede(e)) break;
          erros.push(`${item.tipo === 'topico' ? 'Tópico do diário' : 'Registo de ponto'} não enviado: ${e.message}`);
        }
        gravarFila(fila().filter((x) => x.id !== item.id)); // enviado ou recusado: sai da fila
      }
    } finally { aSincronizar = false; }
    return { enviados, erros };
  };
  api.porEnviar = () => fila().length;
  return api;
}
