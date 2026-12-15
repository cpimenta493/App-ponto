// Tema da app: claro, escuro ou automático (segue o telemóvel). Guardado neste dispositivo.
const CHAVE = 'obrafacil.tema';
const media = window.matchMedia?.('(prefers-color-scheme: dark)');

export const lerTema = () => localStorage.getItem(CHAVE) || 'claro';

export function aplicarTema(pref = lerTema()) {
  const escuro = pref === 'escuro' || (pref === 'auto' && !!media?.matches);
  document.documentElement.classList.toggle('escuro', escuro);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', escuro ? '#12161b' : '#1f4e79');
}

export function gravarTema(pref) {
  localStorage.setItem(CHAVE, pref);
  aplicarTema(pref);
}

media?.addEventListener?.('change', () => { if (lerTema() === 'auto') aplicarTema(); });
aplicarTema();
