import './estilo.css';
import { api, MODO_DEMO } from './dados.js';
import { dataLonga, hora, duracao, minutos, porDia, semana, paraInput } from './tempo.js';

const $app = document.getElementById('app');
const $dlg = document.getElementById('dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const estado = {
  user: null, eu: null, obras: [], aberto: null, registos: [],
  separador: 'ponto', refSemana: new Date(), msg: '', ocupado: false,
};
const nomeObra = (id) => estado.obras.find((o) => o.id === id)?.nome ?? '(obra arquivada)';

async function iniciar() {
  estado.user = await api.sessao();
  if (!estado.user) return ecraEntrar();
  estado.eu = await api.eu(estado.user.id);
  await recarregar();
}

async function recarregar() {
  const { ini, fim } = semana(estado.refSemana);
  const [obras, aberto, registos] = await Promise.all([
    api.obras(), api.aberto(estado.user.id), api.registos(estado.user.id, ini, fim),
  ]);
  Object.assign(estado, { obras, aberto, registos });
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
      <h1>Ponto</h1>
      ${MODO_DEMO ? '<p class="demo">Modo demonstração: os dados ficam só neste dispositivo e não é pedida palavra-passe.</p>' : ''}
      <form id="f">
        ${criar ? '<label>Nome<input name="nome" required autocomplete="name" /></label>' : ''}
        <label>Email<input name="email" type="email" required autocomplete="email" /></label>
        <label>Palavra-passe<input name="pass" type="password" ${MODO_DEMO ? '' : 'required minlength="6"'} autocomplete="${criar ? 'new-password' : 'current-password'}" /></label>
        <button class="btn primario">${criar ? 'Criar conta' : 'Entrar'}</button>
        <p class="erro">${esc(aviso)}</p>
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
      await recarregar();
    } catch (e) { ecraEntrar(modo, e.message); }
  };
}

// ---------- Ecrã principal ----------
function desenhar() {
  $app.innerHTML = `
    <header>
      <div><strong>${esc(estado.eu?.nome)}</strong><small>${estado.eu?.papel === 'responsavel' ? 'Responsável' : 'Trabalhador'}</small></div>
      <button class="ligacao claro" id="sair">Sair</button>
    </header>
    ${MODO_DEMO ? '<p class="demo faixa">Modo demonstração: dados só neste dispositivo.</p>' : ''}
    <nav>
      <button data-sep="ponto" class="${estado.separador === 'ponto' ? 'ativo' : ''}">Ponto</button>
      <button data-sep="obras" class="${estado.separador === 'obras' ? 'ativo' : ''}">Obras</button>
    </nav>
    <main>${estado.separador === 'ponto' ? htmlPonto() : htmlObras()}</main>`;
  document.getElementById('sair').onclick = () => acao(async () => { await api.sair(); estado.user = null; });
  $app.querySelectorAll('[data-sep]').forEach((b) => { b.onclick = () => { estado.separador = b.dataset.sep; desenhar(); }; });
  if (estado.separador === 'ponto') ligarPonto(); else ligarObras();
}

function opcoesObras(sel) {
  return estado.obras.filter((o) => o.ativa || o.id === sel).map((o) => `<option value="${o.id}" ${o.id === sel ? 'selected' : ''}>${esc(o.nome)}</option>`).join('');
}

function htmlPonto() {
  const a = estado.aberto;
  const ultimaObra = localStorage.getItem('ponto.ultimaObra');
  const cartao = a ? `
    <section class="cartao a-trabalhar">
      <p class="rotulo">A trabalhar</p>
      <p class="obra">${esc(nomeObra(a.obra_id))}</p>
      <p>Entrada às <strong>${hora(a.entrada)}</strong> · <span id="decorrido">${duracao(minutos(a))}</span></p>
      <button class="btn grande saida" id="btnSaida">Saída</button>
      <details>
        <summary>Mudar de obra</summary>
        <select id="obraNova">${opcoesObras()}</select>
        <button class="btn" id="btnMudar">Saída daqui e entrada nesta obra</button>
      </details>
    </section>` : `
    <section class="cartao">
      <p class="rotulo">Fora de serviço</p>
      ${estado.obras.some((o) => o.ativa) ? `
        <label>Obra<select id="obra">${opcoesObras(ultimaObra)}</select></label>
        <button class="btn grande entrada" id="btnEntrada">Entrada</button>`
    : '<p>Ainda não há obras. Crie uma no separador <strong>Obras</strong>.</p>'}
    </section>`;

  const { ini, fim } = semana(estado.refSemana);
  const ultimoDia = new Date(fim - 1);
  const dias = porDia(estado.registos);
  const totalSemana = dias.reduce((s, d) => s + d.total, 0);
  const lista = dias.length ? dias.map((d) => `
      <div class="dia">
        <h3>${dataLonga(d.data)}</h3>
        ${d.registos.map((r) => `
          <button class="linha" data-reg="${r.id}">
            <span class="horas">${hora(r.entrada)} – ${r.saida ? hora(r.saida) : '…'}</span>
            <span class="nome-obra">${esc(nomeObra(r.obra_id))}</span>
            <span class="dur">${duracao(minutos(r))}</span>
          </button>`).join('')}
        <p class="resumo">Resumo: <strong>${duracao(d.total)}</strong></p>
      </div>`).join('') : '<p class="vazio">Sem registos nesta semana.</p>';

  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    ${cartao}
    <section class="semana">
      <div class="semana-cab">
        <button class="btn pequeno" id="semAnt" aria-label="Semana anterior">‹</button>
        <h2>${dataLonga(ini).slice(6)} – ${dataLonga(ultimoDia).slice(6)}</h2>
        <button class="btn pequeno" id="semSeg" aria-label="Semana seguinte">›</button>
      </div>
      ${lista}
      <p class="total">Trabalhado na semana: <strong>${duracao(totalSemana)}</strong></p>
      <button class="btn" id="btnManual">+ Registo esquecido</button>
    </section>`;
}

let relogio;
function ligarPonto() {
  const by = (id) => document.getElementById(id);
  clearInterval(relogio);
  if (estado.aberto) {
    relogio = setInterval(() => { const el = by('decorrido'); if (el) el.textContent = duracao(minutos(estado.aberto)); }, 30000);
    by('btnSaida').onclick = () => acao(() => api.saida(estado.aberto.id));
    by('btnMudar').onclick = () => acao(async () => {
      const obra = by('obraNova').value;
      if (obra === estado.aberto.obra_id) throw new Error('Já está nessa obra.');
      const agora = new Date();
      await api.saida(estado.aberto.id, agora);
      await api.entrada(estado.user.id, obra, agora);
      localStorage.setItem('ponto.ultimaObra', obra);
    });
  } else if (by('btnEntrada')) {
    by('btnEntrada').onclick = () => acao(async () => {
      const obra = by('obra').value;
      localStorage.setItem('ponto.ultimaObra', obra);
      await api.entrada(estado.user.id, obra);
    });
  }
  const mudarSemana = (dias) => { estado.refSemana = new Date(estado.refSemana.getTime() + dias * 864e5); acao(async () => {}); };
  by('semAnt').onclick = () => mudarSemana(-7);
  by('semSeg').onclick = () => mudarSemana(7);
  by('btnManual').onclick = () => editar(null);
  $app.querySelectorAll('[data-reg]').forEach((b) => {
    b.onclick = () => editar(estado.registos.find((r) => r.id === b.dataset.reg));
  });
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

// ---------- Obras ----------
function htmlObras() {
  return `
    ${estado.msg ? `<p class="erro caixa">${esc(estado.msg)}</p>` : ''}
    <section class="cartao">
      <form id="fo" class="linha-form">
        <input name="nome" placeholder="Nome da obra nova" required />
        <button class="btn primario">Adicionar</button>
      </form>
    </section>
    <section>
      ${estado.obras.filter((o) => o.ativa).map((o) => `
        <div class="obra-item"><span>${esc(o.nome)}</span>
          <button class="btn pequeno" data-arq="${o.id}">Arquivar</button></div>`).join('') || '<p class="vazio">Sem obras.</p>'}
    </section>`;
}
function ligarObras() {
  document.getElementById('fo').onsubmit = (ev) => {
    ev.preventDefault();
    const nome = new FormData(ev.target).get('nome').trim();
    acao(() => api.novaObra(nome));
  };
  $app.querySelectorAll('[data-arq]').forEach((b) => {
    b.onclick = () => { if (confirm('Arquivar esta obra? Deixa de aparecer na lista, mas os registos mantêm-se.')) acao(() => api.arquivarObra(b.dataset.arq)); };
  });
}

iniciar().catch((e) => { $app.innerHTML = `<p class="erro caixa">Erro ao arrancar: ${esc(e.message)}</p>`; });
