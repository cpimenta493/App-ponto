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
  const folhas = document.createElement('div');
  folhas.className = 'pdf-folhas';
  caixa.appendChild(folhas);
  for (let n = 1; n <= pdf.numPages; n++) {
    const el = document.createElement('div');
    el.className = 'pdf-pagina';
    el.dataset.n = n;
    folhas.appendChild(el);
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

  const MIN = 1, MAX = 5;
  // Zoom mantendo fixo o ponto (x, y) da caixa (centro por defeito)
  async function zoom(f, x = caixa.clientWidth / 2, y = caixa.clientHeight / 2) {
    const nova = Math.min(MAX, Math.max(MIN, escala * f));
    if (nova === escala) return;
    const real = nova / escala;
    const px = caixa.scrollLeft + x, py = caixa.scrollTop + y;
    escala = nova;
    await medir();
    caixa.scrollLeft = px * real - x;
    caixa.scrollTop = py * real - y;
    paginas.forEach((el) => { obs.unobserve(el); obs.observe(el); });
    aoMudar({ paginas: pdf.numPages, escala });
  }

  // Zoom com dois dedos (pinça): durante o gesto amplia a imagem; no fim volta a desenhar nítido
  let gesto = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const meio = (t) => {
    const r = caixa.getBoundingClientRect();
    return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top };
  };
  const inicio = (ev) => {
    if (ev.touches.length !== 2) return;
    const m = meio(ev.touches);
    gesto = { d0: dist(ev.touches), m, f: 1 };
    folhas.style.transformOrigin = `${caixa.scrollLeft + m.x}px ${caixa.scrollTop + m.y}px`;
  };
  const mover = (ev) => {
    if (!gesto || ev.touches.length !== 2) return;
    ev.preventDefault();
    gesto.f = Math.min(MAX / escala, Math.max(MIN / escala, dist(ev.touches) / gesto.d0));
    folhas.style.transform = `scale(${gesto.f})`;
  };
  const fim = async () => {
    if (!gesto) return;
    const { f, m } = gesto;
    gesto = null;
    folhas.style.transform = '';
    if (Math.abs(f - 1) > 0.02) await zoom(f, m.x, m.y);
  };
  caixa.addEventListener('touchstart', inicio, { passive: true });
  caixa.addEventListener('touchmove', mover, { passive: false });
  caixa.addEventListener('touchend', fim);
  caixa.addEventListener('touchcancel', fim);
  // Duplo toque: alterna entre página inteira e 2,5x
  let ultimoToque = 0;
  caixa.addEventListener('touchend', (ev) => {
    if (ev.touches.length || ev.changedTouches.length !== 1) return;
    const agora = Date.now();
    if (agora - ultimoToque < 300) {
      const t = ev.changedTouches[0], r = caixa.getBoundingClientRect();
      zoom(escala > 1.1 ? MIN / escala : 2.5, t.clientX - r.left, t.clientY - r.top);
      ultimoToque = 0;
    } else ultimoToque = agora;
  });
  // Computador: Ctrl + roda do rato
  caixa.addEventListener('wheel', (ev) => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    const r = caixa.getBoundingClientRect();
    zoom(ev.deltaY < 0 ? 1.2 : 1 / 1.2, ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });

  return {
    paginas: pdf.numPages,
    zoom,
    fechar() { obs.disconnect(); tarefa.destroy().catch(() => {}); },
  };
}
