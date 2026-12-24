import './estilo.css';
import { lerTema, gravarTema } from './tema.js';
import { descarregar, partilhar } from './exportar.js';
import { NATIVO, lerDefinicoes, aplicar, reagendar } from './lembretes.js';
import { BUILD, novaVersao, versaoArrancou, autoAtualizar, gravarAutoAtualizar, eApp } from './versao.js';
import { tocar } from './sons.js';
import { comprimir } from './imagem.js';
import { api as apiRede, MODO_DEMO } from './dados.js';
import { comOffline } from './offline.js';
import { dataLonga, hora, duracao, minutos, porDia, semana, paraInput, montarDia, sobrepoe, mes, chaveDia, diasEntre, semanasEntre } from './tempo.js';
// Sem rede: lê dos dados guardados e guarda o ponto e o diário para enviar depois
const api = comOffline(apiRede, () => { if (estado?.user) desenhar(); });

const $app = document.getElementById('app');
const $dlg = document.getElementById('dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const estado = {
  user: null, eu: null, obras: [], aberto: null, registos: [],
  separador: 'inicio', refSemana: new Date(), refMes: new Date(), registosMes: [], diaSel: chaveDia(new Date()), selecao: null, obraSel: null, obraRef: new Date(),
  msg: '', ocupado: false,
};
// Admin: tudo. Responsável: parte de obras (obras e folhas da equipa). Trabalhador: só o seu.
const gestor = () => !!estado.eu && estado.eu.ativo !== false && (estado.eu.admin || estado.eu.papel === 'responsavel');
// Aba Obras: gestores sempre; trabalhadores só se o administrador der acesso
const veObras = () => gestor() || !!estado.eu?.acesso_obras;
const nomeObra = (id) => estado.obras.find((o) => o.id === id)?.nome ?? '(obra arquivada)';

// Conta à espera de aprovação ou desativada: não entra
function semAcesso(eu) {
  if (eu?.pendente) return 'Pedido enviado. A sua conta aguarda que o administrador a aceite.';
  if (eu && eu.ativo === false) return 'A sua conta está desativada. Fale com o administrador.';
  return '';
}
// Envia o que ficou guardado sem rede
async function sincronizar() {
  if (!estado.user || !navigator.onLine || !api.porEnviar()) return;
  const { enviados, erros } = await api.sincronizar();
  if (erros.length) estado.msg = erros.join(' ');
  if (enviados || erros.length) await recarregar(); else desenhar();
}
window.addEventListener('online', () => { sincronizar().then(() => estado.user && recarregar()).catch(() => {}); });
window.addEventListener('offline', () => { if (estado.user) desenhar(); });
if (!NATIVO && 'serviceWorker' in navigator && !import.meta.env.DEV) navigator.serviceWorker.register('./sw.js').catch(() => {});

// Sons: "Guardar" em Registar dias e "Partilhar" no WhatsApp (cada um pode ser desligado pelo administrador; ligado por defeito)
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('button, label.btn');
  if (!b || !estado.eu) return;
  // "Guardar" do ecrã Registar dias; "Partilhar" do ecrã Partilhar no WhatsApp (pessoal ou da equipa)
  if (b.matches('form[data-registar-dias] button.primario') && estado.eu.som_registar !== false) tocar('registar');
  else if (b.matches('#fp #ok.whatsapp, #fe #ok.whatsapp') && estado.eu.som_whatsapp !== false) tocar('whatsapp');
}, true);

function verificarVersao() {
  novaVersao().then((v) => {
    const antes = estado.versaoNova;
    estado.versaoNova = v;
    if (estado.user && (v?.tipo !== antes?.tipo || v?.build !== antes?.build)) desenhar();
  }).catch(() => {});
}
// Ao voltar à app (vinda de segundo plano) volta a procurar versão nova
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verificarVersao(); });
async function iniciar() {
  versaoArrancou();
  verificarVersao();
  estado.user = await api.sessao();
  if (!estado.user) return ecraEntrar();
  estado.eu = await api.eu(estado.user.id);
  const bloqueio = semAcesso(estado.eu);
  if (bloqueio) { await api.sair(); estado.user = null; return ecraEntrar('entrar', bloqueio); }
  await recarregar();
  sincronizar().catch(() => {});
}

async function recarregar() {
  // Perfil sempre atualizado (o administrador pode ter mudado o acesso)
  estado.eu = (await api.eu(estado.user.id).catch(() => null)) ?? estado.eu;
  const { ini, fim } = semana(estado.refSemana);
  const m = mes(estado.refMes);
  const [obras, aberto, registos, registosMes] = await Promise.all([
    api.obras(), api.aberto(estado.user.id), api.registos(estado.user.id, ini, fim),
    api.registos(estado.user.id, m.ini, m.fim),
  ]);
  Object.assign(estado, { obras, aberto, registos, registosMes });
  // Painel: desde o início do mês ou da semana (o que vier primeiro) até amanhã.
  const hojeIni = new Date(); hojeIni.setHours(0, 0, 0, 0);
  const amanha = new Date(hojeIni); amanha.setDate(amanha.getDate() + 1);
  const semAtual = semana(hojeIni).ini, mesAtual = mes(hojeIni).ini;
  // 60 dias para trás: também serve para saber em que obras a pessoa tem trabalhado
  const iniPainel = new Date(Math.min(semAtual, mesAtual, hojeIni - 60 * 864e5));
  const [registosPainel, resumo] = await Promise.all([
    api.registos(estado.user.id, iniPainel, amanha), veObras() ? api.resumoObras().catch(() => null) : null,
  ]);
  Object.assign(estado, { registosPainel, resumo });
  if (gestor()) {
    const mo = mes(estado.obraRef);
    const [equipa, registosEquipa, regsObras] = await Promise.all([
      api.trabalhadores(), api.registosTodos(m.ini, m.fim), api.registosTodos(mo.ini, mo.fim),
    ]);
    Object.assign(estado, { equipa, registosEquipa, regsObras });
  } else {
    // Trabalhador: na aba Obras só vê os seus próprios registos
    const mo = mes(estado.obraRef);
    const [regsObras, equipa] = await Promise.all([api.registos(estado.user.id, mo.ini, mo.fim), api.trabalhadores()]);
    Object.assign(estado, { regsObras, equipa }); // nomes da equipa: só para mostrar quem registou material
  }
  // Material da obra aberta (dados partilhados)
  if (estado.obraSel && veObras()) {
    const [materiais, movimentos, fases, fotos] = await Promise.all([
      api.materiais(estado.obraSel), api.movimentos(estado.obraSel), api.fases(estado.obraSel), api.fotos(estado.obraSel),
    ]);
    // Ficheiros: se a tabela ainda não existir (SQL 007 por correr), o resto do painel continua a funcionar
    const [ficheiros, diario] = await Promise.all([
      api.ficheiros(estado.obraSel).catch(() => null),
      api.diario(estado.obraSel).catch(() => null), // null = tabela ainda não criada (SQL 011)
    ]);
    const fotosDiario = diario ? await api.fotosDiario(estado.obraSel).catch(() => null) : null; // null = falta o SQL 012
    estado.mat = { materiais, movimentos, fases, fotos, ficheiros, diario, fotosDiario };
  }
  desenhar();
}

async function acao(fn) {
  if (estado.ocupado) return;
  estado.ocupado = true; estado.msg = '';
  try { await fn(); } catch (e) { estado.msg = e.message; }
  estado.ocupado = false;
  if (estado.user) await recarregar(); else ecraEntrar();
}

// ---------- Entrar / criar conta ----------
function ecraEntrar(modo = 'entrar', aviso = '') {
  const criar = modo === 'criar';
  $app.innerHTML = `
    <main class="entrar">
      <img src="./icon.svg" alt="" width="64" height="64" />
      <h1>ObraFácil</h1>
      <p class="lema">Ponto, obras e material num só sítio</p>
      ${MODO_DEMO ? '<p class="demo">Modo demonstração: os dados ficam só neste dispositivo e não é pedida palavra-passe.</p>' : ''}
      <form id="f">
        ${criar ? `<label>Nome<input name="nome" required autocomplete="name" /></label>
        <label>Email<input name="email" type="email" required autocomplete="email" /></label>` : `
        <label>Utilizador ou email<input name="email" required autocomplete="username" autocapitalize="none" spellcheck="false" /></label>`}
        <label>Palavra-passe<input name="pass" type="password" ${MODO_DEMO ? '' : 'required minlength="6"'} autocomplete="${criar ? 'new-password' : 'current-password'}" /></label>
        <button class="btn primario">${criar ? 'Criar conta' : 'Entrar'}</button>
        ${criar ? '<p class="ajuda">O administrador tem de aceitar a conta antes de a poder usar.</p>' : ''}
        <p class="erro ${aviso.startsWith('Pedido enviado') ? 'ok' : ''}">${esc(aviso)}</p>
      </form>
      <button class="ligacao" id="trocar">${criar ? 'Já tenho conta' : 'Criar conta nova'}</button>
    </main>`;
  document.getElementById('trocar').onclick = () => ecraEntrar(criar ? 'entrar' : 'criar');
  document.getElementById('f').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try {
      estado.user = criar ? await api.criarConta(f.nome.trim(), f.email.trim(), f.pass)
        : await api.entrar(f.email.trim(), f.pass);
      estado.eu = await api.eu(estado.user.id);
      const bloqueio = semAcesso(estado.eu);
      if (bloqueio) { await api.sair(); estado.user = null; return ecraEntrar('entrar', bloqueio); }
      await recarregar();
    } catch (e) { ecraEntrar(e.message.startsWith('Pedido enviado') ? 'entrar' : modo, e.message); }
  };
}

// Alertas limpos pelo utilizador (neste dispositivo). Cada chave inclui os dados do alerta,
// por isso se a situação mudar (ex.: stock diferente, novo pedido) o alerta volta a aparecer.
const CHAVE_LIMPOS = 'obrafacil.alertasLimpos';
const alertasLimpos = () => { try { return JSON.parse(localStorage.getItem(CHAVE_LIMPOS)) || []; } catch { return []; } };
const gravarAlertasLimpos = (l) => localStorage.setItem(CHAVE_LIMPOS, JSON.stringify([...new Set(l)].slice(-300)));

// ---------- Ecrã principal ----------
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONES = {
  inicio: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
  calendario: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/>'),
  obras: svg('<path d="M2 20h20"/><path d="M4 20V10l6-4v14"/><path d="M10 20V4h10v16"/><path d="M13.5 8h3M13.5 12h3M13.5 16h3"/>'),
  definicoes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  admin: svg('<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>'),
  sair: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'),
};
const iniciais = (nome = '') => nome.trim().split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
function botaoSep(sep, rotulo, num = 0) {
  const ativo = estado.separador === sep;
  return `<button data-sep="${sep}" class="${sep === 'admin' ? 'sep-admin ' : ''}${ativo ? 'ativo' : ''}" ${ativo ? 'aria-current="page"' : ''}>
    <span class="ic">${ICONES[sep]}${num ? `<span class="sep-num">${num}</span>` : ''}</span>${rotulo}</button>`;
}

function desenhar() {
  if (estado.separador === 'admin' && !estado.eu?.admin) estado.separador = 'inicio';
  // Sem acesso a Obras: só Calendário e Definições
  if (!veObras() && ['inicio', 'obras'].includes(estado.separador)) estado.separador = 'calendario';
  $app.innerHTML = `
    <header>
      <img class="logo" src="./icon.svg" alt="" width="34" height="34" />
      <div class="quem"><strong>${{ inicio: 'Início', calendario: 'Calendário', obras: 'Obras', definicoes: 'Definições', admin: 'Administração' }[estado.separador]}</strong>
        <small>${esc(estado.eu?.nome)} · ${estado.eu?.admin ? 'Administrador' : estado.eu?.papel === 'responsavel' ? 'Responsável' : 'Trabalhador'}</small></div>
      <span class="avatar" aria-hidden="true">${esc(iniciais(estado.eu?.nome))}</span>
      <button class="btn-sair" id="sair" aria-label="Sair" title="Sair">${ICONES.sair}</button>
    </header>
    ${MODO_DEMO ? '<p class="demo faixa">Modo demonstração: dados só neste dispositivo.</p>' : ''}
    <nav aria-label="Separadores"><div class="nav-in">
      ${veObras() ? botaoSep('inicio', 'Início') : ''}
      ${botaoSep('calendario', 'Calendário')}
      ${veObras() ? botaoSep('obras', 'Obras') : ''}
      ${botaoSep('definicoes', 'Definições')}
      ${estado.eu?.admin ? botaoSep('admin', 'Admin', (estado.equipa ?? []).filter((t) => t.pendente).length) : ''}
    </div></nav>
    ${(() => {
      const n = api.porEnviar();
      if (!navigator.onLine) return `<div class="aviso-rede" role="status">📴 Sem rede. Está a ver os últimos dados guardados. O ponto e o diário ficam guardados no telemóvel${n ? ` (${n} por enviar)` : ''} e são enviados quando houver rede.</div>`;
      if (n) return `<div class="aviso-rede" role="status">⏳ ${n} ${n === 1 ? 'alteração' : 'alterações'} por enviar. <button class="ligacao" id="sincAgora">Enviar agora</button></div>`;
      return '';
    })()}
    ${estado.versaoNova && !estado.versaoAdiada ? `
      <div class="aviso-versao" role="status">
        <span>${{
          pronta: `✅ Nova versão descarregada (build ${estado.versaoNova.build}). Fica ativa da próxima vez que abrir a app.`,
          web: `🆕 Há uma nova versão da app (build ${estado.versaoNova.build}).`,
          apk: `🆕 Há uma nova versão da app (build ${estado.versaoNova.build}). Esta precisa de instalar o APK novo.`,
        }[estado.versaoNova.tipo]}</span>
        <div class="botoes-esq"><button class="btn pequeno" id="versaoDepois">Depois</button><button class="btn pequeno primario" id="versaoAtualizar">${estado.versaoNova.tipo === 'pronta' ? 'Atualizar já' : 'Atualizar'}</button></div>
      </div>` : ''}
    <main>${{ inicio: htmlInicio, calendario: htmlCalendario, obras: htmlObras, definicoes: htmlDefinicoes, admin: htmlAdmin }[estado.separador]()}</main>`;
  document.getElementById('sair').onclick = () => acao(async () => { await api.sair(); Object.assign(estado, { user: null, eu: null, separador: 'inicio', obraSel: null, mat: null, fichAberto: false, secAbertas: {}, selecao: null, equipa: null, registosEquipa: null, regsObras: null }); });
  $app.querySelectorAll('[data-sep]').forEach((b) => { b.onclick = () => { estado.separador = b.dataset.sep; desenhar(); }; });
  const sinc = document.getElementById('sincAgora');
  if (sinc) sinc.onclick = () => sincronizar();
  const vAt = document.getElementById('versaoAtualizar');
  if (vAt) {
    vAt.onclick = async () => {
      const v = estado.versaoNova;
      // APK: abre no browser do telemóvel, descarrega e instala por cima (os dados mantêm-se)
      if (v.tipo === 'apk') { window.open(v.url, '_system'); return; }
      // Atualização sem reinstalar: ativa já (a app recarrega)
      vAt.disabled = true; vAt.textContent = 'A atualizar…';
      try { await v.aplicar(); } catch (e) { vAt.disabled = false; vAt.textContent = 'Atualizar'; alert(`Não foi possível atualizar: ${e.message}`); }
    };
    document.getElementById('versaoDepois').onclick = () => { estado.versaoAdiada = true; desenhar(); };
  }
  ({ inicio: ligarInicio, calendario: ligarCalendario, obras: ligarObras, definicoes: ligarDefinicoes, admin: ligarAdmin })[estado.separador]();
}

function opcoesObras(sel) {
  return estado.obras.filter((o) => o.ativa || o.id === sel).map((o) => `<option value="${o.id}" ${o.id === sel ? 'selected' : ''}>${esc(o.nome)}</option>`).join('');
}

// ---------- Corrigir / adicionar registo ----------
function editar(r) {
  const novo = !r;
  const base = new Date(); base.setHours(8, 0, 0, 0);
  const fimBase = new Date(base); fimBase.setHours(12);
  const bloqueado = r?.estado === 'aprovado';
  $dlg.innerHTML = `
    <form method="dialog" id="fd">
      <h2>${novo ? 'Registo esquecido' : 'Corrigir registo'}</h2>
      ${bloqueado ? '<p class="demo">Registo aprovado: já não pode ser alterado.</p>' : ''}
      <label>Obra<select name="obra" ${bloqueado ? 'disabled' : ''}>${opcoesObras(r?.obra_id ?? localStorage.getItem('ponto.ultimaObra'))}</select></label>
      <label>Entrada<input type="datetime-local" name="entrada" required value="${paraInput(r?.entrada ?? base)}" ${bloqueado ? 'disabled' : ''} /></label>
      <label>Saída<input type="datetime-local" name="saida" ${novo ? 'required' : ''} value="${r?.saida ? paraInput(r.saida) : novo ? paraInput(fimBase) : ''}" ${bloqueado ? 'disabled' : ''} /></label>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        ${!novo && !bloqueado ? '<button type="button" class="btn perigo" id="apagar">Apagar</button>' : ''}
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        ${bloqueado ? '' : '<button class="btn primario" value="ok">Guardar</button>'}
      </div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  const apagar = document.getElementById('apagar');
  if (apagar) apagar.onclick = () => { if (confirm('Apagar este registo?')) { $dlg.close(); acao(() => api.apagar(r.id)); } };
  document.getElementById('fd').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    const entrada = new Date(f.entrada);
    const saida = f.saida ? new Date(f.saida) : null;
    try {
      if (saida && saida <= entrada) throw new Error('A saída tem de ser depois da entrada.');
      if (saida && saida > new Date()) throw new Error('A saída não pode ser no futuro.');
      if (novo) {
        const criado = await api.entrada(estado.user.id, f.obra, entrada);
        await api.saida(criado.id, saida);
      } else {
        await api.corrigir(r.id, { obra_id: f.obra, entrada: entrada.toISOString(), saida: saida?.toISOString() ?? null });
      }
      $dlg.close();
      acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}

// ---------- Registar um dia à mão ----------
function registarDia(data = chaveDia(new Date())) {
  const ultima = localStorage.getItem('ponto.horario');
  const h = ultima ? JSON.parse(ultima) : { entrada: '08:00', pausaIni: '12:00', pausaFim: '13:00', saida: '17:00' };
  $dlg.innerHTML = `
    <form id="fd" data-registar-dias>
      <h2>Registar dias</h2>
      <label>Obra<select name="obra">${opcoesObras(localStorage.getItem('ponto.ultimaObra'))}</select></label>
      <div class="horario">
        <label>De<input type="date" name="data" required value="${data}" max="${chaveDia(new Date())}" /></label>
        <label>Até (opcional)<input type="date" name="ate" max="${chaveDia(new Date())}" /></label>
      </div>
      <label class="check"><input type="checkbox" name="saltarFds" checked /> Saltar sábados e domingos</label>
      <div class="horario">
        <label>Entrada<input type="time" name="entrada" required value="${h.entrada}" /></label>
        <label>Início pausa<input type="time" name="pausaIni" value="${h.pausaIni}" /></label>
        <label>Fim pausa<input type="time" name="pausaFim" value="${h.pausaFim}" /></label>
        <label>Saída<input type="time" name="saida" required value="${h.saida}" /></label>
      </div>
      <p class="ajuda">Sem pausa? Apague as duas horas da pausa.</p>
      <p class="total-dlg" id="totalDlg"></p>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primario">Guardar</button>
      </div>
    </form>`;
  $dlg.showModal();
  const form = document.getElementById('fd');
  const ler = () => Object.fromEntries(new FormData(form));
  const atualizarTotal = () => {
    try {
      const f = ler();
      const pares = montarDia(f);
      const min = Math.round(pares.reduce((s, p) => s + (p.saida - p.entrada) / 60000, 0));
      const n = diasEntre(f.data, f.ate, !!f.saltarFds).length;
      document.getElementById('totalDlg').textContent = n > 1
        ? `${n} dias × ${duracao(min)} = ${duracao(min * n)}` : `Total do dia: ${duracao(min)}`;
    } catch { document.getElementById('totalDlg').textContent = ''; }
  };
  form.oninput = atualizarTotal; atualizarTotal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ler();
    try {
      if (!f.obra) throw new Error('Ainda não há obras. Peça ao responsável para criar uma.');
      const dias = diasEntre(f.data, f.ate, !!f.saltarFds);
      if (!dias.length) throw new Error('Não há dias úteis nesse intervalo.');
      const porDiaPares = dias.map((d) => montarDia({ ...f, data: d }));
      if (porDiaPares.at(-1).at(-1).saida > new Date()) throw new Error('A saída não pode ser no futuro.');
      const ini = new Date(`${dias[0]}T00:00`), fim = new Date(`${dias.at(-1)}T00:00`); fim.setDate(fim.getDate() + 1);
      const existentes = await api.registos(estado.user.id, ini, fim);
      const livres = porDiaPares.filter((p) => !sobrepoe(p, existentes));
      const ocupados = porDiaPares.length - livres.length;
      if (!livres.length) {
        throw new Error(dias.length > 1 ? 'Todos esses dias já têm registos a estas horas.' : 'Já existem registos neste dia que se sobrepõem a estas horas.');
      }
      if (ocupados && !confirm(`${ocupados} dia(s) já têm registos a estas horas e vão ser saltados. Registar os outros ${livres.length}?`)) return;
      await api.criarRegistos(livres.flat().map((p) => ({ ...p, trabalhador_id: estado.user.id, obra_id: f.obra })));
      localStorage.setItem('ponto.ultimaObra', f.obra);
      localStorage.setItem('ponto.horario', JSON.stringify({ entrada: f.entrada, pausaIni: f.pausaIni, pausaFim: f.pausaFim, saida: f.saida }));
      $dlg.close();
      estado.diaSel = f.data;
      acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}

// ---------- Folha de ponto em PDF (uma por obra e por semana) ----------
const naSemana = (regs, sem) => regs.filter((r) => { const k = chaveDia(r.entrada); return k >= sem.de && k <= sem.ate; });
function dialogoPdf(modo, alvo = { id: estado.user.id, nome: estado.eu.nome }, periodo = null, soObra = null) {
  const { ini, fim } = periodo ?? semana(new Date(`${estado.diaSel}T12:00`));
  const de = chaveDia(ini), ate = chaveDia(new Date(fim - 1));
  $dlg.innerHTML = `
    <form id="fp">
      <h2>${modo === 'partilhar' ? 'Partilhar no WhatsApp' : 'Exportar PDF'}</h2>
      <p class="ajuda">${esc(alvo.nome)}: sai uma folha de ponto (PDF) separada para cada obra e cada semana.</p>
      <div class="horario">
        <label>De<input type="date" name="de" required value="${de}" /></label>
        <label>Até<input type="date" name="ate" required value="${ate}" /></label>
      </div>
      <div id="listaObras" class="lista-obras"></div>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn ${modo === 'partilhar' ? 'whatsapp' : 'primario'}" id="ok">${modo === 'partilhar' ? 'Partilhar' : 'Exportar'}</button>
      </div>
    </form>`;
  $dlg.showModal();
  const modPdf = import('./pdf.js'); // carregado só quando é preciso (biblioteca grande)
  const form = document.getElementById('fp');
  let grupos = new Map();
  const carregar = async () => {
    const f = Object.fromEntries(new FormData(form));
    const lista = document.getElementById('listaObras');
    if (!f.de || !f.ate || f.ate < f.de) { lista.innerHTML = ''; grupos = new Map(); return; }
    const a = new Date(`${f.de}T00:00`), b = new Date(`${f.ate}T00:00`); b.setDate(b.getDate() + 1);
    const regs = await api.registos(alvo.id, a, b);
    grupos = new Map();
    for (const r of regs) { if (!grupos.has(r.obra_id)) grupos.set(r.obra_id, []); grupos.get(r.obra_id).push(r); }
    lista.innerHTML = grupos.size ? [...grupos].map(([o, rs]) => `
      <label class="check"><input type="checkbox" name="obra" value="${o}" ${!soObra || soObra === o ? 'checked' : ''} />
        <span>${esc(nomeObra(o))}</span><strong>${duracao(rs.reduce((s, r) => s + minutos(r), 0))}</strong></label>`).join('')
      : '<p class="vazio">Sem registos neste período.</p>';
  };
  form.querySelectorAll('input[type=date]').forEach((i) => { i.onchange = carregar; });
  carregar();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const de = fd.get('de'), ate = fd.get('ate');
    const escolhidas = fd.getAll('obra');
    const erroEl = document.getElementById('erroDlg');
    try {
      if (!escolhidas.length) throw new Error('Não há obras com registos para exportar.');
      const { gerarPdf, nomeFicheiro } = await modPdf;
      // Um PDF por obra e por semana (só semanas com registos)
      const ficheiros = escolhidas.flatMap((o) => semanasEntre(de, ate).map((sem) => {
        const registos = naSemana(grupos.get(o), sem);
        return registos.length ? {
          nome: nomeFicheiro(nomeObra(o), alvo.nome, sem.de, sem.ate),
          doc: gerarPdf({ obra: nomeObra(o), trabalhador: alvo.nome, de: sem.de, ate: sem.ate, registos }),
        } : null;
      })).filter(Boolean);
      const texto = `Folha de ponto ${alvo.nome}, ${de.split('-').reverse().join('/')} a ${ate.split('-').reverse().join('/')}`;
      const aviso = modo === 'partilhar' ? await partilhar(ficheiros, texto) : await descarregar(ficheiros);
      if (aviso) { erroEl.classList.add('ok'); erroEl.textContent = aviso; } else $dlg.close();
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}

// ---------- Início: painel informativo ----------
function saudacao() {
  const h = Number(new Intl.DateTimeFormat('pt-PT', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Lisbon' }).format(new Date()));
  return h >= 6 && h < 12 ? 'Bom dia' : h >= 12 && h < 20 ? 'Boa tarde' : 'Boa noite';
}
// Obras que interessam a esta pessoa: gestores veem todas as ativas; os outros, as obras onde registaram horas
// nos últimos 60 dias (se ainda não registaram nada, todas as ativas).
function minhasObras() {
  if (gestor()) return estado.obras;
  const ids = new Set((estado.registosPainel ?? []).map((r) => r.obra_id));
  const minhas = estado.obras.filter((o) => ids.has(o.id));
  return minhas.length ? minhas : estado.obras;
}
function situacaoObra(o) {
  const r = estado.resumo ?? { fases: [], materiais: [], movimentos: [] };
  const fases = r.fases.filter((f) => f.obra_id === o.id).sort((x, y) => x.ordem - y.ordem);
  const geral = fases.length ? Math.round(fases.reduce((s, f) => s + f.percentagem, 0) / fases.length) : null;
  const atual = fases.find((f) => f.estado === 'em_curso') ?? fases.find((f) => f.estado === 'por_iniciar');
  const atrasadas = fases.filter(atrasada);
  const movs = r.movimentos.filter((m) => m.obra_id === o.id);
  const faltas = r.materiais.filter((m) => m.obra_id === o.id).map((m) => {
    const st = movs.filter((x) => x.material_id === m.id).reduce((s, x) => s + (x.tipo === 'entrada' ? 1 : -1) * Number(x.quantidade), 0);
    return { m, st };
  }).filter(({ m, st }) => emFalta(m, st, movs));
  return { fases, geral, atual, atrasadas, faltas, concluidas: fases.filter((f) => f.estado === 'concluida').length };
}
function htmlInicio() {
  const regs = estado.registosPainel ?? [];
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const kHoje = chaveDia(hoje);
  const soma = (lista) => lista.reduce((s, r) => s + minutos(r), 0);
  const m = mes(hoje), w = semana(hoje);
  const doMes = regs.filter((r) => new Date(r.entrada) >= m.ini);
  const diasMes = new Set(doMes.map((r) => chaveDia(r.entrada)));
  const minHoje = soma(regs.filter((r) => chaveDia(r.entrada) === kHoje));
  const minSemana = soma(regs.filter((r) => new Date(r.entrada) >= w.ini));
  // Dias úteis deste mês, até ontem, sem nenhum registo
  const semPonto = [];
  for (const d = new Date(m.ini); d < hoje; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !diasMes.has(chaveDia(d))) semPonto.push(chaveDia(d));
  }

  const obras = veObras() ? minhasObras().map((o) => ({ o, ...situacaoObra(o) })) : [];
  const curto = (k) => dataLonga(new Date(`${k}T12:00`)).replace(/ \d{4}$/, '');

  // Alertas: só o essencial
  const alertas = [];
  const limpos = new Set(alertasLimpos());
  let escondidos = 0;
  const alerta = (chave, attrs, html) => { if (limpos.has(chave)) { escondidos++; return; } alertas.push(`<div class="alerta-item">
    <button class="alerta" ${attrs}>${html}</button>
    <button class="limpar-alerta" data-limpar="${esc(chave)}" aria-label="Limpar alerta" title="Limpar alerta">✕</button></div>`); };
  for (const x of obras) {
    for (const f of x.atrasadas) {
      alerta(`fase:${f.id}:${f.fim_previsto}`, `data-obra="${x.o.id}"`, `<span class="al-ic">⏰</span><span><strong>Fase atrasada: ${esc(f.nome)}</strong><small>${esc(x.o.nome)} · fim previsto ${dataCurtaPt(f.fim_previsto)}</small></span>`);
    }
    for (const { m: mat, st } of x.faltas) {
      alerta(`mat:${mat.id}:${st}:${mat.stock_minimo}`, `data-obra="${x.o.id}"`, `<span class="al-ic">📦</span><span><strong>Pedir material: ${esc(mat.nome)}</strong><small>${esc(x.o.nome)} · stock ${fmtQtd(st)} ${esc(mat.unidade)}${mat.stock_minimo != null ? ` (mínimo ${fmtQtd(mat.stock_minimo)})` : ''}</small></span>`);
    }
  }
  const nPedidos = estado.eu?.admin ? (estado.equipa ?? []).filter((t) => t.pendente).length : 0;
  if (nPedidos) {
    const antes = alertas.length;
    alerta(`pedidos:${(estado.equipa ?? []).filter((t) => t.pendente).map((t) => t.id).sort().join(',')}`, 'id="irPedidos"', `<span class="al-ic">🙋</span><span><strong>${nPedidos === 1 ? '1 pedido de acesso' : `${nPedidos} pedidos de acesso`} por aceitar</strong><small>Ver em Admin</small></span>`);
    if (alertas.length > antes) alertas.unshift(alertas.pop());
  }
  if (semPonto.length) {
    alerta(`semponto:${semPonto.join(',')}`, `data-ir="${semPonto[0]}"`, `<span class="al-ic">🕘</span><span><strong>${semPonto.length === 1 ? '1 dia sem ponto' : `${semPonto.length} dias sem ponto`} este mês</strong><small>${semPonto.slice(0, 3).map(curto).join(', ')}${semPonto.length > 3 ? '…' : ''}</small></span>`);
  }

  const cartoesObra = obras.map((x) => `
    <button class="obra-sit" data-obra="${x.o.id}" style="border-left-color:${corObra(x.o.id)}">
      <span class="os-cab"><strong>${esc(x.o.nome)}</strong>${x.geral != null ? `<span class="os-pct">${x.geral}%</span>` : ''}</span>
      ${x.geral != null ? `<span class="bo-trilho"><span class="bo-fill" style="display:block;width:${x.geral}%;background:${corObra(x.o.id)}"></span></span>` : ''}
      <span class="os-info">${x.fases.length
        ? (x.atual ? `Fase atual: <strong>${esc(x.atual.nome)}</strong> (${x.atual.percentagem}%) · ${x.concluidas}/${x.fases.length} concluídas` : `Todas as ${x.fases.length} fases concluídas ✓`)
        : 'Sem fases definidas'}</span>
      ${x.atrasadas.length || x.faltas.length ? `<span class="os-tags">
        ${x.atrasadas.length ? `<span class="tag mau">⏰ ${x.atrasadas.length} atrasada(s)</span>` : ''}
        ${x.faltas.length ? `<span class="tag mau">📦 ${x.faltas.length} material em falta</span>` : ''}</span>` : '<span class="os-tags"><span class="tag bom">✓ Sem alertas</span></span>'}
    </button>`).join('');

  let equipa = '';
  if (gestor() && estado.equipa && mes(estado.refMes).ini.getTime() === m.ini.getTime()) {
    const ativos = estado.equipa.filter((t) => t.ativo);
    const comHoje = new Set((estado.registosEquipa ?? []).filter((r) => chaveDia(r.entrada) === kHoje).map((r) => r.trabalhador_id));
    equipa = `<div class="kpi"><span class="kpi-val">${comHoje.size}/${ativos.length}</span><span class="kpi-rot">Equipa com ponto hoje</span></div>`;
  }

  const nome = (estado.eu?.nome ?? '').split(' ')[0];
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <section class="ola">
      <h1>${saudacao()}, ${esc(nome)}</h1>
      <p>${dataLonga(hoje)}</p>
    </section>
    <section class="cartao">
      <h2>Alertas</h2>
      ${alertas.length ? `<div class="alertas">${alertas.join('')}</div>` : '<p class="tudo-ok">✓ Está tudo em dia. Sem alertas.</p>'}
      ${escondidos ? `<button class="ligacao" id="reporAlertas">Mostrar ${escondidos === 1 ? '1 alerta limpo' : `${escondidos} alertas limpos`}</button>` : ''}
    </section>
    ${veObras() ? `<section class="cartao">
      <h2>${gestor() ? 'Obras em curso' : 'As minhas obras'}</h2>
      ${cartoesObra || '<p class="vazio">Ainda não há obras.</p>'}
    </section>` : ''}
    <section class="cartao">
      <div class="sec-cab"><h2>O meu ponto</h2><button class="btn pequeno primario" id="iniRegistar">+ Registar dias</button></div>
      <div class="kpis ${equipa ? 'tres' : ''}">
        <div class="kpi"><span class="kpi-val">${duracao(minHoje)}</span><span class="kpi-rot">Hoje</span></div>
        <div class="kpi"><span class="kpi-val">${duracao(minSemana)}</span><span class="kpi-rot">Esta semana</span></div>
        ${equipa}
      </div>
    </section>`;
}
function ligarInicio() {
  const irDia = (k) => {
    estado.diaSel = k; estado.separador = 'calendario';
    const d = new Date(`${k}T12:00`);
    if (d.getMonth() !== estado.refMes.getMonth() || d.getFullYear() !== estado.refMes.getFullYear()) {
      estado.refMes = new Date(d.getFullYear(), d.getMonth(), 1); acao(async () => {});
    } else desenhar();
  };
  $app.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => irDia(b.dataset.ir); });
  $app.querySelectorAll('[data-obra]').forEach((b) => {
    b.onclick = () => {
      Object.assign(estado, { separador: 'obras', obraSel: b.dataset.obra, mat: null, fichAberto: false, secAbertas: {} });
      acao(async () => {}); window.scrollTo(0, 0);
    };
  });
  document.getElementById('iniRegistar').onclick = () => registarDia(chaveDia(new Date()));
  $app.querySelectorAll('[data-limpar]').forEach((b) => { b.onclick = (ev) => {
    ev.stopPropagation();
    gravarAlertasLimpos([...alertasLimpos(), b.dataset.limpar]);
    desenhar();
  }; });
  const repor = document.getElementById('reporAlertas');
  if (repor) repor.onclick = () => { gravarAlertasLimpos([]); desenhar(); };
  const irPedidos = document.getElementById('irPedidos');
  if (irPedidos) irPedidos.onclick = () => { estado.separador = 'admin'; desenhar(); };
}

// ---------- Calendário ----------
// Paleta categórica validada para daltonismo (ordem fixa; cada obra mostra sempre o nome ao lado da cor).
const CORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
function corObra(id) {
  const ordem = [...estado.obras].sort((a, b) => a.nome.localeCompare(b.nome)).findIndex((o) => o.id === id);
  return CORES[(ordem < 0 ? 0 : ordem) % CORES.length];
}
const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function htmlCalendario() {
  const m = mes(estado.refMes);
  const dias = new Map(porDia(estado.registosMes).map((d) => [d.dia, d]));
  const hoje = chaveDia(new Date());
  let celulas = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(m.grelha); d.setDate(d.getDate() + i);
    if (i >= 35 && d >= m.fim) break;
    const k = chaveDia(d);
    const info = dias.get(k);
    const fora = d < m.ini || d >= m.fim;
    const obras = info ? [...new Set(info.registos.map((r) => r.obra_id))] : [];
    celulas += `
      <button class="cel ${fora ? 'fora' : ''} ${k === hoje ? 'hoje' : ''} ${!estado.selecao && k === estado.diaSel ? 'sel' : ''} ${estado.selecao?.has(k) ? 'marcado' : ''}" data-dia="${k}" ${estado.selecao && fora ? 'disabled' : ''}>
        <span class="num">${d.getDate()}</span>
        ${obras.map((o) => `<span class="ponto-obra" style="background:${corObra(o)}" title="${esc(nomeObra(o))}"></span>`).join('')}
        ${info ? `<span class="h">${Math.floor(info.total / 60)}h${info.total % 60 ? String(info.total % 60).padStart(2, '0') : ''}</span>` : ''}
      </button>`;
  }
  // Horas do mês por obra (legenda)
  const porObra = new Map();
  for (const r of estado.registosMes) porObra.set(r.obra_id, (porObra.get(r.obra_id) ?? 0) + minutos(r));
  const totalMes = [...porObra.values()].reduce((a, b) => a + b, 0);
  const legenda = [...porObra].sort((a, b) => b[1] - a[1]).map(([o, min]) => `
    <div class="leg"><span class="ponto-obra" style="background:${corObra(o)}"></span><span>${esc(nomeObra(o))}</span><strong>${duracao(min)}</strong></div>`).join('');
  const sel = dias.get(estado.diaSel);
  const detalhe = sel ? sel.registos.map((r) => `
      <div class="linha-reg">
        <button class="linha" data-reg="${r.id}">
          <span class="horas">${r.porEnviar ? '<span title="Por enviar (sem rede)">⏳</span> ' : ''}${hora(r.entrada)} – ${r.saida ? hora(r.saida) : '…'}</span>
          <span class="nome-obra"><span class="ponto-obra" style="background:${corObra(r.obra_id)}"></span> ${esc(nomeObra(r.obra_id))}</span>
          <span class="dur">${duracao(minutos(r))}</span>
        </button>
        <button class="apagar-x" data-apagar="${r.id}" aria-label="Apagar registo">✕</button>
      </div>`).join('') + `<div class="dia-rodape"><button class="ligacao perigo" id="apagarDia">Apagar este dia</button><p class="resumo">Resumo: <strong>${duracao(sel.total)}</strong></p></div>`
    : '<p class="vazio">Sem registos neste dia.</p>';
  const nSel = estado.selecao?.size ?? 0;
  const barraSel = estado.selecao ? `
    <section class="barra-sel">
      <p>${nSel ? `${nSel} dia(s) selecionado(s)` : 'Toque nos dias que quer apagar.'}</p>
      <div class="botoes">
        <button class="btn" id="selCancelar">Cancelar</button>
        <button class="btn perigo-cheio" id="selApagar" ${nSel ? '' : 'disabled'}>Apagar</button>
      </div>
    </section>` : '';
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <section class="cartao">
      <div class="semana-cab">
        <button class="btn pequeno" id="mesAnt" aria-label="Mês anterior">‹</button>
        <h2>${NOMES_MES[m.ini.getMonth()]} ${m.ini.getFullYear()}</h2>
        <button class="btn pequeno" id="mesSeg" aria-label="Mês seguinte">›</button>
      </div>
      <div class="cal">
        ${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => `<span class="dsem">${d}</span>`).join('')}
        ${celulas}
      </div>
      ${estado.selecao ? '' : '<button class="ligacao" id="selIniciar">Selecionar vários dias para apagar</button>'}
    </section>
    ${barraSel}
    <section class="dia" ${estado.selecao ? 'hidden' : ''}>
      <h3>${dataLonga(new Date(`${estado.diaSel}T12:00`))}</h3>
      ${detalhe}
    </section>
    <section class="acoes">
      <button class="btn primario" id="btnDia">+ Registar dias</button>
      <div class="exportar">
        <button class="btn" id="btnPdf">Exportar PDF</button>
        <button class="btn whatsapp" id="btnWhats">Partilhar no WhatsApp</button>
      </div>
    </section>
    <section class="dia">
      <h3>Obras neste mês</h3>
      ${legenda || '<p class="vazio">Sem registos neste mês.</p>'}
      ${totalMes ? `<p class="total">Total do mês: <strong>${duracao(totalMes)}</strong></p>` : ''}
    </section>`;
}

function ligarCalendario() {
  const mudarMes = (n) => {
    const r = estado.refMes;
    estado.refMes = new Date(r.getFullYear(), r.getMonth() + n, 1);
    estado.diaSel = chaveDia(estado.refMes);
    if (estado.selecao) estado.selecao = new Set();
    acao(async () => {});
  };
  document.getElementById('mesAnt').onclick = () => mudarMes(-1);
  document.getElementById('mesSeg').onclick = () => mudarMes(1);
  $app.querySelectorAll('[data-dia]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.dia;
      if (estado.selecao) {
        if (estado.selecao.has(k)) estado.selecao.delete(k); else estado.selecao.add(k);
        desenhar(); return;
      }
      estado.diaSel = k;
      const d = new Date(`${k}T12:00`);
      if (d.getMonth() !== estado.refMes.getMonth()) { estado.refMes = new Date(d.getFullYear(), d.getMonth(), 1); acao(async () => {}); } else desenhar();
    };
  });
  const btnDia = document.getElementById('btnDia');
  if (estado.diaSel > chaveDia(new Date())) btnDia.disabled = true;
  btnDia.onclick = () => registarDia(estado.diaSel);
  document.getElementById('btnPdf').onclick = () => dialogoPdf('descarregar');
  document.getElementById('btnWhats').onclick = () => dialogoPdf('partilhar');
  $app.querySelectorAll('[data-reg]').forEach((b) => {
    b.onclick = () => editar(estado.registosMes.find((r) => r.id === b.dataset.reg));
  });
  $app.querySelectorAll('[data-apagar]').forEach((b) => {
    b.onclick = () => { if (confirm('Apagar este registo?')) acao(() => api.apagar(b.dataset.apagar)); };
  });
  const regsDe = (dias) => estado.registosMes.filter((r) => dias.has(chaveDia(r.entrada)));
  const apagarDias = async (dias) => {
    const regs = regsDe(dias);
    const pendentes = regs.filter((r) => r.estado !== 'aprovado');
    if (!regs.length) throw new Error('Os dias escolhidos não têm registos.');
    const n = await api.apagarVarios(pendentes.map((r) => r.id));
    if (n < regs.length) estado.msg = `${regs.length - n} registo(s) aprovado(s) não foram apagados.`;
  };
  const apagarDia = document.getElementById('apagarDia');
  if (apagarDia) apagarDia.onclick = () => {
    if (confirm('Apagar todos os registos deste dia?')) acao(() => apagarDias(new Set([estado.diaSel])));
  };
  const selIniciar = document.getElementById('selIniciar');
  if (selIniciar) selIniciar.onclick = () => { estado.selecao = new Set(); desenhar(); };
  if (estado.selecao) {
    document.getElementById('selCancelar').onclick = () => { estado.selecao = null; desenhar(); };
    document.getElementById('selApagar').onclick = () => {
      const dias = estado.selecao;
      const n = regsDe(dias).length;
      if (!confirm(`Apagar ${n} registo(s) de ${dias.size} dia(s)? Não é possível desfazer.`)) return;
      acao(async () => { await apagarDias(dias); estado.selecao = null; });
    };
  }
}

// ---------- Definições: lembretes ----------
const NOMES_DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
function htmlDefinicoes() {
  const d = lerDefinicoes();
  const eu = estado.eu ?? {};
  return `
    <section class="cartao">
      <h2>Aspeto</h2>
      <div class="escolha-tema" role="radiogroup" aria-label="Tema">
        ${[['claro', '☀️ Claro'], ['escuro', '🌙 Escuro'], ['auto', '📱 Automático']].map(([v, r]) => `
          <label><input type="radio" name="tema" value="${v}" ${lerTema() === v ? 'checked' : ''} /><span>${r}</span></label>`).join('')}
      </div>
      <p class="ajuda">Automático segue o modo claro/escuro do telemóvel. Fica guardado neste dispositivo.</p>
    </section>
    ${eApp() ? `<section class="cartao">
      <h2>Atualizações</h2>
      <label class="check interruptor"><input type="checkbox" id="autoAtualizar" ${autoAtualizar() ? 'checked' : ''} /> Atualizar a app automaticamente</label>
      <p class="ajuda">Ligado: as versões novas são descarregadas sozinhas e ficam ativas da próxima vez que abrir a app. Desligado: aparece só um aviso e atualiza quando quiser. Quando uma versão precisa do APK novo, aparece sempre o aviso. Fica guardado neste telemóvel.</p>
    </section>` : ''}
    ${BUILD ? `<p class="ajuda versao-app">ObraFácil · versão build ${BUILD}</p>` : ''}
    <section class="cartao">
      <h2>A minha conta</h2>
      <p class="ajuda">Entra com: <strong>${esc(eu.utilizador ?? eu.email ?? '')}</strong></p>
      <label>O meu email${eu.utilizador ? ' (fica guardado para contacto)' : ' de contacto'}
        <input type="email" id="contaEmail" value="${esc(eu.email_contacto ?? '')}" placeholder="${esc(eu.email ?? 'ex.: nome@email.pt')}" autocomplete="email" /></label>
      <button class="btn" id="contaEmailGravar">Guardar email</button>
      <p class="erro" id="contaEmailMsg"></p>
      <details class="mudar-pass"><summary>Mudar palavra-passe</summary>
        <label>Nova palavra-passe<input type="password" id="pass1" minlength="6" autocomplete="new-password" /></label>
        <label>Repetir nova palavra-passe<input type="password" id="pass2" minlength="6" autocomplete="new-password" /></label>
        <button class="btn primario" id="passGravar">Mudar palavra-passe</button>
        <p class="erro" id="passMsg"></p>
      </details>
    </section>
    <section class="cartao">
      <h2>Lembretes</h2>
      <p class="ajuda">Recebe uma notificação no telemóvel para não se esquecer de registar o dia.
        ${NATIVO ? '' : '<br><strong>Só funciona na app Android.</strong>'}</p>
      <label class="check interruptor"><input type="checkbox" id="lemAtivo" ${d.ativo ? 'checked' : ''} /> Lembretes ativos</label>
      <div>
        <p class="rotulo">Horas</p>
        <div id="lemHoras" class="lista-horas">
          ${d.horas.map((h) => `<div class="hora-item"><input type="time" value="${h}" required /><button type="button" class="btn pequeno" data-tirar>Remover</button></div>`).join('')}
        </div>
        <button type="button" class="btn pequeno" id="lemMais">+ Adicionar hora</button>
      </div>
      <div>
        <p class="rotulo">Dias</p>
        <div class="dias-semana">
          ${NOMES_DIAS.map((n, i) => `<label class="dia-chip"><input type="checkbox" value="${i + 1}" ${d.dias.includes(i + 1) ? 'checked' : ''} /><span>${n}</span></label>`).join('')}
        </div>
      </div>
      <button class="btn primario" id="lemGravar">Gravar</button>
      <p class="erro" id="lemMsg"></p>
    </section>`;
}
function ligarDefinicoes() {
  $app.querySelectorAll('input[name=tema]').forEach((r) => { r.onchange = () => gravarTema(r.value); });
  const auto = document.getElementById('autoAtualizar');
  if (auto) auto.onchange = () => { gravarAutoAtualizar(auto.checked); estado.versaoAdiada = false; verificarVersao(); };
  const msgEm = document.getElementById('contaEmailMsg');
  document.getElementById('contaEmailGravar').onclick = async () => {
    const v = document.getElementById('contaEmail').value.trim();
    try {
      if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error('Email inválido.');
      await api.atualizarTrabalhador(estado.user.id, { email_contacto: v || null });
      estado.eu.email_contacto = v || null;
      msgEm.classList.add('ok'); msgEm.textContent = 'Email guardado.';
    } catch (e) { msgEm.classList.remove('ok'); msgEm.textContent = /email_contacto/.test(e.message) ? 'Esta opção ainda não está ativa (falta o 009_utilizadores.sql no Supabase).' : e.message; }
  };
  const msgP = document.getElementById('passMsg');
  document.getElementById('passGravar').onclick = async () => {
    const p1 = document.getElementById('pass1').value, p2 = document.getElementById('pass2').value;
    try {
      if (p1.length < 6) throw new Error('A palavra-passe tem de ter pelo menos 6 caracteres.');
      if (p1 !== p2) throw new Error('As duas palavras-passe não são iguais.');
      await api.mudarPalavraPasse(p1);
      document.getElementById('pass1').value = ''; document.getElementById('pass2').value = '';
      msgP.classList.add('ok'); msgP.textContent = 'Palavra-passe alterada.';
    } catch (e) { msgP.classList.remove('ok'); msgP.textContent = e.message; }
  };
  const horas = document.getElementById('lemHoras');
  const ligarRemover = () => horas.querySelectorAll('[data-tirar]').forEach((b) => { b.onclick = () => b.parentElement.remove(); });
  ligarRemover();
  document.getElementById('lemMais').onclick = () => {
    horas.insertAdjacentHTML('beforeend', '<div class="hora-item"><input type="time" value="08:00" required /><button type="button" class="btn pequeno" data-tirar>Remover</button></div>');
    ligarRemover();
  };
  document.getElementById('lemGravar').onclick = async () => {
    const msg = document.getElementById('lemMsg');
    const def = {
      ativo: document.getElementById('lemAtivo').checked,
      horas: [...new Set([...horas.querySelectorAll('input')].map((i) => i.value).filter(Boolean))].sort(),
      dias: [...document.querySelectorAll('.dias-semana input:checked')].map((i) => Number(i.value)),
    };
    try {
      if (def.ativo && !def.horas.length) throw new Error('Adicione pelo menos uma hora.');
      if (def.ativo && !def.dias.length) throw new Error('Escolha pelo menos um dia.');
      msg.classList.add('ok'); msg.textContent = await aplicar(def);
    } catch (e) { msg.classList.remove('ok'); msg.textContent = e.message; }
  };
}

// ---------- Administração de utilizadores ----------
function htmlAdmin() {
  const m = mes(estado.refMes);
  const horas = new Map();
  for (const r of estado.registosEquipa ?? []) horas.set(r.trabalhador_id, (horas.get(r.trabalhador_id) ?? 0) + minutos(r));
  const equipa = estado.equipa ?? [];
  const pendentes = equipa.filter((t) => t.pendente);
  const pedidos = pendentes.map((t) => `
    <div class="pedido" data-pedido="${t.id}">
      <div><strong>${esc(t.nome)}</strong><br><small>${esc(t.email ?? '')}</small></div>
      <div class="botoes-esq">
        <button class="btn pequeno perigo" data-recusar>Recusar</button>
        <button class="btn pequeno primario" data-aceitar>Aceitar</button>
      </div>
    </div>`).join('');
  const linhas = equipa.filter((t) => !t.pendente).map((t) => `
    <div class="utilizador ${t.ativo ? '' : 'inativo'}" data-trab="${t.id}">
      <div class="u-cab">
        <div><strong>${esc(t.nome)}</strong>${t.id === estado.user.id ? ' <small>(eu)</small>' : ''}<br>
          <small>${t.utilizador ? `👤 ${esc(t.utilizador)}` : esc(t.email ?? '')}${t.email_contacto ? ` · ✉️ ${esc(t.email_contacto)}` : ''}</small></div>
        <span class="u-horas">${duracao(horas.get(t.id) ?? 0)}</span>
      </div>
      <div class="u-campos">
        <select data-campo="papel">
          <option value="trabalhador" ${t.papel === 'trabalhador' ? 'selected' : ''}>Trabalhador</option>
          <option value="responsavel" ${t.papel === 'responsavel' ? 'selected' : ''}>Responsável</option>
        </select>
        <label class="check"><input type="checkbox" data-campo="ativo" ${t.ativo ? 'checked' : ''} ${t.id === estado.user.id ? 'disabled' : ''} /> Ativo</label>
        <label class="check"><input type="checkbox" data-campo="admin" ${t.admin ? 'checked' : ''} ${t.id === estado.user.id ? 'disabled' : ''} /> Admin</label>
        ${t.admin || t.papel === 'responsavel'
          ? '<span class="check desligado" title="Responsáveis e administradores têm sempre acesso">✓ Obras</span>'
          : `<label class="check"><input type="checkbox" data-campo="acesso_obras" ${t.acesso_obras ? 'checked' : ''} /> Acesso a Obras</label>`}
      </div>
      <div class="u-acoes">
        <button class="btn pequeno" data-renomear>Mudar nome</button>
        ${t.id !== estado.user.id ? '<button class="btn pequeno" data-repor>Nova palavra-passe</button>' : ''}
        ${t.id !== estado.user.id ? '<button class="btn pequeno perigo" data-apagar-u>Apagar</button>' : ''}
        <button class="btn pequeno" data-pdf>Exportar PDF</button>
        <button class="btn pequeno whatsapp" data-whats>WhatsApp</button>
      </div>
    </div>`).join('');
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    ${pendentes.length ? `
    <section class="cartao destaque">
      <h2>Pedidos de acesso (${pendentes.length})</h2>
      <p class="ajuda">Pessoas que criaram conta com email. Só entram na app depois de aceites.</p>
      ${pedidos}
    </section>` : ''}
    <section class="cartao">
      <div class="sec-cab"><h2>Contas</h2><button class="btn pequeno primario" id="admCriar">+ Criar conta</button></div>
      <p class="ajuda">Crie contas com nome de utilizador e palavra-passe (não é preciso email). Quem se inscrever sozinho com email aparece em "Pedidos de acesso".</p>
    </section>
    <section class="cartao">
      <div class="semana-cab">
        <button class="btn pequeno" id="admAnt" aria-label="Mês anterior">‹</button>
        <h2>Equipa · ${NOMES_MES[m.ini.getMonth()]} ${m.ini.getFullYear()}</h2>
        <button class="btn pequeno" id="admSeg" aria-label="Mês seguinte">›</button>
      </div>
      <p class="ajuda">Horas registadas por cada pessoa neste mês. Uma conta desativada deixa de entrar. Os trabalhadores só veem o Calendário (o seu ponto) e as Definições; ligue "Acesso a Obras" para verem também o Início e a aba Obras.</p>
    </section>
    <section class="lista-utilizadores">${linhas || '<p class="vazio">Sem utilizadores.</p>'}</section>
    <details class="cartao expansivel" id="secSons" ${estado.sonsAberto ? 'open' : ''}>
      <summary><h2>🔊 Sons</h2></summary>
      <p class="ajuda">Som ao carregar em "Guardar" (Registar dias) e em "Partilhar" (Partilhar no WhatsApp). Ligue ou desligue para cada pessoa.</p>
      <div class="tabela-sons">
        <span></span><strong>Registar dias</strong><strong>WhatsApp</strong>
        ${equipa.filter((t) => !t.pendente).map((t) => `
          <span class="ts-nome">${esc(t.nome)}</span>
          <label class="check"><input type="checkbox" data-som="som_registar" data-pessoa="${t.id}" ${t.som_registar !== false ? 'checked' : ''} aria-label="Som Registar dias para ${esc(t.nome)}" /></label>
          <label class="check"><input type="checkbox" data-som="som_whatsapp" data-pessoa="${t.id}" ${t.som_whatsapp !== false ? 'checked' : ''} aria-label="Som WhatsApp para ${esc(t.nome)}" /></label>`).join('')}
      </div>
      <div class="botoes-esq"><button type="button" class="btn pequeno" data-ouvir="registar">▶ Ouvir Registar</button><button type="button" class="btn pequeno" data-ouvir="whatsapp">▶ Ouvir WhatsApp</button></div>
    </details>`;
}
function dialogoCriarConta() {
  $dlg.innerHTML = `
    <form id="fcc">
      <h2>Criar conta</h2>
      <label>Nome<input name="nome" required placeholder="ex.: João Silva" /></label>
      <label>Nome de utilizador<input name="utilizador" required autocapitalize="none" spellcheck="false" pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,29}" placeholder="ex.: joao" /></label>
      <label>Palavra-passe<input name="pass" required minlength="6" autocomplete="new-password" /></label>
      <label>Papel<select name="papel"><option value="trabalhador">Trabalhador</option><option value="responsavel">Responsável</option></select></label>
      <p class="ajuda">Sem espaços nem acentos no nome de utilizador. Entregue o utilizador e a palavra-passe à pessoa; ela pode mudar a palavra-passe em Definições.</p>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes"><button type="button" class="btn" id="cancelar">Cancelar</button><button class="btn primario">Criar</button></div>
    </form>`;
  $dlg.showModal();
  const form = document.getElementById('fcc');
  form.nome.oninput = () => {
    if (form.utilizador.dataset.mexido) return;
    form.utilizador.value = form.nome.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().split(/\s+/)[0] ?? '';
  };
  form.utilizador.oninput = () => { form.utilizador.dataset.mexido = '1'; };
  document.getElementById('cancelar').onclick = () => $dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const erroEl = document.getElementById('erroDlg');
    try {
      erroEl.classList.add('ok'); erroEl.textContent = 'A criar…';
      await api.criarUtilizador({ nome: f.nome.trim(), utilizador: f.utilizador.trim().toLowerCase(), palavra_passe: f.pass, papel: f.papel });
      $dlg.close();
      await acao(async () => {});
      alert(`Conta criada.\nUtilizador: ${f.utilizador.trim().toLowerCase()}\nPalavra-passe: a que definiu.`);
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}
function ligarAdmin() {
  const mudarMes = (n) => { const r = estado.refMes; estado.refMes = new Date(r.getFullYear(), r.getMonth() + n, 1); acao(async () => {}); };
  document.getElementById('admAnt').onclick = () => mudarMes(-1);
  document.getElementById('admSeg').onclick = () => mudarMes(1);
  document.getElementById('admCriar').onclick = dialogoCriarConta;
  const secSons = document.getElementById('secSons');
  secSons.ontoggle = () => { estado.sonsAberto = secSons.open; };
  $app.querySelectorAll('[data-ouvir]').forEach((b) => { b.onclick = () => tocar(b.dataset.ouvir); });
  $app.querySelectorAll('[data-som]').forEach((inp) => {
    inp.onchange = () => acao(async () => {
      try { await api.atualizarTrabalhador(inp.dataset.pessoa, { [inp.dataset.som]: inp.checked }); }
      catch (e) { throw /som_/.test(e.message) ? new Error('Os sons ainda não estão ativos na base de dados (falta o SQL 014).') : e; }
    });
  });
  $app.querySelectorAll('[data-pedido]').forEach((el) => {
    const t = estado.equipa.find((x) => x.id === el.dataset.pedido);
    el.querySelector('[data-aceitar]').onclick = () => acao(() => api.atualizarTrabalhador(t.id, { ativo: true, pendente: false }));
    el.querySelector('[data-recusar]').onclick = () => {
      if (confirm(`Recusar o acesso de ${t.nome}? A conta fica desativada (pode ativá-la mais tarde na lista).`)) {
        acao(() => api.atualizarTrabalhador(t.id, { ativo: false, pendente: false }));
      }
    };
  });
  $app.querySelectorAll('[data-trab]').forEach((el) => {
    const t = estado.equipa.find((x) => x.id === el.dataset.trab);
    el.querySelectorAll('[data-campo]').forEach((inp) => {
      inp.onchange = () => {
        const campo = inp.dataset.campo;
        const valor = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (campo === 'ativo' && !valor && !confirm(`Desativar ${t.nome}? Deixa de conseguir entrar na app.`)) { inp.checked = true; return; }
        if (campo === 'admin' && valor && !confirm(`Dar acesso de administrador a ${t.nome}?`)) { inp.checked = false; return; }
        acao(() => api.atualizarTrabalhador(t.id, { [campo]: valor }));
      };
    });
    el.querySelector('[data-renomear]').onclick = () => {
      const nome = prompt('Novo nome:', t.nome);
      if (nome && nome.trim() && nome.trim() !== t.nome) {
        acao(async () => {
          await api.atualizarTrabalhador(t.id, { nome: nome.trim() });
          if (t.id === estado.user.id) estado.eu.nome = nome.trim();
        });
      }
    };
    const apagarU = el.querySelector('[data-apagar-u]');
    if (apagarU) {
      apagarU.onclick = () => {
        const h = duracao(estado.registosEquipa?.filter((r) => r.trabalhador_id === t.id).reduce((s, r) => s + minutos(r), 0) ?? 0);
        if (!confirm(`Apagar a conta de ${t.nome} de vez?

• A pessoa deixa de poder entrar.
• Os registos de ponto dela são APAGADOS (${h} só neste mês), incluindo as folhas de meses anteriores.
• O que criou nas obras (material, fases, diário, ficheiros) fica.

Não dá para desfazer. Se só quer impedir a entrada e guardar o histórico, desmarque "Ativo" em vez de apagar.`)) return;
        const nome = prompt(`Para confirmar, escreva o nome: ${t.nome}`);
        if (nome === null) return;
        if (nome.trim().toLowerCase() !== t.nome.trim().toLowerCase()) { alert('O nome não corresponde. Nada foi apagado.'); return; }
        acao(() => api.apagarUtilizador(t.id));
      };
    }
    const repor = el.querySelector('[data-repor]');
    if (repor) {
      repor.onclick = async () => {
        const pass = prompt(`Nova palavra-passe para ${t.nome} (mínimo 6 caracteres):`);
        if (!pass) return;
        if (pass.length < 6) { alert('A palavra-passe tem de ter pelo menos 6 caracteres.'); return; }
        try { await api.reporPalavraPasse(t.id, pass); alert(`Palavra-passe de ${t.nome} alterada.`); } catch (e) { alert(e.message); }
      };
    }
    el.querySelector('[data-pdf]').onclick = () => dialogoPdf('descarregar', { id: t.id, nome: t.nome });
    el.querySelector('[data-whats]').onclick = () => dialogoPdf('partilhar', { id: t.id, nome: t.nome });
  });
}

// ---------- Folha de ponto da equipa (gestores) ----------
function dialogoEquipa(modo, soObra = null, periodo = semana(new Date())) {
  const { ini, fim } = periodo;
  const de = chaveDia(ini), ate = chaveDia(new Date(fim - 1));
  $dlg.innerHTML = `
    <form id="fe">
      <h2>Folha da equipa · ${modo === 'partilhar' ? 'WhatsApp' : 'PDF'}</h2>
      <p class="ajuda">Sai um PDF por obra e por semana, com o extrato de cada trabalhador que lá registou horas.</p>
      <div class="horario">
        <label>De<input type="date" name="de" required value="${de}" /></label>
        <label>Até<input type="date" name="ate" required value="${ate}" /></label>
      </div>
      <div id="listaObras" class="lista-obras"><p class="vazio">A carregar…</p></div>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn ${modo === 'partilhar' ? 'whatsapp' : 'primario'}" id="ok">${modo === 'partilhar' ? 'Partilhar' : 'Exportar'}</button>
      </div>
    </form>`;
  $dlg.showModal();
  const modPdf = import('./pdf.js');
  const form = document.getElementById('fe');
  let grupos = new Map();
  let nomes = new Map();
  const carregar = async () => {
    const f = Object.fromEntries(new FormData(form));
    const lista = document.getElementById('listaObras');
    if (!f.de || !f.ate || f.ate < f.de) { lista.innerHTML = ''; grupos = new Map(); return; }
    const a = new Date(`${f.de}T00:00`), b = new Date(`${f.ate}T00:00`); b.setDate(b.getDate() + 1);
    const [regs, equipa] = await Promise.all([api.registosTodos(a, b), api.trabalhadores()]);
    nomes = new Map(equipa.map((t) => [t.id, t.nome]));
    grupos = new Map();
    for (const r of regs) { if (!grupos.has(r.obra_id)) grupos.set(r.obra_id, []); grupos.get(r.obra_id).push(r); }
    lista.innerHTML = grupos.size ? [...grupos].map(([o, rs]) => {
      const n = new Set(rs.map((r) => r.trabalhador_id)).size;
      return `<label class="check"><input type="checkbox" name="obra" value="${o}" ${!soObra || soObra === o ? 'checked' : ''} />
        <span>${esc(nomeObra(o))}<br><small>${n} trabalhador(es)</small></span><strong>${duracao(rs.reduce((s, r) => s + minutos(r), 0))}</strong></label>`;
    }).join('') : '<p class="vazio">Sem registos neste período.</p>';
  };
  form.querySelectorAll('input[type=date]').forEach((i) => { i.onchange = carregar; });
  carregar().catch((e) => { document.getElementById('erroDlg').textContent = e.message; });
  document.getElementById('cancelar').onclick = () => $dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const de = fd.get('de'), ate = fd.get('ate');
    const escolhidas = fd.getAll('obra');
    const erroEl = document.getElementById('erroDlg');
    try {
      if (!escolhidas.length) throw new Error('Não há obras com registos para exportar.');
      const { gerarPdfEquipa, nomeFicheiro } = await modPdf;
      // Um PDF por obra e por semana (só semanas com registos)
      const ficheiros = escolhidas.flatMap((o) => semanasEntre(de, ate).map((sem) => {
        const porTrab = new Map();
        for (const r of naSemana(grupos.get(o), sem)) { if (!porTrab.has(r.trabalhador_id)) porTrab.set(r.trabalhador_id, []); porTrab.get(r.trabalhador_id).push(r); }
        if (!porTrab.size) return null;
        const trabalhadores = [...porTrab].map(([t, registos]) => ({ nome: nomes.get(t) ?? '(sem nome)', registos }))
          .sort((x, y) => x.nome.localeCompare(y.nome));
        return { nome: nomeFicheiro(nomeObra(o), 'equipa', sem.de, sem.ate), doc: gerarPdfEquipa({ obra: nomeObra(o), de: sem.de, ate: sem.ate, trabalhadores }) };
      })).filter(Boolean);
      const texto = `Folha de ponto da equipa, ${de.split('-').reverse().join('/')} a ${ate.split('-').reverse().join('/')}`;
      const aviso = modo === 'partilhar' ? await partilhar(ficheiros, texto) : await descarregar(ficheiros);
      if (aviso) { erroEl.classList.add('ok'); erroEl.textContent = aviso; } else $dlg.close();
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}

// ---------- Obras ----------
function htmlObras() {
  return estado.obraSel && estado.obras.some((o) => o.id === estado.obraSel) ? htmlPainelObra() : htmlListaObras();
}
function ligarObras() {
  return estado.obraSel && estado.obras.some((o) => o.id === estado.obraSel) ? ligarPainelObra() : ligarListaObras();
}
const nomeTrab = (id) => (estado.equipa ?? []).find((t) => t.id === id)?.nome ?? '(sem nome)';
function cabMesObras() {
  const m = mes(estado.obraRef);
  return `
    <div class="semana-cab">
      <button class="btn pequeno" id="obMesAnt" aria-label="Mês anterior">‹</button>
      <h2>${NOMES_MES[m.ini.getMonth()]} ${m.ini.getFullYear()}</h2>
      <button class="btn pequeno" id="obMesSeg" aria-label="Mês seguinte">›</button>
    </div>`;
}
function ligarMesObras() {
  const mudar = (n) => { const r = estado.obraRef; estado.obraRef = new Date(r.getFullYear(), r.getMonth() + n, 1); acao(async () => {}); };
  document.getElementById('obMesAnt').onclick = () => mudar(-1);
  document.getElementById('obMesSeg').onclick = () => mudar(1);
}

// Lista de obras: escolher em que obra trabalhar
function htmlListaObras() {
  const regs = estado.regsObras ?? [];
  const cartoes = estado.obras.filter((o) => o.ativa).map((o) => {
    const ro = regs.filter((r) => r.obra_id === o.id);
    const min = ro.reduce((s, r) => s + minutos(r), 0);
    const pessoas = new Set(ro.map((r) => r.trabalhador_id)).size;
    const ultimo = ro.reduce((u, r) => (!u || new Date(r.entrada) > new Date(u.entrada) ? r : u), null);
    return `
      <button class="cartao-obra" data-abrir="${o.id}">
        <span class="co-faixa" style="background:${corObra(o.id)}"></span>
        <span class="co-nome">${esc(o.nome)}</span>
        <span class="co-dados"><strong>${duracao(min)}</strong>${gestor() ? ` · ${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}` : ' (as minhas horas)'}</span>
        <span class="co-ult">${ultimo ? `Último registo: ${dataLonga(ultimo.entrada).replace(/ \d{4}$/, '')}` : 'Sem registos neste mês'}</span>
      </button>`;
  }).join('');
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <section class="cartao">
      ${cabMesObras()}
      <p class="ajuda">Escolha a obra em que quer trabalhar.</p>
    </section>
    <section class="grelha-obras">${cartoes || '<p class="vazio">Ainda não há obras.</p>'}</section>
    ${gestor() ? `<section class="cartao">
      <form id="fo" class="linha-form">
        <input name="nome" placeholder="Nome da obra nova" required />
        <button class="btn primario">Adicionar</button>
      </form>
    </section>
    <section class="cartao">
      <h2>Folha de ponto da equipa</h2>
      <p class="ajuda">Um PDF por obra com o extrato de cada trabalhador.</p>
      <div class="exportar">
        <button class="btn" data-equipa="descarregar">Exportar PDF</button>
        <button class="btn whatsapp" data-equipa="partilhar">Partilhar no WhatsApp</button>
      </div>
    </section>` : ''}`;
}
function ligarListaObras() {
  ligarMesObras();
  $app.querySelectorAll('[data-abrir]').forEach((b) => { b.onclick = () => { estado.obraSel = b.dataset.abrir; estado.mat = null; estado.fichAberto = false; estado.secAbertas = {}; acao(async () => {}); window.scrollTo(0, 0); }; });
  $app.querySelectorAll('[data-equipa]').forEach((b) => { b.onclick = () => dialogoEquipa(b.dataset.equipa); });
  const fo = document.getElementById('fo');
  if (fo) fo.onsubmit = (ev) => {
    ev.preventDefault();
    const nome = new FormData(ev.target).get('nome').trim();
    acao(() => api.novaObra(nome));
  };
}

// ---------- Fases de obra (partilhado: todos veem e editam) ----------
const ESTADOS = {
  por_iniciar: { rot: 'Por iniciar', ic: '○' },
  em_curso: { rot: 'Em curso', ic: '●' },
  concluida: { rot: 'Concluída', ic: '✓' },
};
const dataCurtaPt = (k) => (k ? k.split('-').reverse().join('/') : '');
function atrasada(f) {
  return f.estado !== 'concluida' && f.fim_previsto && f.fim_previsto < chaveDia(new Date());
}
function htmlFases(o) {
  if (!estado.mat) return '';
  const { fases, fotos } = estado.mat;
  const geral = fases.length ? Math.round(fases.reduce((s, f) => s + f.percentagem, 0) / fases.length) : 0;
  const nAtraso = fases.filter(atrasada).length;
  const nConc = fases.filter((f) => f.estado === 'concluida').length;
  const linhas = fases.map((f) => {
    const nf = fotos.filter((x) => x.fase_id === f.id).length;
    const e = ESTADOS[f.estado];
    return `
      <button class="fase" data-fase="${f.id}">
        <span class="fase-cab"><strong>${esc(f.nome)}</strong><span class="estado-fase ${f.estado}">${e.ic} ${e.rot}</span></span>
        <span class="bo-trilho"><span class="bo-fill" style="display:block;min-width:0;width:${f.percentagem}%;background:var(--serie)"></span></span>
        <span class="fase-info"><span>${f.percentagem}%</span>
          ${f.fim_previsto ? `<span>Fim previsto ${dataCurtaPt(f.fim_previsto)}</span>` : ''}
          ${atrasada(f) ? '<span class="atraso">⚠ Atrasada</span>' : ''}
          ${nf ? `<span>📷 ${nf}</span>` : ''}</span>
      </button>`;
  }).join('');
  return `
    <details class="cartao expansivel">
      <summary><h2>Fases de obra</h2><span class="resumo-exp">${fases.length ? `${geral}%` : ''}</span></summary>
      ${fases.length ? `
        <div class="geral">
          <div class="bo-trilho grande"><div class="bo-fill" style="width:${geral}%;background:var(--serie)"></div></div>
          <p class="ajuda">${nConc} de ${fases.length} fases concluídas${nAtraso ? ` · <span class="atraso">⚠ ${nAtraso} atrasada(s)</span>` : ''}</p>
        </div>${linhas}` : `
        <p class="vazio">Ainda não há fases nesta obra. Crie a primeira com "+ Fase".</p>`}
      <button class="btn primario" id="faseNova">+ Fase</button>
      <p class="ajuda">Fases partilhadas: todos veem e podem editar.</p>
    </details>`;
}
function ligarFases(o) {
  const nova = document.getElementById('faseNova');
  if (!nova) return;
  const proxOrdem = () => Math.max(0, ...estado.mat.fases.map((f) => f.ordem)) + 1;
  nova.onclick = () => {
    const nome = prompt('Nome da nova fase:');
    if (nome && nome.trim()) acao(() => api.novasFases([{ obra_id: o.id, nome: nome.trim(), ordem: proxOrdem() }]));
  };
  $app.querySelectorAll('[data-fase]').forEach((b) => {
    b.onclick = () => dialogoFase(o, estado.mat.fases.find((f) => f.id === b.dataset.fase));
  });
}
async function dialogoFase(o, f) {
  const fotos = estado.mat.fotos.filter((x) => x.fase_id === f.id);
  const lista = estado.mat.fases;
  const idx = lista.findIndex((x) => x.id === f.id);
  $dlg.innerHTML = `
    <form id="ff">
      <h2>${esc(f.nome)}</h2>
      <label>Estado<select name="estado">${Object.entries(ESTADOS).map(([k, e]) => `<option value="${k}" ${k === f.estado ? 'selected' : ''}>${e.ic} ${e.rot}</option>`).join('')}</select></label>
      <label>Concluído: <strong id="pctVal">${f.percentagem}%</strong><input type="range" name="percentagem" min="0" max="100" step="5" value="${f.percentagem}" /></label>
      <div class="horario">
        <label>Início previsto<input type="date" name="inicio_previsto" value="${f.inicio_previsto ?? ''}" /></label>
        <label>Fim previsto<input type="date" name="fim_previsto" value="${f.fim_previsto ?? ''}" /></label>
        <label>Início real<input type="date" name="inicio_real" value="${f.inicio_real ?? ''}" /></label>
        <label>Fim real<input type="date" name="fim_real" value="${f.fim_real ?? ''}" /></label>
      </div>
      <label>Notas<textarea name="notas" rows="2">${esc(f.notas ?? '')}</textarea></label>
      <div>
        <p class="rotulo">Fotos (${fotos.length})</p>
        <div class="fotos" id="fotosFase">${fotos.map((x) => `<button type="button" class="foto" data-foto="${x.id}"><span class="foto-load"></span></button>`).join('')}</div>
        <label class="btn btn-foto">📷 Adicionar fotos<input type="file" accept="image/*" multiple id="novaFoto" hidden /></label>
      </div>
      <p class="ajuda">${f.alterado_por ? `Última alteração: ${esc(nomeTrab(f.alterado_por))}` : `Criada por ${esc(nomeTrab(f.criado_por))}`}</p>
      <p class="erro" id="erroDlg"></p>
      <details><summary>Mais opções</summary>
        <div class="botoes-esq">
          <button type="button" class="btn pequeno" id="faseSobe" ${idx <= 0 ? 'disabled' : ''}>↑ Subir</button>
          <button type="button" class="btn pequeno" id="faseDesce" ${idx >= lista.length - 1 ? 'disabled' : ''}>↓ Descer</button>
          <button type="button" class="btn pequeno" id="faseNome">Mudar nome</button>
          <button type="button" class="btn pequeno perigo" id="faseApagar">Apagar fase</button>
        </div>
      </details>
      <div class="botoes"><button type="button" class="btn" id="cancelar">Fechar</button><button class="btn primario">Guardar</button></div>
    </form>`;
  $dlg.showModal();
  const form = document.getElementById('ff');
  const erroEl = document.getElementById('erroDlg');
  const pct = form.percentagem, est = form.estado;
  pct.oninput = () => {
    document.getElementById('pctVal').textContent = `${pct.value}%`;
    if (pct.value === '100') est.value = 'concluida'; else if (pct.value > 0 && est.value === 'por_iniciar') est.value = 'em_curso';
  };
  est.onchange = () => { if (est.value === 'concluida') { pct.value = 100; pct.oninput(); } };
  document.getElementById('cancelar').onclick = () => $dlg.close();
  // Fotos: links temporários (válidos 1 hora)
  api.urlsFotos(fotos).then((urls) => {
    $dlg.querySelectorAll('[data-foto]').forEach((b) => {
      const url = urls[b.dataset.foto];
      if (url) b.innerHTML = `<img src="${url}" alt="" loading="lazy" />`;
      b.onclick = () => verFoto(fotos.find((x) => x.id === b.dataset.foto), url);
    });
  }).catch((e) => { erroEl.textContent = e.message; });
  document.getElementById('novaFoto').onchange = async (ev) => {
    const ficheiros = [...ev.target.files];
    if (!ficheiros.length) return;
    erroEl.classList.add('ok'); erroEl.textContent = `A enviar ${ficheiros.length} foto(s)…`;
    try {
      for (const fich of ficheiros) {
        const blob = await comprimir(fich, MODO_DEMO ? 800 : 1600, MODO_DEMO ? 0.6 : 0.8);
        await api.enviarFoto(f, blob);
      }
      estado.mat.fotos = await api.fotos(o.id);
      dialogoFase(o, f);
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
  const trocar = (d) => acao(async () => {
    const outra = lista[idx + d];
    await api.editarFase(f.id, { ordem: outra.ordem });
    await api.editarFase(outra.id, { ordem: f.ordem === outra.ordem ? f.ordem + d : f.ordem });
  }).then(() => $dlg.close());
  document.getElementById('faseSobe').onclick = () => trocar(-1);
  document.getElementById('faseDesce').onclick = () => trocar(1);
  document.getElementById('faseNome').onclick = () => {
    const nome = prompt('Novo nome da fase:', f.nome);
    if (nome && nome.trim()) { $dlg.close(); acao(() => api.editarFase(f.id, { nome: nome.trim() })); }
  };
  document.getElementById('faseApagar').onclick = () => {
    if (confirm(`Apagar a fase "${f.nome}" e as suas fotos?`)) { $dlg.close(); acao(() => api.apagarFase(f.id)); }
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const campos = {
      estado: d.estado, percentagem: Number(d.percentagem), notas: d.notas.trim() || null,
      inicio_previsto: d.inicio_previsto || null, fim_previsto: d.fim_previsto || null,
      inicio_real: d.inicio_real || null, fim_real: d.fim_real || null,
    };
    // Preencher datas reais automaticamente quando muda o estado
    const hoje = chaveDia(new Date());
    if (campos.estado !== 'por_iniciar' && !campos.inicio_real) campos.inicio_real = hoje;
    if (campos.estado === 'concluida' && !campos.fim_real) campos.fim_real = hoje;
    try {
      if (campos.fim_previsto && campos.inicio_previsto && campos.fim_previsto < campos.inicio_previsto) throw new Error('O fim previsto é antes do início previsto.');
      await api.editarFase(f.id, campos);
      $dlg.close(); acao(async () => {});
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}
function verFoto(foto, url) {
  const v = document.createElement('dialog');
  v.className = 'ver-foto';
  v.innerHTML = `<img src="${url}" alt="" /><p>${esc(nomeTrab(foto.criado_por))} · ${dataLonga(foto.criado_em)}</p>
    <div class="botoes"><button class="btn perigo" id="apagarFoto">Apagar foto</button><button class="btn" id="fecharFoto">Fechar</button></div>`;
  document.body.appendChild(v);
  v.showModal();
  const fechar = () => { v.close(); v.remove(); };
  v.querySelector('#fecharFoto').onclick = fechar;
  v.querySelector('#apagarFoto').onclick = async () => {
    if (!confirm('Apagar esta foto?')) return;
    await api.apagarFoto(foto);
    fechar();
    estado.mat.fotos = estado.mat.fotos.filter((x) => x.id !== foto.id);
    const o = estado.obras.find((x) => x.id === foto.obra_id);
    dialogoFase(o, estado.mat.fases.find((x) => x.id === foto.fase_id));
  };
}

// ---------- Ficheiros da obra (partilhado: todos veem, enviam e apagam) ----------
const ePdf = (f) => f.tipo === 'application/pdf' || /\.pdf$/i.test(f.nome);
const eImagem = (f) => (f.tipo ?? '').startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(f.nome);
function iconeFich(f) {
  if (ePdf(f)) return '📕';
  if (eImagem(f)) return '🖼️';
  if (/\.(xlsx?|ods|csv)$/i.test(f.nome)) return '📊';
  if (/\.(docx?|odt|txt)$/i.test(f.nome)) return '📝';
  if (/\.(dwg|dxf)$/i.test(f.nome)) return '📐';
  return '📄';
}
function tamanhoFich(b) {
  if (!b) return '';
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} MB`;
}
function htmlFicheiros(o) {
  if (!estado.mat) return '';
  const lista = estado.mat.ficheiros;
  if (lista === null) {
    return `<details class="cartao expansivel"><summary><h2>Ficheiros da obra</h2></summary>
      <p class="vazio">Os ficheiros ainda não estão ativos. O administrador tem de correr o ficheiro 007_ficheiros.sql no Supabase.</p></details>`;
  }
  const linhas = lista.map((f) => `
    <button class="ficheiro" data-fich="${f.id}">
      <span class="fich-ic">${iconeFich(f)}</span>
      <span class="fich-txt"><strong>${esc(f.nome)}</strong>
        <span class="ajuda">${dataCurtaPt(chaveDia(f.criado_em))} · ${esc(nomeTrab(f.criado_por))}${f.tamanho ? ` · ${tamanhoFich(f.tamanho)}` : ''}</span></span>
      <span class="fich-abrir">${ePdf(f) || eImagem(f) ? 'Abrir' : '›'}</span>
    </button>`).join('');
  return `
    <details class="cartao expansivel" id="secFicheiros" ${estado.fichAberto ? 'open' : ''}>
      <summary><h2>Ficheiros da obra</h2><span class="resumo-exp">${lista.length || ''}</span></summary>
      ${lista.length ? `<div class="ficheiros">${linhas}</div>` : '<p class="vazio">Ainda não há ficheiros nesta obra. Adicione plantas, orçamentos, licenças… (PDF abre dentro da app).</p>'}
      <p class="erro" id="erroFich"></p>
      <label class="btn primario btn-foto">+ Adicionar ficheiros<input type="file" multiple id="novoFich" hidden /></label>
      <p class="ajuda">Ficheiros partilhados: todos veem e podem adicionar ou apagar. Máximo 50 MB por ficheiro.</p>
    </details>`;
}
function ligarFicheiros(o) {
  const sec = document.getElementById('secFicheiros');
  if (!sec) return;
  sec.ontoggle = () => { estado.fichAberto = sec.open; };
  $app.querySelectorAll('[data-fich]').forEach((b) => {
    b.onclick = () => abrirFicheiro(estado.mat.ficheiros.find((f) => f.id === b.dataset.fich));
  });
  const erroEl = document.getElementById('erroFich');
  document.getElementById('novoFich').onchange = async (ev) => {
    const lista = [...ev.target.files];
    if (!lista.length) return;
    erroEl.classList.add('ok');
    try {
      for (const [i, fich] of lista.entries()) {
        erroEl.textContent = `A enviar ${i + 1} de ${lista.length}: ${fich.name}…`;
        await api.enviarFicheiro(o.id, fich);
      }
      estado.fichAberto = true;
      acao(async () => {});
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}
async function abrirFicheiro(f) {
  const v = document.createElement('dialog');
  v.className = 'visor';
  const podeZoom = ePdf(f);
  v.innerHTML = `
    <div class="visor-cab">
      <button class="btn pequeno" id="vFechar">‹ Fechar</button>
      <strong class="visor-nome">${esc(f.nome)}</strong>
      ${podeZoom ? '<button class="btn pequeno" id="vMenos" aria-label="Diminuir">−</button><button class="btn pequeno" id="vMais" aria-label="Aumentar">+</button>' : ''}
    </div>
    <div class="visor-corpo" id="vCorpo"><p class="vazio">A abrir…</p></div>
    <div class="visor-pe">
      <button class="btn whatsapp" id="vPartilhar">Partilhar</button>
      <button class="btn" id="vGuardar">Guardar</button>
      <button class="btn" id="vNome">Renomear</button>
      <button class="btn perigo" id="vApagar">Apagar</button>
    </div>
    <p class="erro" id="vErro"></p>`;
  document.body.appendChild(v);
  v.showModal();
  const corpo = v.querySelector('#vCorpo');
  const erroEl = v.querySelector('#vErro');
  let visor = null, blob = null;
  const fechar = () => { visor?.fechar(); v.close(); v.remove(); };
  v.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  v.querySelector('#vFechar').onclick = fechar;
  const obterBlob = async () => (blob ??= await api.conteudoFicheiro(f));
  const comErro = (fn) => async () => {
    erroEl.textContent = '';
    try { const m = await fn(); if (m) { erroEl.classList.add('ok'); erroEl.textContent = m; } } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
  v.querySelector('#vPartilhar').onclick = comErro(async () => partilhar([{ nome: f.nome, blob: await obterBlob() }], f.nome));
  v.querySelector('#vGuardar').onclick = comErro(async () => descarregar([{ nome: f.nome, blob: await obterBlob() }], f.nome));
  v.querySelector('#vNome').onclick = () => {
    const ext = f.nome.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? '';
    let nome = prompt('Novo nome do ficheiro:', f.nome);
    if (!nome || !nome.trim() || nome.trim() === f.nome) return;
    nome = nome.trim();
    if (ext && !nome.toLowerCase().endsWith(ext.toLowerCase())) nome += ext;
    fechar(); acao(() => api.renomearFicheiro(f.id, nome));
  };
  v.querySelector('#vApagar').onclick = () => {
    if (confirm(`Apagar "${f.nome}"? Deixa de estar disponível para todos.`)) { fechar(); acao(() => api.apagarFicheiro(f)); }
  };
  try {
    const b = await obterBlob();
    if (!v.open) return;
    if (ePdf(f)) {
      const { mostrarPdf } = await import('./visor.js');
      corpo.innerHTML = '';
      corpo.classList.add('pdf');
      visor = await mostrarPdf(b, corpo);
      v.querySelector('#vMenos').onclick = () => visor.zoom(1 / 1.25);
      v.querySelector('#vMais').onclick = () => visor.zoom(1.25);
    } else if (eImagem(f)) {
      const url = URL.createObjectURL(b);
      corpo.innerHTML = `<img src="${url}" alt="" />`;
    } else {
      corpo.innerHTML = `<p class="vazio">${iconeFich(f)} Este tipo de ficheiro não abre dentro da app.<br />Use "Guardar" ou "Partilhar" para o abrir noutra aplicação.</p>`;
    }
  } catch (e) {
    corpo.innerHTML = `<p class="erro">Não foi possível abrir o ficheiro: ${esc(e.message)}</p>`;
  }
}

// ---------- Diário de obra (partilhado) ----------
const secAberta = (id) => (estado.secAbertas?.[id] ? 'open' : '');
const PRIORIDADES = {
  alta: { rot: 'Alta', cls: 'mau', ic: '🔴' },
  media: { rot: 'Média', cls: 'aviso', ic: '🟠' },
  baixa: { rot: 'Baixa', cls: 'info', ic: '🔵' },
};
function htmlDiario(o) {
  if (!estado.mat) return '';
  const lista = estado.mat.diario;
  if (lista === null) {
    return `<details class="cartao expansivel" data-sec="diario" ${secAberta('diario')}><summary><h2>Diário de obra</h2></summary>
      <p class="vazio">O diário ainda não está ativo. O administrador tem de correr o ficheiro 011_diario.sql no Supabase.</p></details>`;
  }
  const filtro = estado.filtroDiario ?? 'todas';
  const visiveis = lista.filter((t) => filtro === 'todas' || (filtro === 'abertos' ? !t.resolvido : t.prioridade === filtro));
  const dias = new Map();
  for (const t of visiveis) { if (!dias.has(t.data)) dias.set(t.data, []); dias.get(t.data).push(t); }
  const ordem = { alta: 0, media: 1, baixa: 2 };
  const blocos = [...dias].map(([d, ts]) => `
    <div class="diario-dia">
      <p class="diario-data">${dataLonga(new Date(`${d}T12:00`))}</p>
      ${ts.sort((a, b) => a.resolvido - b.resolvido || ordem[a.prioridade] - ordem[b.prioridade]).map((t) => `
        <details class="topico ${t.resolvido ? 'resolvido' : ''}">
          <summary>
            <span class="tag prio ${PRIORIDADES[t.prioridade].cls}">${PRIORIDADES[t.prioridade].rot}</span>
            <span class="topico-txt">${esc(t.texto.split('\n')[0])}</span>
            ${t.resolvido ? '<span class="topico-ok" aria-label="Resolvido">✓</span>' : ''}
          </summary>
          <div class="topico-corpo">
            <p class="topico-texto">${esc(t.texto)}</p>
            <small>${t.porEnviar ? '⏳ Por enviar · ' : ''}${t.resolvido ? '✓ Resolvido · ' : ''}${esc(nomeTrab(t.criado_por))}${(() => { const n = (estado.mat.fotosDiario ?? []).filter((f) => f.topico_id === t.id).length; return n ? ` · 📷 ${n}` : ''; })()}</small>
            <button class="btn pequeno" data-topico="${t.id}">Abrir / editar</button>
          </div>
        </details>`).join('')}
    </div>`).join('');
  const nAlta = lista.filter((t) => t.prioridade === 'alta' && !t.resolvido).length;
  const filtros = [['todas', 'Todos'], ['abertos', 'Por resolver'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']];
  return `
    <details class="cartao expansivel" data-sec="diario" ${secAberta('diario')}>
      <summary><h2>Diário de obra</h2><span class="resumo-exp">${nAlta ? `<span class="tag mau">${nAlta} alta</span>` : lista.length || ''}</span></summary>
      <button class="btn primario" id="diarioNovo">+ Tópico</button>
      ${lista.length ? `<div class="filtros-diario">${filtros.map(([v, r]) => `<button class="chip ${filtro === v ? 'sel' : ''}" data-filtro="${v}">${r}</button>`).join('')}</div>` : ''}
      ${blocos || `<p class="vazio">${lista.length ? 'Nenhum tópico com este filtro.' : 'Ainda não há tópicos. Aponte o que aconteceu em cada dia e dê-lhe uma prioridade.'}</p>`}
      <p class="ajuda">Diário partilhado: quem tem acesso à obra vê e pode editar.</p>
    </details>`;
}
function ligarDiario(o) {
  const novo = document.getElementById('diarioNovo');
  if (!novo) return;
  novo.onclick = () => dialogoTopico(o);
  $app.querySelectorAll('[data-topico]').forEach((b) => { b.onclick = () => dialogoTopico(o, estado.mat.diario.find((t) => t.id === b.dataset.topico)); });
  $app.querySelectorAll('[data-filtro]').forEach((b) => { b.onclick = () => { estado.filtroDiario = b.dataset.filtro; estado.secAbertas = { ...estado.secAbertas, diario: true }; desenhar(); }; });
}
function dialogoTopico(o, t = null) {
  const prio = t?.prioridade ?? 'media';
  const fotosT = t ? (estado.mat.fotosDiario ?? []).filter((f) => f.topico_id === t.id) : [];
  let pendentes = []; // fotos escolhidas num tópico novo (enviadas depois de gravar)
  $dlg.innerHTML = `
    <form id="fdi">
      <h2>${t ? 'Tópico do diário' : 'Novo tópico'} · ${esc(o.nome)}</h2>
      <label>Dia<input type="date" name="data" required value="${t?.data ?? chaveDia(new Date())}" /></label>
      <label>Tópico<textarea name="texto" rows="3" required placeholder="ex.: Chegou o betão para a laje; falta confirmar a grua para quinta">${esc(t?.texto ?? '')}</textarea></label>
      <div><p class="rotulo">Prioridade</p>
        <div class="escolha-tema prio-escolha">${Object.entries(PRIORIDADES).map(([k, p]) => `
          <label><input type="radio" name="prioridade" value="${k}" ${k === prio ? 'checked' : ''} /><span class="p-${k}">${p.ic} ${p.rot}</span></label>`).join('')}</div>
      </div>
      ${estado.mat.fotosDiario === null ? '' : `<div>
        <p class="rotulo">Fotos${t ? ` (${fotosT.length})` : ''}</p>
        ${t ? `<div class="fotos" id="fotosTop">${fotosT.map((x) => `<button type="button" class="foto" data-fotod="${x.id}"><span class="foto-load"></span></button>`).join('')}</div>` : '<p class="ajuda" id="fotosEscolhidas"></p>'}
        <label class="btn btn-foto">📷 Adicionar fotos<input type="file" accept="image/*" multiple id="novaFotoTop" hidden /></label>
      </div>`}
      ${t ? `<label class="check"><input type="checkbox" name="resolvido" ${t.resolvido ? 'checked' : ''} /> Resolvido</label>
        <p class="ajuda">Criado por ${esc(nomeTrab(t.criado_por))}${t.alterado_por ? ` · alterado por ${esc(nomeTrab(t.alterado_por))}` : ''}</p>` : ''}
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        ${t ? '<button type="button" class="btn perigo" id="apagarTop">Apagar</button>' : ''}
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primario">Guardar</button>
      </div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  const ap = document.getElementById('apagarTop');
  if (ap) ap.onclick = () => { if (confirm('Apagar este tópico do diário e as suas fotos?')) { $dlg.close(); acao(() => api.apagarTopico(t.id)); } };
  const erroEl = document.getElementById('erroDlg');
  const enviarFotos = async (top, lista) => {
    for (const fich of lista) {
      const blob = await comprimir(fich, MODO_DEMO ? 800 : 1600, MODO_DEMO ? 0.6 : 0.8);
      await api.enviarFotoDiario(top, blob);
    }
  };
  if (t && fotosT.length) {
    api.urlsFotos(fotosT).then((urls) => {
      $dlg.querySelectorAll('[data-fotod]').forEach((b) => {
        const url = urls[b.dataset.fotod];
        if (url) b.innerHTML = `<img src="${url}" alt="" loading="lazy" />`;
        b.onclick = () => verFotoDiario(o, t, fotosT.find((x) => x.id === b.dataset.fotod), url);
      });
    }).catch((e) => { erroEl.textContent = e.message; });
  }
  const inFoto = document.getElementById('novaFotoTop');
  if (inFoto) {
    inFoto.onchange = async (ev) => {
      const lista = [...ev.target.files];
      if (!lista.length) return;
      if (!t) { pendentes = lista; document.getElementById('fotosEscolhidas').textContent = `${lista.length} foto(s) escolhida(s): são enviadas ao guardar.`; return; }
      erroEl.classList.add('ok'); erroEl.textContent = `A enviar ${lista.length} foto(s)…`;
      try {
        await enviarFotos(t, lista);
        estado.mat.fotosDiario = await api.fotosDiario(o.id);
        dialogoTopico(o, t);
      } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
    };
  }
  document.getElementById('fdi').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const campos = { data: f.get('data'), texto: f.get('texto').trim(), prioridade: f.get('prioridade') };
    try {
      if (!campos.texto) throw new Error('Escreva o tópico.');
      if (t) await api.editarTopico(t.id, { ...campos, resolvido: f.get('resolvido') === 'on' });
      else {
        const novo = await api.novoTopico({ obra_id: o.id, ...campos });
        if (pendentes.length) { erroEl.classList.add('ok'); erroEl.textContent = `A enviar ${pendentes.length} foto(s)…`; await enviarFotos(novo, pendentes); }
      }
      $dlg.close();
      estado.secAbertas = { ...estado.secAbertas, diario: true };
      acao(async () => {});
    } catch (e) { erroEl.classList.remove('ok'); erroEl.textContent = e.message; }
  };
}
function verFotoDiario(o, t, foto, url) {
  const v = document.createElement('dialog');
  v.className = 'ver-foto';
  v.innerHTML = `<img src="${url}" alt="" /><p>${esc(nomeTrab(foto.criado_por))} · ${dataLonga(foto.criado_em)}</p>
    <div class="botoes"><button class="btn perigo" id="apagarFotoD">Apagar foto</button><button class="btn" id="fecharFotoD">Fechar</button></div>`;
  document.body.appendChild(v);
  v.showModal();
  const fechar = () => { v.close(); v.remove(); };
  v.querySelector('#fecharFotoD').onclick = fechar;
  v.querySelector('#apagarFotoD').onclick = async () => {
    if (!confirm('Apagar esta foto?')) return;
    await api.apagarFotoDiario(foto);
    fechar();
    estado.mat.fotosDiario = estado.mat.fotosDiario.filter((x) => x.id !== foto.id);
    dialogoTopico(o, t);
  };
}

// ---------- Material da obra (partilhado: todos veem e editam) ----------
const UNIDADES = ['un', 'm', 'm²', 'm³', 'kg', 't', 'L', 'saco', 'rolo', 'caixa', 'palete'];
const fmtQtd = (n) => Number(n).toLocaleString('pt-PT', { maximumFractionDigits: 2 });
// Material em falta: abaixo do stock mínimo definido, ou esgotado depois de já ter tido entradas
function emFalta(m, st, movs = estado.mat?.movimentos ?? []) {
  if (m.stock_minimo != null) return st <= Number(m.stock_minimo);
  return st <= 0 && movs.some((x) => x.material_id === m.id && x.tipo === 'entrada');
}
function stock(materialId) {
  return (estado.mat?.movimentos ?? []).filter((m) => m.material_id === materialId)
    .reduce((s, m) => s + (m.tipo === 'entrada' ? 1 : -1) * Number(m.quantidade), 0);
}
function htmlMaterial(o) {
  if (!estado.mat) return '';
  const { materiais, movimentos } = estado.mat;
  const nomeMat = (id) => materiais.find((m) => m.id === id)?.nome ?? '?';
  const linhas = materiais.map((m) => {
    const st = stock(m.id);
    const falta = emFalta(m, st);
    return `
      <div class="mat-linha">
        <button class="mat-nome" data-mat="${m.id}"><strong>${esc(m.nome)}</strong><span class="${falta ? 'negativo' : ''}">${falta ? '⚠ ' : ''}Stock: ${fmtQtd(st)} ${esc(m.unidade)}${m.stock_minimo != null ? ` · mín. ${fmtQtd(m.stock_minimo)}` : ''}</span></button>
        <button class="btn pequeno mov-ent" data-mov="entrada" data-m="${m.id}" aria-label="Entrada de ${esc(m.nome)}">+ Entrada</button>
        <button class="btn pequeno mov-sai" data-mov="saida" data-m="${m.id}" aria-label="Saída de ${esc(m.nome)}">− Saída</button>
      </div>`;
  }).join('');
  const ultimos = movimentos.slice(0, 6).map((m) => `
    <button class="linha-mov" data-editmov="${m.id}">
      <span>${dataLonga(m.data).replace(/ \d{4}$/, '')}</span>
      <span class="${m.tipo}">${m.tipo === 'entrada' ? '+' : '−'}${fmtQtd(m.quantidade)} ${esc(materiais.find((x) => x.id === m.material_id)?.unidade ?? '')} ${esc(nomeMat(m.material_id))}</span>
      <small>${esc(nomeTrab(m.criado_por))}</small>
    </button>`).join('');
  const nFalta = materiais.filter((m) => emFalta(m, stock(m.id))).length;
  return `
    <details class="cartao expansivel" data-sec="material" ${secAberta('material')}>
      <summary><h2>Material</h2><span class="resumo-exp">${nFalta ? `<span class="tag mau">📦 ${nFalta} em falta</span>` : materiais.length || ''}</span></summary>
      ${linhas || '<p class="vazio">Ainda não há material nesta obra.</p>'}
      <button class="btn primario" id="matNovo">+ Material</button>
      ${ultimos ? `<h3 class="sub">Últimos movimentos</h3>${ultimos}` : ''}
      <p class="ajuda">Material partilhado: todos veem e podem editar. Cada movimento guarda quem o registou.</p>
    </details>`;
}
// ---------- Baixa material: soma, por material, as saídas ainda sem baixa. A caixa confirma-as todas (não mexe no stock) ----------
function htmlBaixa(o) {
  if (!estado.mat) return '';
  const { materiais, movimentos } = estado.mat;
  const saidas = movimentos.filter((m) => m.tipo === 'saida');
  const linhas = materiais.map((mat) => {
    const doMat = saidas.filter((m) => m.material_id === mat.id);
    const pend = doMat.filter((m) => !m.baixa_confirmada);
    if (!pend.length) return '';
    const total = pend.reduce((s, m) => s + Number(m.quantidade), 0);
    const feita = doMat.filter((m) => m.baixa_confirmada).reduce((s, m) => s + Number(m.quantidade), 0);
    const desde = pend.reduce((d, m) => (m.data < d ? m.data : d), pend[0].data);
    return `
      <tr>
        <td>${esc(mat.nome)}<small>${pend.length} saída${pend.length > 1 ? 's' : ''} desde ${dataLonga(desde).replace(/ \d{4}$/, '')}${feita ? ` · já com baixa: ${fmtQtd(feita)} ${esc(mat.unidade)}` : ''}</small></td>
        <td class="qtd"><strong>${fmtQtd(total)} ${esc(mat.unidade)}</strong></td>
        <td class="caixa"><input type="checkbox" data-baixa="${mat.id}" aria-label="Confirmar baixa de ${fmtQtd(total)} ${esc(mat.unidade)} de ${esc(mat.nome)}" /></td>
      </tr>`;
  }).join('');
  const nPend = materiais.filter((mat) => saidas.some((m) => m.material_id === mat.id && !m.baixa_confirmada)).length;
  return `
    <details class="cartao expansivel" data-sec="baixa" ${secAberta('baixa')}>
      <summary><h2>Baixa material</h2><span class="resumo-exp">${nPend ? `<span class="tag aviso">${nPend} por dar baixa</span>` : ''}</span></summary>
      ${linhas ? `<table class="tabela-baixa">
        <thead><tr><th>Material</th><th class="qtd">Por dar baixa</th><th class="caixa">Baixa</th></tr></thead>
        <tbody>${linhas}</tbody></table>` : `<p class="vazio">${saidas.length ? 'Não há material por dar baixa.' : 'Ainda não há saídas de material.'}</p>`}
      <p class="ajuda">As saídas registadas em Material vão-se somando aqui por material. Marque a caixa quando der baixa dessa quantidade: a linha sai da tabela e volta a somar a partir da próxima saída.</p>
    </details>`;
}
function ligarBaixa() {
  $app.querySelectorAll('[data-baixa]').forEach((c) => {
    c.onchange = async () => {
      if (!c.checked) return;
      const ids = estado.mat.movimentos.filter((m) => m.tipo === 'saida' && m.material_id === c.dataset.baixa && !m.baixa_confirmada).map((m) => m.id);
      c.disabled = true;
      try {
        await api.confirmarBaixa(ids, true);
        estado.secAbertas = { ...estado.secAbertas, baixa: true };
        acao(async () => {});
      } catch (e) { c.checked = false; c.disabled = false; alert(e.message); }
    };
  });
}
function ligarMaterial(o) {
  const novo = document.getElementById('matNovo');
  if (!novo) return;
  novo.onclick = () => dialogoNovoMaterial(o);
  $app.querySelectorAll('[data-mov]').forEach((b) => {
    b.onclick = () => dialogoMovimento(o, estado.mat.materiais.find((m) => m.id === b.dataset.m), b.dataset.mov);
  });
  $app.querySelectorAll('[data-mat]').forEach((b) => {
    b.onclick = () => dialogoHistorico(o, estado.mat.materiais.find((m) => m.id === b.dataset.mat));
  });
  $app.querySelectorAll('[data-editmov]').forEach((b) => {
    b.onclick = () => {
      const mv = estado.mat.movimentos.find((m) => m.id === b.dataset.editmov);
      dialogoMovimento(o, estado.mat.materiais.find((m) => m.id === mv.material_id), mv.tipo, mv);
    };
  });
}
function dialogoNovoMaterial(o) {
  $dlg.innerHTML = `
    <form id="fm">
      <h2>Novo material · ${esc(o.nome)}</h2>
      <label>Nome<input name="nome" required placeholder="ex.: Cimento 25 kg" /></label>
      <div class="horario">
        <label>Unidade<select name="unidade">${UNIDADES.map((u) => `<option>${u}</option>`).join('')}</select></label>
        <label>Quantidade que entrou (opcional)<input name="qtd" type="number" min="0" step="0.01" inputmode="decimal" /></label>
      </div>
      <label>Stock mínimo (opcional)<input name="minimo" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Avisa quando for preciso pedir" /></label>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes"><button type="button" class="btn" id="cancelar">Cancelar</button><button class="btn primario">Guardar</button></div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  document.getElementById('fm').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try {
      const novo = { obra_id: o.id, nome: f.nome.trim(), unidade: f.unidade };
      if (f.minimo !== '') novo.stock_minimo = Number(f.minimo);
      const m = await api.novoMaterial(novo);
      if (Number(f.qtd) > 0) await api.novoMovimento({ material_id: m.id, obra_id: o.id, tipo: 'entrada', quantidade: Number(f.qtd) });
      $dlg.close(); acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}
function dialogoMovimento(o, mat, tipo, mv = null) {
  const hoje = chaveDia(new Date());
  $dlg.innerHTML = `
    <form id="fmv">
      <h2>${mv ? 'Editar movimento' : tipo === 'entrada' ? 'Entrada de material' : 'Saída de material'}</h2>
      <p class="ajuda">${esc(mat.nome)} · stock atual ${fmtQtd(stock(mat.id))} ${esc(mat.unidade)}</p>
      ${mv ? `<label>Tipo<select name="tipo"><option value="entrada" ${tipo === 'entrada' ? 'selected' : ''}>Entrada</option><option value="saida" ${tipo === 'saida' ? 'selected' : ''}>Saída</option></select></label>` : `<input type="hidden" name="tipo" value="${tipo}" />`}
      <div class="horario">
        <label>Quantidade (${esc(mat.unidade)})<input name="qtd" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${mv ? mv.quantidade : ''}" /></label>
        <label>Data<input name="data" type="date" required value="${mv ? chaveDia(mv.data) : hoje}" /></label>
      </div>
      <label>Nota (opcional)<input name="nota" value="${esc(mv?.nota ?? '')}" placeholder="${tipo === 'entrada' ? 'ex.: fornecedor, guia' : 'ex.: para a laje do 1.º piso'}" /></label>
      ${mv ? `<p class="ajuda">Registado por ${esc(nomeTrab(mv.criado_por))}${mv.alterado_por ? ` · alterado por ${esc(nomeTrab(mv.alterado_por))}` : ''}</p>` : ''}
      <p class="erro" id="erroDlg"></p>
      <div class="botoes">
        ${mv ? '<button type="button" class="btn perigo" id="apagarMov">Apagar</button>' : ''}
        <button type="button" class="btn" id="cancelar">Cancelar</button>
        <button class="btn primario">Guardar</button>
      </div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  const ap = document.getElementById('apagarMov');
  if (ap) ap.onclick = () => { if (confirm('Apagar este movimento?')) { $dlg.close(); acao(() => api.apagarMovimento(mv.id)); } };
  document.getElementById('fmv').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    const qtd = Number(f.qtd);
    try {
      if (!(qtd > 0)) throw new Error('Indique uma quantidade maior que zero.');
      // Hoje: hora atual; outro dia: meio-dia (para ordenar sem depender do fuso)
      const data = f.data === hoje ? new Date() : new Date(`${f.data}T12:00`);
      const campos = { tipo: f.tipo, quantidade: qtd, data: data.toISOString(), nota: f.nota.trim() || null };
      if (mv) await api.editarMovimento(mv.id, campos);
      else await api.novoMovimento({ material_id: mat.id, obra_id: o.id, ...campos });
      $dlg.close(); acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}
function dialogoHistorico(o, mat) {
  const movs = estado.mat.movimentos.filter((m) => m.material_id === mat.id);
  const tot = (t) => movs.filter((m) => m.tipo === t).reduce((s, m) => s + Number(m.quantidade), 0);
  $dlg.innerHTML = `
    <form id="fh">
      <h2>${esc(mat.nome)}</h2>
      <div class="kpis">
        <div class="kpi"><span class="kpi-val">${fmtQtd(stock(mat.id))}</span><span class="kpi-rot">Stock (${esc(mat.unidade)})</span></div>
        <div class="kpi"><span class="kpi-val">${fmtQtd(tot('saida'))}</span><span class="kpi-rot">Saídas (de ${fmtQtd(tot('entrada'))} entradas)</span></div>
      </div>
      <div class="historico">
        ${movs.map((m) => `
          <button type="button" class="linha-mov" data-h="${m.id}">
            <span>${dataLonga(m.data).replace(/ \d{4}$/, '')}</span>
            <span class="${m.tipo}">${m.tipo === 'entrada' ? '+' : '−'}${fmtQtd(m.quantidade)}${m.nota ? ` · ${esc(m.nota)}` : ''}</span>
            <small>${esc(nomeTrab(m.criado_por))}</small>
          </button>`).join('') || '<p class="vazio">Sem movimentos.</p>'}
      </div>
      <details><summary>Editar material</summary>
        <div class="horario">
          <label>Nome<input name="nome" value="${esc(mat.nome)}" required /></label>
          <label>Unidade<select name="unidade">${UNIDADES.map((u) => `<option ${u === mat.unidade ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
        </div>
        <label>Stock mínimo (avisa no painel quando for preciso pedir)<input name="minimo" type="number" min="0" step="0.01" inputmode="decimal" value="${mat.stock_minimo ?? ''}" /></label>
        <div class="botoes"><button type="button" class="btn perigo" id="apagarMat">Apagar material</button><button class="btn primario">Guardar</button></div>
      </details>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes"><button type="button" class="btn" id="cancelar">Fechar</button></div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  $dlg.querySelectorAll('[data-h]').forEach((b) => {
    b.onclick = () => { const mv = movs.find((m) => m.id === b.dataset.h); $dlg.close(); dialogoMovimento(o, mat, mv.tipo, mv); };
  });
  document.getElementById('apagarMat').onclick = () => {
    if (confirm(`Apagar "${mat.nome}" e todos os seus movimentos?`)) { $dlg.close(); acao(() => api.apagarMaterial(mat.id)); }
  };
  document.getElementById('fh').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try {
      const campos = { nome: f.nome.trim(), unidade: f.unidade };
      if (f.minimo !== String(mat.stock_minimo ?? '')) campos.stock_minimo = f.minimo === '' ? null : Number(f.minimo);
      await api.editarMaterial(mat.id, campos);
      $dlg.close(); acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}

// Cliente da obra: todos veem; gestores editam
const temCliente = (o) => o.cliente || o.cliente_telefone || o.cliente_email;
function htmlCliente(o) {
  if (!temCliente(o)) return '';
  const tel = (o.cliente_telefone ?? '').replace(/[^\d+]/g, '');
  return `<div class="cliente">
    <span>👤 <strong>${esc(o.cliente || 'Cliente')}</strong></span>
    ${o.cliente_telefone ? `<a href="tel:${tel}">📞 ${esc(o.cliente_telefone)}</a>` : ''}
    ${o.cliente_email ? `<a href="mailto:${esc(o.cliente_email)}">✉️ ${esc(o.cliente_email)}</a>` : ''}
  </div>`;
}
function dialogoCliente(o) {
  $dlg.innerHTML = `
    <form id="fcl">
      <h2>Cliente · ${esc(o.nome)}</h2>
      <label>Nome do cliente<input name="cliente" value="${esc(o.cliente ?? '')}" placeholder="ex.: Sr. António Silva" /></label>
      <label>Telemóvel<input name="telefone" type="tel" value="${esc(o.cliente_telefone ?? '')}" inputmode="tel" placeholder="ex.: 912 345 678" /></label>
      <label>Email<input name="email" type="email" value="${esc(o.cliente_email ?? '')}" placeholder="ex.: cliente@email.pt" /></label>
      <p class="ajuda">Todos os utilizadores veem o cliente e os contactos desta obra.</p>
      <p class="erro" id="erroDlg"></p>
      <div class="botoes"><button type="button" class="btn" id="cancelar">Cancelar</button><button class="btn primario">Guardar</button></div>
    </form>`;
  $dlg.showModal();
  document.getElementById('cancelar').onclick = () => $dlg.close();
  document.getElementById('fcl').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try {
      await api.editarObra(o.id, { cliente: f.cliente.trim() || null, cliente_telefone: f.telefone.trim() || null, cliente_email: f.email.trim() || null });
      $dlg.close(); acao(async () => {});
    } catch (e) { document.getElementById('erroDlg').textContent = e.message; }
  };
}

// Painel da obra visto por um trabalhador: só os seus dados
function htmlPainelObraTrabalhador(o) {
  const regs = (estado.regsObras ?? []).filter((r) => r.obra_id === o.id);
  const min = regs.reduce((s, r) => s + minutos(r), 0);
  const dias = porDia(regs);
  const lista = [...dias].reverse().slice(0, 10).map((d) => `
    <div class="dia-mini">
      <div class="dm-cab"><span>${dataLonga(d.data).replace(/ \d{4}$/, '')}</span><strong>${duracao(d.total)}</strong></div>
      ${d.registos.map((r) => `<button class="linha" data-reg="${r.id}"><span class="horas">${hora(r.entrada)} – ${r.saida ? hora(r.saida) : '…'}</span><span></span><span class="dur">${duracao(minutos(r))}</span></button>`).join('')}
    </div>`).join('');
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <button class="ligacao voltar" id="obVoltar">‹ Todas as obras</button>
    <section class="cab-obra" style="border-left-color:${corObra(o.id)}"><h1>${esc(o.nome)}</h1>${htmlCliente(o)}</section>
    <section class="cartao">${cabMesObras()}</section>
    <section class="kpis">
      <div class="kpi"><span class="kpi-val">${duracao(min)}</span><span class="kpi-rot">As minhas horas no mês</span></div>
      <div class="kpi"><span class="kpi-val">${dias.length}</span><span class="kpi-rot">Dias que trabalhei aqui</span></div>
    </section>
    <details class="cartao expansivel">
      <summary><h2>Os meus registos nesta obra</h2><span class="resumo-exp">${duracao(min)}</span></summary>
      ${lista || '<p class="vazio">Sem registos neste mês.</p>'}
      <div class="exportar">
        <button class="btn" data-meu="descarregar">A minha folha (PDF)</button>
        <button class="btn whatsapp" data-meu="partilhar">WhatsApp</button>
      </div>
    </details>
    ${htmlFicheiros(o)}
    ${htmlDiario(o)}
    ${htmlMaterial(o)}
    ${htmlBaixa(o)}
    ${htmlFases(o)}`;
}

// Painel de uma obra (preparado para receber material e fases de obra)
function htmlPainelObra() {
  const o = estado.obras.find((x) => x.id === estado.obraSel);
  if (!gestor()) return htmlPainelObraTrabalhador(o);
  const regs = (estado.regsObras ?? []).filter((r) => r.obra_id === o.id);
  const min = regs.reduce((s, r) => s + minutos(r), 0);
  const porTrab = new Map();
  for (const r of regs) porTrab.set(r.trabalhador_id, (porTrab.get(r.trabalhador_id) ?? 0) + minutos(r));
  const dias = new Set(regs.map((r) => chaveDia(r.entrada))).size;
  const max = Math.max(1, ...porTrab.values());
  const equipa = [...porTrab].sort((a, b) => b[1] - a[1]).map(([t, m]) => `
    <div class="barra-obra">
      <div class="bo-rot"><span></span><span class="bo-nome">${esc(nomeTrab(t))}</span><strong>${duracao(m)}</strong></div>
      <div class="bo-trilho"><div class="bo-fill" style="width:${(m / max) * 100}%;background:${corObra(o.id)}"></div></div>
    </div>`).join('');
  const recentes = [...regs].sort((a, b) => new Date(b.entrada) - new Date(a.entrada)).slice(0, 8).map((r) => `
    <div class="linha-simples"><span>${dataLonga(r.entrada).replace(/ \d{4}$/, '')}</span><span>${esc(nomeTrab(r.trabalhador_id))}</span><span class="dur">${hora(r.entrada)}–${r.saida ? hora(r.saida) : '…'}</span></div>`).join('');
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <button class="ligacao voltar" id="obVoltar">‹ Todas as obras</button>
    <section class="cab-obra" style="border-left-color:${corObra(o.id)}">
      <h1>${esc(o.nome)}</h1>
      ${htmlCliente(o)}
      <div class="botoes-esq">
        <button class="btn pequeno" id="obCliente">${temCliente(o) ? 'Editar cliente' : '+ Cliente'}</button>
        <button class="btn pequeno" id="obRenomear">Mudar nome</button>
        <button class="btn pequeno" id="obArquivar">Arquivar</button>
      </div>
    </section>
    <section class="cartao">${cabMesObras()}</section>
    <section class="kpis">
      <div class="kpi"><span class="kpi-val">${duracao(min)}</span><span class="kpi-rot">Horas no mês</span></div>
      <div class="kpi"><span class="kpi-val">${porTrab.size}</span><span class="kpi-rot">Pessoas a trabalhar</span></div>
      <div class="kpi"><span class="kpi-val">${dias}</span><span class="kpi-rot">Dias com trabalho</span></div>
      <div class="kpi"><span class="kpi-val">${porTrab.size ? duracao(Math.round(min / porTrab.size)) : '--'}</span><span class="kpi-rot">Média por pessoa</span></div>
    </section>
    <section class="cartao">
      <h2>Ponto · equipa nesta obra</h2>
      ${equipa || '<p class="vazio">Sem registos neste mês.</p>'}
      <div class="exportar">
        <button class="btn" data-equipa="descarregar">Folha da equipa (PDF)</button>
        <button class="btn whatsapp" data-equipa="partilhar">WhatsApp</button>
      </div>
    </section>
    ${recentes ? `<details class="cartao expansivel"><summary><h2>Registos recentes</h2></summary>${recentes}</details>` : ''}
    ${htmlFicheiros(o)}
    ${htmlDiario(o)}
    ${htmlMaterial(o)}
    ${htmlBaixa(o)}
    ${htmlFases(o)}`;
}
function ligarPainelObra() {
  const o = estado.obras.find((x) => x.id === estado.obraSel);
  ligarMesObras();
  document.getElementById('obVoltar').onclick = () => { estado.obraSel = null; desenhar(); };
  ligarFicheiros(o);
  ligarDiario(o);
  ligarMaterial(o);
  ligarBaixa();
  // Secções expansíveis: fechadas por defeito, mas mantêm-se abertas enquanto se trabalha nesta obra
  $app.querySelectorAll('details[data-sec]').forEach((d) => { d.ontoggle = () => { (estado.secAbertas ??= {})[d.dataset.sec] = d.open; }; });
  ligarFases(o);
  if (!gestor()) {
    // PDF/WhatsApp só com as minhas horas desta obra
    $app.querySelectorAll('[data-meu]').forEach((b) => { b.onclick = () => dialogoPdf(b.dataset.meu, undefined, mes(estado.obraRef), o.id); });
    $app.querySelectorAll('[data-reg]').forEach((b) => { b.onclick = () => editar(estado.regsObras.find((r) => r.id === b.dataset.reg)); });
    return;
  }
  $app.querySelectorAll('[data-equipa]').forEach((b) => { b.onclick = () => dialogoEquipa(b.dataset.equipa, o.id, mes(estado.obraRef)); });
  document.getElementById('obCliente').onclick = () => dialogoCliente(o);
  document.getElementById('obRenomear').onclick = () => {
    const nome = prompt('Novo nome da obra:', o.nome);
    if (nome && nome.trim() && nome.trim() !== o.nome) acao(() => api.renomearObra(o.id, nome.trim()));
  };
  document.getElementById('obArquivar').onclick = () => {
    if (confirm('Arquivar esta obra? Deixa de aparecer na lista, mas os registos mantêm-se.')) {
      acao(async () => { await api.arquivarObra(o.id); estado.obraSel = null; });
    }
  };
}

reagendar().catch(() => {});
iniciar().catch((e) => { $app.innerHTML = `<p class="erro caixa">Erro ao arrancar: ${esc(e.message)}</p>`; });
