// Camada de dados. Usa o Supabase quando configurado (.env);
// caso contrário abre em modo demonstração, com dados guardados só neste dispositivo.
import { createClient } from '@supabase/supabase-js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const MODO_DEMO = !URL || !KEY;

function erro(e) {
  if (!e) return;
  const msg = {
    'Invalid login credentials': 'Email ou palavra-passe errados.',
    'User already registered': 'Já existe uma conta com este email.',
  }[e.message]
    || (e.message.includes('registos_um_aberto') && 'Já tem uma entrada aberta. Marque a saída primeiro.')
    || (e.message.includes('registos_check') && 'A saída tem de ser depois da entrada.')
    || (e.message.includes('obras_nome_key') && 'Essa obra já existe.')
    || (/stock_minimo|cliente/.test(e.message) && 'Esta opção ainda não está ativa: o administrador tem de correr o 008_stock_minimo_e_cliente.sql no Supabase.')
    || (e.message.includes('baixa_confirmada') && 'A baixa de material ainda não está ativa na base de dados. Tente daqui a pouco.')
    || e.message;
  throw new Error(msg);
}

// Contas criadas pelo administrador entram com nome de utilizador; por trás usam um email interno.
export const DOMINIO_INTERNO = 'utilizador.obrafacil.pt';
const emailDeLogin = (login) => (login.includes('@') ? login.trim() : `${login.trim().toLowerCase()}@${DOMINIO_INTERNO}`);
async function chamar(sb, corpo) {
  const { data, error } = await sb.functions.invoke('utilizadores', { body: corpo });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).erro ?? msg; } catch { /* sem corpo */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = 'A função de servidor "utilizadores" ainda não está publicada no Supabase.';
    throw new Error(msg);
  }
  return data;
}

function supabaseApi() {
  const sb = createClient(URL, KEY, { auth: { persistSession: true } });
  return {
    async sessao() {
      const { data } = await sb.auth.getSession();
      return data.session?.user ?? null;
    },
    async entrar(login, pass) {
      const { data, error } = await sb.auth.signInWithPassword({ email: emailDeLogin(login), password: pass });
      if (error?.message === 'Invalid login credentials') throw new Error('Utilizador/email ou palavra-passe errados.');
      erro(error); return data.user;
    },
    async criarConta(nome, email, pass) {
      const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { nome } } });
      erro(error);
      if (!data.session) throw new Error('Pedido enviado. Confirme o email e aguarde que o administrador aceite a sua conta.');
      return data.user;
    },
    // Funções do administrador (função de servidor "utilizadores")
    async criarUtilizador(dados) { return chamar(sb, { acao: 'criar', ...dados }); },
    async reporPalavraPasse(id, palavra_passe) { return chamar(sb, { acao: 'repor', id, palavra_passe }); },
    async apagarUtilizador(id) { return chamar(sb, { acao: 'apagar', id }); },
    async mudarPalavraPasse(pass) { const { error } = await sb.auth.updateUser({ password: pass }); erro(error); },
    async sair() { await sb.auth.signOut(); },
    async eu(userId) {
      const { data, error } = await sb.from('trabalhadores').select('*').eq('id', userId).single();
      erro(error); return data;
    },
    async obras() {
      const { data, error } = await sb.from('obras').select('*').order('nome');
      erro(error); return data;
    },
    async novaObra(nome) {
      const { data, error } = await sb.from('obras').insert({ nome }).select().single();
      erro(error); return data;
    },
    // ---- Material (partilhado por todos) ----
    async materiais(obraId) {
      const { data, error } = await sb.from('materiais').select('*').eq('obra_id', obraId).order('nome');
      erro(error); return data;
    },
    async movimentos(obraId) {
      const { data, error } = await sb.from('movimentos_material').select('*').eq('obra_id', obraId).order('data', { ascending: false });
      erro(error); return data;
    },
    async novoMaterial(m) {
      const { data, error } = await sb.from('materiais').insert(m).select().single();
      if (error?.message.includes('materiais_obra_id_nome_key')) throw new Error('Já existe um material com esse nome nesta obra.');
      erro(error); return data;
    },
    async editarMaterial(id, campos) { const { error } = await sb.from('materiais').update(campos).eq('id', id); erro(error); },
    async apagarMaterial(id) { const { error } = await sb.from('materiais').delete().eq('id', id); erro(error); },
    async novoMovimento(m) { const { error } = await sb.from('movimentos_material').insert(m); erro(error); },
    async editarMovimento(id, campos) { const { error } = await sb.from('movimentos_material').update(campos).eq('id', id); erro(error); },
    async apagarMovimento(id) { const { error } = await sb.from('movimentos_material').delete().eq('id', id); erro(error); },
    async confirmarBaixa(ids, sim = true) { const { error } = await sb.from('movimentos_material').update({ baixa_confirmada: sim }).in('id', [].concat(ids)); erro(error); },
    // ---- Resumo de todas as obras (painel inicial). Cada parte falha sozinha se a tabela ainda não existir. ----
    async resumoObras() {
      const q = async (t, cols) => { const { data, error } = await sb.from(t).select(cols); return error ? [] : data; };
      const [fases, materiais, movimentos] = await Promise.all([
        q('fases', 'id,obra_id,nome,estado,percentagem,fim_previsto,ordem'),
        q('materiais', '*'),
        q('movimentos_material', 'material_id,obra_id,tipo,quantidade'),
      ]);
      return { fases, materiais, movimentos };
    },
    // ---- Diário de obra (partilhado) ----
    async diario(obraId) {
      const { data, error } = await sb.from('diario_obra').select('*').eq('obra_id', obraId).order('data', { ascending: false }).order('criado_em', { ascending: false });
      erro(error); return data;
    },
    async novoTopico(t) { const { data, error } = await sb.from('diario_obra').insert(t).select().single(); erro(error); return data; },
    async fotosDiario(obraId) {
      const { data, error } = await sb.from('fotos_diario').select('*').eq('obra_id', obraId).order('criado_em');
      erro(error); return data;
    },
    async enviarFotoDiario(topico, blob) {
      const caminho = `${topico.obra_id}/diario/${topico.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
      erro(up.error);
      const { error } = await sb.from('fotos_diario').insert({ topico_id: topico.id, obra_id: topico.obra_id, caminho });
      erro(error);
    },
    async apagarFotoDiario(foto) {
      await sb.storage.from('fotos').remove([foto.caminho]);
      const { error } = await sb.from('fotos_diario').delete().eq('id', foto.id); erro(error);
    },
    async editarTopico(id, campos) { const { error } = await sb.from('diario_obra').update(campos).eq('id', id); erro(error); },
    async apagarTopico(id) {
      const { data: fotos } = await sb.from('fotos_diario').select('caminho').eq('topico_id', id);
      if (fotos?.length) await sb.storage.from('fotos').remove(fotos.map((f) => f.caminho));
      const { error } = await sb.from('diario_obra').delete().eq('id', id); erro(error);
    },
    // ---- Fases de obra e fotos (partilhado) ----
    async fases(obraId) {
      const { data, error } = await sb.from('fases').select('*').eq('obra_id', obraId).order('ordem').order('criado_em');
      erro(error); return data;
    },
    async novasFases(lista) { const { error } = await sb.from('fases').insert(lista); erro(error); },
    async editarFase(id, campos) { const { error } = await sb.from('fases').update(campos).eq('id', id); erro(error); },
    async apagarFase(id) {
      const { data: fotos } = await sb.from('fotos_fase').select('caminho').eq('fase_id', id);
      if (fotos?.length) await sb.storage.from('fotos').remove(fotos.map((f) => f.caminho));
      const { error } = await sb.from('fases').delete().eq('id', id); erro(error);
    },
    async fotos(obraId) {
      const { data, error } = await sb.from('fotos_fase').select('*').eq('obra_id', obraId).order('criado_em', { ascending: false });
      erro(error); return data;
    },
    async enviarFoto(fase, blob, legenda) {
      const caminho = `${fase.obra_id}/${fase.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
      erro(up.error);
      const { error } = await sb.from('fotos_fase').insert({ fase_id: fase.id, obra_id: fase.obra_id, caminho, legenda: legenda || null });
      erro(error);
    },
    async urlsFotos(fotos) {
      if (!fotos.length) return {};
      const { data, error } = await sb.storage.from('fotos').createSignedUrls(fotos.map((f) => f.caminho), 3600);
      erro(error);
      return Object.fromEntries(data.map((d, i) => [fotos[i].id, d.signedUrl]));
    },
    async apagarFoto(foto) {
      await sb.storage.from('fotos').remove([foto.caminho]);
      const { error } = await sb.from('fotos_fase').delete().eq('id', foto.id); erro(error);
    },
    // ---- Ficheiros da obra (partilhado) ----
    async ficheiros(obraId) {
      const { data, error } = await sb.from('ficheiros_obra').select('*').eq('obra_id', obraId).order('criado_em', { ascending: false });
      erro(error); return data;
    },
    async enviarFicheiro(obraId, file) {
      const ext = (file.name.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? '').toLowerCase();
      const caminho = `${obraId}/${crypto.randomUUID()}${ext}`;
      const up = await sb.storage.from('ficheiros').upload(caminho, file, { contentType: file.type || 'application/octet-stream' });
      if (up.error && /exceeded|too large|size/i.test(up.error.message)) throw new Error(`"${file.name}" é demasiado grande (máximo 50 MB).`);
      erro(up.error);
      const { error } = await sb.from('ficheiros_obra').insert({ obra_id: obraId, nome: file.name, caminho, tipo: file.type || null, tamanho: file.size });
      erro(error);
    },
    async conteudoFicheiro(f) {
      const { data, error } = await sb.storage.from('ficheiros').download(f.caminho);
      erro(error); return data; // Blob
    },
    async renomearFicheiro(fid, nome) { const { error } = await sb.from('ficheiros_obra').update({ nome }).eq('id', fid); erro(error); },
    async apagarFicheiro(f) {
      await sb.storage.from('ficheiros').remove([f.caminho]);
      const { error } = await sb.from('ficheiros_obra').delete().eq('id', f.id); erro(error);
    },
    async renomearObra(id, nome) {
      const { error } = await sb.from('obras').update({ nome }).eq('id', id); erro(error);
    },
    async editarObra(id, campos) { const { error } = await sb.from('obras').update(campos).eq('id', id); erro(error); },
    async arquivarObra(id) {
      const { error } = await sb.from('obras').update({ ativa: false }).eq('id', id); erro(error);
    },
    async aberto(userId) {
      const { data, error } = await sb.from('registos').select('*')
        .eq('trabalhador_id', userId).is('saida', null).maybeSingle();
      erro(error); return data;
    },
    async entrada(userId, obraId, quando = new Date()) {
      const { data, error } = await sb.from('registos')
        .insert({ trabalhador_id: userId, obra_id: obraId, entrada: quando.toISOString() }).select().single();
      erro(error); return data;
    },
    async saida(id, quando = new Date()) {
      const { error } = await sb.from('registos').update({ saida: quando.toISOString() }).eq('id', id); erro(error);
    },
    async registos(userId, ini, fim) {
      const { data, error } = await sb.from('registos').select('*')
        .eq('trabalhador_id', userId).gte('entrada', ini.toISOString()).lt('entrada', fim.toISOString())
        .order('entrada');
      erro(error); return data;
    },
    async corrigir(id, campos) {
      const { error } = await sb.from('registos').update(campos).eq('id', id); erro(error);
    },
    async criarRegistos(lista) {
      const { error } = await sb.from('registos').insert(lista.map((r) => ({
        trabalhador_id: r.trabalhador_id, obra_id: r.obra_id,
        entrada: new Date(r.entrada).toISOString(), saida: new Date(r.saida).toISOString(),
      })));
      erro(error);
    },
    async trabalhadores() {
      const { data, error } = await sb.from('trabalhadores').select('*').order('nome');
      erro(error); return data;
    },
    async atualizarTrabalhador(id, campos) {
      const { error } = await sb.from('trabalhadores').update(campos).eq('id', id); erro(error);
    },
    async registosTodos(ini, fim) {
      const { data, error } = await sb.from('registos').select('*')
        .gte('entrada', ini.toISOString()).lt('entrada', fim.toISOString()).order('entrada');
      erro(error); return data;
    },
    async apagarVarios(ids) {
      const { data, error } = await sb.from('registos').delete().in('id', ids).select('id');
      erro(error); return data.length;
    },
    async apagar(id) {
      const { error } = await sb.from('registos').delete().eq('id', id); erro(error);
    },
  };
}

// ---- Modo demonstração (localStorage) ----
function demoApi() {
  const ler = (k, def) => JSON.parse(localStorage.getItem('ponto.' + k) ?? JSON.stringify(def));
  const gravar = (k, v) => localStorage.setItem('ponto.' + k, JSON.stringify(v));
  const id = () => crypto.randomUUID();
  if (!localStorage.getItem('ponto.obras')) {
    gravar('obras', [
      { id: id(), nome: 'Posto Médico Arcos de Valdevez', ativa: true },
      { id: id(), nome: 'Moradia Ponte de Lima', ativa: true },
    ]);
  }
  return {
    async sessao() { return ler('sessao', null); },
    async entrar(login) {
      const l = login.trim().toLowerCase();
      const u = ler('contas', []).find((c) => c.email?.toLowerCase() === l || c.utilizador === l);
      if (!u) throw new Error('Não existe conta com este utilizador/email (modo demonstração).');
      gravar('sessao', u); return u;
    },
    async criarConta(nome, email) {
      const contas = ler('contas', []);
      if (contas.some((c) => c.email === email)) throw new Error('Já existe uma conta com este email.');
      // A primeira conta é o administrador; as seguintes esperam aprovação.
      const primeira = !contas.length;
      const u = { id: id(), email, nome, papel: primeira ? 'responsavel' : 'trabalhador', ativo: primeira, pendente: !primeira, admin: primeira };
      gravar('contas', [...contas, u]); gravar('sessao', u); return u;
    },
    async criarUtilizador({ nome, utilizador, papel }) {
      const contas = ler('contas', []);
      const u = utilizador.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(u)) throw new Error('Nome de utilizador inválido: 3 a 30 letras minúsculas, números, ponto, hífen ou _ (sem espaços nem acentos).');
      if (contas.some((c) => c.utilizador === u)) throw new Error('Já existe esse nome de utilizador.');
      gravar('contas', [...contas, { id: id(), utilizador: u, email: null, nome: nome || u, papel: papel || 'trabalhador', ativo: true, pendente: false, admin: false }]);
    },
    async reporPalavraPasse() {},
    async apagarUtilizador(uid) {
      gravar('contas', ler('contas', []).filter((c) => c.id !== uid));
      gravar('registos', ler('registos', []).filter((r) => r.trabalhador_id !== uid));
    },
    async mudarPalavraPasse() {},
    async sair() { localStorage.removeItem('ponto.sessao'); },
    async eu(userId) { return ler('contas', []).find((c) => c.id === userId); },
    async obras() { return ler('obras', []).sort((a, b) => a.nome.localeCompare(b.nome)); },
    async novaObra(nome) {
      const obras = ler('obras', []);
      if (obras.some((o) => o.nome.toLowerCase() === nome.toLowerCase())) throw new Error('Essa obra já existe.');
      const o = { id: id(), nome, ativa: true }; gravar('obras', [...obras, o]); return o;
    },
    async materiais(obraId) { return ler('materiais', []).filter((m) => m.obra_id === obraId).sort((a, b) => a.nome.localeCompare(b.nome)); },
    async movimentos(obraId) { return ler('movimentos', []).filter((m) => m.obra_id === obraId).sort((a, b) => new Date(b.data) - new Date(a.data)); },
    async novoMaterial(m) {
      const lista = ler('materiais', []);
      if (lista.some((x) => x.obra_id === m.obra_id && x.nome.toLowerCase() === m.nome.toLowerCase())) throw new Error('Já existe um material com esse nome nesta obra.');
      const novo = { id: id(), criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString(), ...m };
      gravar('materiais', [...lista, novo]); return novo;
    },
    async editarMaterial(mid, campos) { gravar('materiais', ler('materiais', []).map((m) => (m.id === mid ? { ...m, ...campos } : m))); },
    async apagarMaterial(mid) {
      gravar('materiais', ler('materiais', []).filter((m) => m.id !== mid));
      gravar('movimentos', ler('movimentos', []).filter((m) => m.material_id !== mid));
    },
    async novoMovimento(m) {
      gravar('movimentos', [...ler('movimentos', []), { id: id(), data: new Date().toISOString(), criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString(), ...m }]);
    },
    async editarMovimento(mid, campos) {
      const quem = ler('sessao', {}).id;
      gravar('movimentos', ler('movimentos', []).map((m) => (m.id === mid ? { ...m, ...campos, alterado_por: quem, alterado_em: new Date().toISOString() } : m)));
    },
    async apagarMovimento(mid) { gravar('movimentos', ler('movimentos', []).filter((m) => m.id !== mid)); },
    async confirmarBaixa(ids, sim = true) {
      const quem = ler('sessao', {}).id; const sel = new Set([].concat(ids));
      gravar('movimentos', ler('movimentos', []).map((m) => (sel.has(m.id) ? { ...m, baixa_confirmada: sim, baixa_por: sim ? quem : null, baixa_em: sim ? new Date().toISOString() : null } : m)));
    },
    async diario(obraId) {
      return ler('diario', []).filter((t) => t.obra_id === obraId)
        .sort((a, b) => b.data.localeCompare(a.data) || b.criado_em.localeCompare(a.criado_em));
    },
    async novoTopico(t) {
      const novo = { id: id(), resolvido: false, criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString(), ...t };
      gravar('diario', [...ler('diario', []), novo]); return novo;
    },
    async fotosDiario(obraId) { return ler('fotosDiario', []).filter((f) => f.obra_id === obraId); },
    async enviarFotoDiario(topico, blob) {
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const foto = { id: id(), topico_id: topico.id, obra_id: topico.obra_id, caminho: url, criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString() };
      try { gravar('fotosDiario', [...ler('fotosDiario', []), foto]); } catch { throw new Error('Sem espaço no modo demonstração para mais fotos.'); }
    },
    async apagarFotoDiario(foto) { gravar('fotosDiario', ler('fotosDiario', []).filter((f) => f.id !== foto.id)); },
    async editarTopico(tid, campos) {
      const quem = ler('sessao', {}).id;
      gravar('diario', ler('diario', []).map((t) => (t.id === tid ? { ...t, ...campos, alterado_por: quem, alterado_em: new Date().toISOString() } : t)));
    },
    async apagarTopico(tid) {
      gravar('diario', ler('diario', []).filter((t) => t.id !== tid));
      gravar('fotosDiario', ler('fotosDiario', []).filter((f) => f.topico_id !== tid));
    },
    async resumoObras() { return { fases: ler('fases', []), materiais: ler('materiais', []), movimentos: ler('movimentos', []) }; },
    async fases(obraId) { return ler('fases', []).filter((f) => f.obra_id === obraId).sort((a, b) => a.ordem - b.ordem); },
    async novasFases(lista) {
      const quem = ler('sessao', {}).id;
      gravar('fases', [...ler('fases', []), ...lista.map((f) => ({ id: id(), estado: 'por_iniciar', percentagem: 0, criado_por: quem, criado_em: new Date().toISOString(), ...f }))]);
    },
    async editarFase(fid, campos) {
      const quem = ler('sessao', {}).id;
      gravar('fases', ler('fases', []).map((f) => (f.id === fid ? { ...f, ...campos, alterado_por: quem, alterado_em: new Date().toISOString() } : f)));
    },
    async apagarFase(fid) {
      gravar('fases', ler('fases', []).filter((f) => f.id !== fid));
      gravar('fotos', ler('fotos', []).filter((f) => f.fase_id !== fid));
    },
    async fotos(obraId) { return ler('fotos', []).filter((f) => f.obra_id === obraId); },
    async enviarFoto(fase, blob, legenda) {
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const foto = { id: id(), fase_id: fase.id, obra_id: fase.obra_id, caminho: url, legenda: legenda || null, criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString() };
      try { gravar('fotos', [foto, ...ler('fotos', [])]); } catch { throw new Error('Sem espaço no modo demonstração para mais fotos.'); }
    },
    async urlsFotos(fotos) { return Object.fromEntries(fotos.map((f) => [f.id, f.caminho])); },
    async apagarFoto(foto) { gravar('fotos', ler('fotos', []).filter((f) => f.id !== foto.id)); },
    async ficheiros(obraId) { return ler('ficheiros', []).filter((f) => f.obra_id === obraId); },
    async enviarFicheiro(obraId, file) {
      if (file.size > 3e6) throw new Error('No modo demonstração só cabem ficheiros até 3 MB.');
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
      const f = { id: id(), obra_id: obraId, nome: file.name, caminho: url, tipo: file.type || null, tamanho: file.size, criado_por: ler('sessao', {}).id, criado_em: new Date().toISOString() };
      try { gravar('ficheiros', [f, ...ler('ficheiros', [])]); } catch { throw new Error('Sem espaço no modo demonstração para mais ficheiros.'); }
    },
    async conteudoFicheiro(f) { return (await fetch(f.caminho)).blob(); },
    async renomearFicheiro(fid, nome) { gravar('ficheiros', ler('ficheiros', []).map((f) => (f.id === fid ? { ...f, nome } : f))); },
    async apagarFicheiro(f) { gravar('ficheiros', ler('ficheiros', []).filter((x) => x.id !== f.id)); },
    async renomearObra(oid, nome) { gravar('obras', ler('obras', []).map((o) => (o.id === oid ? { ...o, nome } : o))); },
    async editarObra(oid, campos) { gravar('obras', ler('obras', []).map((o) => (o.id === oid ? { ...o, ...campos } : o))); },
    async arquivarObra(oid) { gravar('obras', ler('obras', []).map((o) => (o.id === oid ? { ...o, ativa: false } : o))); },
    async aberto(userId) { return ler('registos', []).find((r) => r.trabalhador_id === userId && !r.saida) ?? null; },
    async entrada(userId, obraId, quando = new Date()) {
      if (await this.aberto(userId)) throw new Error('Já tem uma entrada aberta.');
      const r = { id: id(), trabalhador_id: userId, obra_id: obraId, entrada: quando.toISOString(), saida: null, estado: 'pendente' };
      gravar('registos', [...ler('registos', []), r]); return r;
    },
    async saida(rid, quando = new Date()) { await this.corrigir(rid, { saida: quando.toISOString() }); },
    async registos(userId, ini, fim) {
      return ler('registos', []).filter((r) => r.trabalhador_id === userId
        && new Date(r.entrada) >= ini && new Date(r.entrada) < fim);
    },
    async corrigir(rid, campos) {
      if (campos.saida && campos.entrada && new Date(campos.saida) <= new Date(campos.entrada)) {
        throw new Error('A saída tem de ser depois da entrada.');
      }
      gravar('registos', ler('registos', []).map((r) => (r.id === rid ? { ...r, ...campos } : r)));
    },
    async criarRegistos(lista) {
      const novos = lista.map((r) => ({ id: id(), trabalhador_id: r.trabalhador_id, obra_id: r.obra_id,
        entrada: new Date(r.entrada).toISOString(), saida: new Date(r.saida).toISOString(), estado: 'pendente' }));
      gravar('registos', [...ler('registos', []), ...novos]);
    },
    async trabalhadores() { return ler('contas', []).sort((a, b) => a.nome.localeCompare(b.nome)); },
    async atualizarTrabalhador(tid, campos) {
      const contas = ler('contas', []).map((c) => (c.id === tid ? { ...c, ...campos } : c));
      gravar('contas', contas);
      const s = ler('sessao', null); if (s?.id === tid) gravar('sessao', { ...s, ...campos });
    },
    async registosTodos(ini, fim) {
      return ler('registos', []).filter((r) => new Date(r.entrada) >= ini && new Date(r.entrada) < fim);
    },
    async apagarVarios(ids) {
      const antes = ler('registos', []);
      const depois = antes.filter((r) => !ids.includes(r.id));
      gravar('registos', depois); return antes.length - depois.length;
    },
    async apagar(rid) { gravar('registos', ler('registos', []).filter((r) => r.id !== rid)); },
  };
}

export const api = MODO_DEMO ? demoApi() : supabaseApi();
