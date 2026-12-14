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
