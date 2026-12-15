// Funções de tempo partilhadas pelo ecrã de ponto e, mais tarde, pelos PDFs.
export const FUSO = 'Europe/Lisbon';

const fmtHora = new Intl.DateTimeFormat('pt-PT', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
const fmtChave = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

const DIAS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];

/** "seg., 23 nov. 2026" (formato da folha de ponto), no fuso de Lisboa. */
export function dataLonga(d) {
  const [a, m, dia] = chaveDia(d).split('-').map(Number);
  const sem = new Date(Date.UTC(a, m - 1, dia)).getUTCDay();
  return `${DIAS[sem]}, ${dia} ${MESES[m - 1]} ${a}`;
}
/** "08:00" */
export function hora(d) { return fmtHora.format(new Date(d)); }
/** "2026-11-23" no fuso de Lisboa, para agrupar por dia. */
export function chaveDia(d) { return fmtChave.format(new Date(d)); }

/** Minutos entre entrada e saída (ou até agora, se ainda aberto). */
export function minutos(r, agora = new Date()) {
  const fim = r.saida ? new Date(r.saida) : agora;
  return Math.max(0, Math.round((fim - new Date(r.entrada)) / 60000));
}
/** 240 -> "04h 00m" */
export function duracao(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

/** Agrupa registos por dia (ordem cronológica) com o resumo diário. */
export function porDia(registos, agora = new Date()) {
  const ordenados = [...registos].sort((a, b) => new Date(a.entrada) - new Date(b.entrada));
  const dias = new Map();
  for (const r of ordenados) {
    const k = chaveDia(r.entrada);
    if (!dias.has(k)) dias.set(k, { dia: k, data: r.entrada, registos: [], total: 0 });
    const d = dias.get(k);
    d.registos.push(r);
    d.total += minutos(r, agora);
  }
  return [...dias.values()];
}

/** Segunda-feira 00:00 e domingo seguinte 00:00 (hora local do dispositivo). */
export function semana(ref = new Date()) {
  const ini = new Date(ref);
  ini.setHours(0, 0, 0, 0);
  ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7));
  const fim = new Date(ini);
  fim.setDate(fim.getDate() + 7);
  return { ini, fim };
}

/** Converte Date para o valor de um <input type="datetime-local">. */
export function paraInput(d) {
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
}

/**
 * Converte um dia preenchido à mão (data + horas "HH:MM") em pares Entrada/Saída.
 * Com pausa: [entrada–início pausa] e [fim pausa–saída], como na folha de ponto.
 */
export function montarDia({ data, entrada, pausaIni, pausaFim, saida }) {
  const t = (h) => new Date(`${data}T${h}`);
  if (!data || !entrada || !saida) throw new Error('Preencha a data, a entrada e a saída.');
  if (!!pausaIni !== !!pausaFim) throw new Error('Preencha o início e o fim da pausa, ou deixe ambos vazios.');
  const marcas = pausaIni ? [entrada, pausaIni, pausaFim, saida] : [entrada, saida];
  for (let i = 1; i < marcas.length; i++) {
    if (marcas[i] <= marcas[i - 1]) throw new Error('As horas têm de estar por ordem: entrada, pausa, saída.');
  }
  const pares = [];
  for (let i = 0; i < marcas.length; i += 2) pares.push({ entrada: t(marcas[i]), saida: t(marcas[i + 1]) });
  return pares;
}

/** true se algum par se sobrepõe a um registo existente. */
export function sobrepoe(pares, registos, agora = new Date()) {
  return pares.some((p) => registos.some((r) => {
    const ri = new Date(r.entrada), rf = r.saida ? new Date(r.saida) : agora;
    return p.entrada < rf && ri < p.saida;
  }));
}

/** Mês de referência: 1.º dia, 1.º dia do mês seguinte e início da grelha (segunda-feira). */
export function mes(ref = new Date()) {
  const ini = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const fim = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  const grelha = new Date(ini);
  grelha.setDate(grelha.getDate() - ((grelha.getDay() + 6) % 7));
  return { ini, fim, grelha };
}

/** Lista de dias "AAAA-MM-DD" entre duas datas (inclusive), opcionalmente sem sábados e domingos. */
export function diasEntre(de, ate, saltarFds = true) {
  if (!ate || ate === de) return [de]; // um só dia conta sempre, mesmo ao fim de semana
  if (ate < de) throw new Error('A data final tem de ser depois da inicial.');
  const dias = [];
  const d = new Date(`${de}T12:00Z`);
  const fim = new Date(`${ate}T12:00Z`);
  while (d <= fim) {
    const sem = d.getUTCDay();
    if (!(saltarFds && (sem === 0 || sem === 6))) dias.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
    if (dias.length > 62) throw new Error('No máximo 2 meses de cada vez.');
  }
  return dias;
}

/** Divide o período [de, ate] (chaves 'AAAA-MM-DD') em semanas de segunda a domingo, cortadas nos extremos. */
export function semanasEntre(de, ate) {
  const k = (d) => d.toISOString().slice(0, 10);
  const out = [];
  let d = new Date(`${de}T12:00:00Z`);
  const fim = new Date(`${ate}T12:00:00Z`);
  while (d <= fim) {
    const dom = new Date(d);
    dom.setUTCDate(dom.getUTCDate() + ((7 - dom.getUTCDay()) % 7)); // domingo dessa semana
    const ateSem = dom < fim ? dom : fim;
    out.push({ de: k(d), ate: k(ateSem) });
    d = new Date(ateSem); d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
