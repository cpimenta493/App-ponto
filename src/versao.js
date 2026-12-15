// Aviso de nova versão do APK: compara o número deste build com o último publicado no GitHub.
import { Capacitor } from '@capacitor/core';

export const BUILD = Number(import.meta.env.VITE_BUILD || 0);
const REPO = 'cpimenta493/App-ponto';
const CHAVE = 'obrafacil.versao';
const INTERVALO = 3 * 3600e3; // no máximo uma consulta a cada 3 horas

/** Devolve { build, url } se houver um APK mais recente do que este; senão null. Só na app Android. */
export async function novaVersao() {
  if (!Capacitor.isNativePlatform() || !BUILD) return null;
  let cache = null;
  try { cache = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* nada */ }
  if (!cache || Date.now() - cache.quando > INTERVALO) {
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return null;
      const rel = await r.json();
      const build = Number(String(rel.tag_name).replace(/\D/g, ''));
      const apk = rel.assets?.find((a) => a.name.endsWith('.apk'));
      cache = { quando: Date.now(), build, url: apk?.browser_download_url ?? rel.html_url };
      localStorage.setItem(CHAVE, JSON.stringify(cache));
    } catch { return null; }
  }
  return cache.build > BUILD ? { build: cache.build, url: cache.url } : null;
}
