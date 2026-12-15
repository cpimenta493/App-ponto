// Visor de PDF dentro da app (funciona no browser e no APK Android, onde não há visor de PDF embutido).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Mostra as páginas do PDF dentro de `caixa`. Devolve { zoom(f), fechar() }.
 * As páginas são desenhadas só quando aparecem no ecrã (PDFs grandes abrem depressa).
 */
export async function mostrarPdf(blob, caixa, aoMudar = () => {}) {
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  const pdf = await tarefa.promise;
  let escala = 1;
  const paginas = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const el = document.createElement('div');
    el.className = 'pdf-pagina';
    el.dataset.n = n;
    caixa.appendChild(el);
    paginas.push(el);
  }
  const larguraBase = () => caixa.clientWidth - 16;
  const desenhadas = new Map(); // n -> escala desenhada
  async function desenhar(el) {
    const n = Number(el.dataset.n);
    if (desenhadas.get(n) === escala) return;
    desenhadas.set(n, escala);
    const pag = await pdf.getPage(n);
    const v1 = pag.getViewport({ scale: 1 });
    const css = (larguraBase() / v1.width) * escala;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = pag.getViewport({ scale: css * dpr });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    c.style.width = `${Math.floor(vp.width / dpr)}px`;
    await pag.render({ canvasContext: c.getContext('2d'), viewport: vp, canvas: c }).promise;
    if (desenhadas.get(n) !== escala) return; // entretanto mudou o zoom
    el.replaceChildren(c);
  }
  // Reserva o espaço de cada página antes de desenhar (scroll estável)
  async function medir() {
    const p1 = await pdf.getPage(1);
    const v = p1.getViewport({ scale: 1 });
    const w = larguraBase() * escala;
    for (const el of paginas) { el.style.width = `${w}px`; el.style.minHeight = `${(w * v.height) / v.width}px`; }
  }
  await medir();
  const obs = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) desenhar(e.target).catch(() => {});
  }, { root: caixa, rootMargin: '400px 0px' });
  paginas.forEach((el) => obs.observe(el));
  aoMudar({ paginas: pdf.numPages, escala });
  return {
    paginas: pdf.numPages,
    async zoom(f) {
      escala = Math.min(4, Math.max(0.5, escala * f));
      await medir();
      paginas.forEach((el) => { obs.unobserve(el); obs.observe(el); });
      aoMudar({ paginas: pdf.numPages, escala });
    },
    fechar() { obs.disconnect(); tarefa.destroy().catch(() => {}); },
  };
}
