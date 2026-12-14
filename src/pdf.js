// Folha de ponto em PDF, no formato do extrato usado pela equipa:
// A4 horizontal, "Extrato", período, "Obra | Trabalhador", tabela Data/Entrada/Saída/Trab. no dia
// com resumo diário, e página final com o resumo do período.
import { jsPDF } from 'jspdf';
import { chaveDia, duracao, hora, minutos, porDia, dataLonga } from './tempo.js';

const MESES = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CINZA = [200, 200, 200];
const AZUL = [204, 230, 245];
const ROSA = [248, 204, 204];

/** "2026-11-23" -> "23/nov./2026" */
export function dataCurta(k) {
  const [a, m, d] = k.split('-').map(Number);
  return `${d}/${MESES[m - 1]}/${a}`;
}

/** Nome do ficheiro, como no exemplo: ponto-Obra-Nome-2026-11-23-2026-11-29.pdf */
export function nomeFicheiro(obra, trabalhador, de, ate) {
  const limpo = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `ponto-${limpo(obra)}-${limpo(trabalhador)}-${de}-${ate}.pdf`;
}

/**
 * @param {{obra: string, trabalhador: string, de: string, ate: string, registos: object[], app?: string}} o
 *   de/ate no formato AAAA-MM-DD; registos só desta obra e deste trabalhador.
 */
export function gerarPdf({ obra, trabalhador, de, ate, registos, app = 'ObraFácil' }) {
  return gerarPdfEquipa({ obra, de, ate, app, trabalhadores: [{ nome: trabalhador, registos }] });
}

/** Folha da equipa: um extrato completo (com página de resumo) por trabalhador, tudo num só PDF da obra. */
export function gerarPdfEquipa({ obra, de, ate, trabalhadores, app = 'ObraFácil' }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const seccoes = [];
  trabalhadores.forEach((t, i) => {
    if (i > 0) doc.addPage();
    const inicio = doc.getNumberOfPages();
    desenharExtrato(doc, { obra, trabalhador: t.nome, de, ate, registos: t.registos, app });
    seccoes.push([inicio, doc.getNumberOfPages()]);
  });
  // Rodapé: numeração dentro de cada trabalhador, como no extrato original
  const L = 40, R = doc.internal.pageSize.getWidth() - 40;
  for (const [a, b] of seccoes) {
    for (let p = a; p <= b; p++) {
      doc.setPage(p);
      const yb = doc.internal.pageSize.getHeight() - 30;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(120, 120, 120);
      doc.text('Inclui registos pendentes de aprovação.', L, yb);
      doc.text('Saldo e banco de horas: sem dados para cálculo.', L, yb + 9);
      doc.text(`Página ${p - a + 1} / ${b - a + 1}`, R, yb, { align: 'right' });
    }
  }
  doc.setProperties({ title: `Extrato ${obra}`, creator: app });
  return doc;
}

function desenharExtrato(doc, { obra, trabalhador, de, ate, registos, app }) {
  const L = 40, R = doc.internal.pageSize.getWidth() - 40, W = R - L;
  const FUNDO = doc.internal.pageSize.getHeight() - 60;
  const col = W / 4;
  const xc = (i) => L + col * i + col / 2;
  const agora = new Date();
  const gerado = `Gerado por ${app} em ${agora.toLocaleDateString('pt-PT')}, ${agora.toLocaleTimeString('pt-PT')}`;

  const caixa = (x, y, w, h, fill) => {
    if (fill) { doc.setFillColor(...fill); doc.rect(x, y, w, h, 'FD'); } else doc.rect(x, y, w, h);
  };
  const texto = (t, x, y, { tam = 8, negrito = false, alinhar = 'center', cor = [0, 0, 0] } = {}) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(tam);
    doc.setTextColor(...cor);
    doc.text(String(t), x, y, { align: alinhar });
  };

  function cabecalho() {
    doc.setDrawColor(0); doc.setLineWidth(0.6);
    texto(gerado, L, 49, { tam: 7, alinhar: 'left', cor: [170, 170, 170] });
    caixa(L, 54, W, 44, CINZA);
    texto('Extrato', L + W / 2, 74, { tam: 15, negrito: true });
    texto(`${dataCurta(de)} - ${dataCurta(ate)}`, L + W / 2, 91, { tam: 8, negrito: true });
    caixa(L, 98, W, 20);
    texto(`${obra} | ${trabalhador}`, L + 5, 111, { tam: 8, alinhar: 'left' });
    return 126;
  }
  function cabecalhoMes(y, k) {
    const [a, m] = k.split('-').map(Number);
    caixa(L, y, W, 26, CINZA);
    texto(`${MESES_LONGOS[m - 1]}/${a}`, L + W / 2, y + 17, { tam: 12, negrito: true });
    y += 26;
    for (let i = 0; i < 4; i++) caixa(L + col * i, y, col, 30, CINZA);
    texto('Data', xc(0), y + 18, { negrito: true });
    texto('Entrada', xc(1), y + 18, { negrito: true });
    texto('Saída', xc(2), y + 18, { negrito: true });
    texto('Trab.', xc(3), y + 12, { negrito: true });
    texto('no dia', xc(3), y + 23, { negrito: true });
    return y + 30;
  }

  const dias = porDia(registos);
  let y = cabecalho();
  let mesAtual = null;
  const LINHA = 17;
  for (const d of dias) {
    const mesDia = d.dia.slice(0, 7);
    const altura = (d.registos.length + 1) * LINHA + 3;
    if (mesDia !== mesAtual || y + altura > FUNDO) {
      if (y + altura + 60 > FUNDO) { doc.addPage(); y = cabecalho(); }
      y = cabecalhoMes(y, d.dia);
      mesAtual = mesDia;
    }
    const topo = y;
    texto(dataLonga(d.data), xc(0), y + 10);
    for (const r of d.registos) {
      for (let i = 1; i < 4; i++) caixa(L + col * i, y, col, LINHA);
      texto(hora(r.entrada), xc(1), y + 12);
      texto(r.saida ? hora(r.saida) : '--', xc(2), y + 12);
      texto(duracao(minutos(r)), xc(3), y + 12);
      y += LINHA;
    }
    caixa(L + col, y, col * 2, LINHA);
    texto('Resumo:', L + col * 3 - 4, y + 12, { alinhar: 'right', cor: [170, 170, 170] });
    caixa(L + col * 3, y, col, LINHA, CINZA);
    texto(duracao(d.total), xc(3), y + 12, { negrito: true });
    y += LINHA;
    caixa(L, topo, col, y - topo);
    doc.setLineWidth(1.6); doc.line(L, y + 1.5, R, y + 1.5); doc.setLineWidth(0.6);
    y += 3;
  }
  if (!dias.length) { y = cabecalhoMes(y, de); texto('Sem registos neste período.', L + W / 2, y + 16); }

  // Página final: resumo do período
  doc.addPage();
  cabecalho();
  const total = registos.reduce((s, r) => s + minutos(r), 0);
  const xr = R - 254, wl = 127, wv = 127;
  let yr = 138;
  caixa(xr, yr, wl + wv, 18, CINZA); texto('Resumo', xr + (wl + wv) / 2, yr + 12, { negrito: true }); yr += 18;
  const linhas = [['Trabalhado no período', duracao(total), CINZA, true], ['Saldo do período', '--', AZUL, false], ['Banco de horas', '--', ROSA, false]];
  for (const [rot, val, cor, neg] of linhas) {
    caixa(xr, yr, wl, 20); texto(rot, xr + 4, yr + 13, { alinhar: 'left' });
    caixa(xr + wl, yr, wv, 20, cor); texto(val, xr + wl + wv / 2, yr + 13, { negrito: neg });
    yr += 20;
  }
}

/** Agrupa os registos do período por obra (uma folha por obra). */
export function porObra(registos) {
  const m = new Map();
  for (const r of registos) {
    if (!m.has(r.obra_id)) m.set(r.obra_id, []);
    m.get(r.obra_id).push(r);
  }
  return m;
}


