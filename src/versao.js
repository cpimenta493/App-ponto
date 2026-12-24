// Versões da app Android.
// - Atualização automática: quando sai um build novo com a mesma parte nativa, a app descarrega o
//   conteúdo novo (web.zip do GitHub Releases) em segundo plano e aplica-o quando volta a ser aberta.
//   Se a versão nova não arrancar bem, o plugin volta sozinho à anterior (notifyAppReady não chega).
// - Se a parte nativa mudou (plugins, Android), não dá para atualizar assim: mostra o aviso para
//   instalar o APK novo.
// Os dados guardados no telemóvel (sessão, fila offline, cache) ficam: a origem da página não muda.
import { Capacitor } from '@capacitor/core';

export const BUILD = Number(import.meta.env.VITE_BUILD || 0);
export const NATIVO = import.meta.env.VITE_NATIVO || '';
const REPO = 'cpimenta493/App-ponto';
const CHAVE = 'obrafacil.versao';
const INTERVALO = 10 * 60e3; // no máximo uma consulta ao GitHub a cada 10 minutos

const CHAVE_AUTO = 'obrafacil.autoAtualizar';
/** Atualizações automáticas ligadas neste telemóvel? (Definições; ligadas por defeito) */
export const autoAtualizar = () => localStorage.getItem(CHAVE_AUTO) !== 'nao';
export const gravarAutoAtualizar = (sim) => localStorage.setItem(CHAVE_AUTO, sim ? 'sim' : 'nao');
export const eApp = () => Capacitor.isNativePlatform();

const nativo = () => Capacitor.isNativePlatform();
let updater = null;
const plugin = async () => (updater ??= (await import('@capgo/capacitor-updater')).CapacitorUpdater);

/** Diz ao plugin que esta versão arrancou bem (senão, ao fim de 15 s, volta à anterior). */
export async function versaoArrancou() {
  if (!nativo()) return;
  try { await (await plugin()).notifyAppReady(); } catch { /* APK antigo sem o plugin */ }
}

/** Último build publicado: { build, nativo, apk, zip } (com cache). */
async function ultimo() {
  let cache = null;
  try { cache = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* nada */ }
  if (cache?.zip !== undefined && Date.now() - cache.quando < INTERVALO) return cache;
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) return cache;
  const rel = await r.json();
  const url = (fim) => rel.assets?.find((a) => a.name.endsWith(fim))?.browser_download_url ?? null;
  cache = {
    quando: Date.now(),
    build: Number(String(rel.tag_name).replace(/\D/g, '')),
    nativo: /nativo:\s*([0-9a-f]+)/i.exec(rel.body ?? '')?.[1] ?? null,
    apk: url('.apk') ?? rel.html_url,
    zip: url('web.zip'),
  };
  localStorage.setItem(CHAVE, JSON.stringify(cache));
  return cache;
}

/**
 * Procura uma versão nova. Devolve:
 *  - { tipo: 'pronta', build, aplicar() } atualização automática ligada: já descarregada, fica ativa ao reabrir
 *    a app (aplicar() ativa já);
 *  - { tipo: 'web', build, aplicar() } atualização automática desligada: aplicar() descarrega e ativa já;
 *  - { tipo: 'apk', build, url } se é preciso instalar o APK novo (mudou a parte nativa);
 *  - null se não há nada novo (ou fora da app Android).
 */
let emCurso = null;
export function novaVersao() {
  emCurso ??= procurar().finally(() => { emCurso = null; });
  return emCurso;
}
async function procurar() {
  if (!nativo() || !BUILD) return null;
  let v;
  try { v = await ultimo(); } catch { return null; }
  if (!v || !(v.build > BUILD)) return null;
  if (v.zip && v.nativo && NATIVO && v.nativo === NATIVO) {
    try {
      const up = await plugin();
      const versao = `build-${v.build}`;
      const obter = async () => {
        const { bundles } = await up.list();
        return bundles.find((x) => x.version === versao && x.status !== 'error') ?? up.download({ url: v.zip, version: versao });
      };
      if (!autoAtualizar()) {
        // desligado depois de já haver uma versão marcada para o próximo arranque: fica a atual
        const { bundle } = await up.current();
        await up.next({ id: bundle.id }).catch(() => {});
        return { tipo: 'web', build: v.build, aplicar: async () => up.set({ id: (await obter()).id }) };
      }
      const b = await obter();
      await up.next({ id: b.id }); // fica ativa quando a app for para segundo plano ou voltar a abrir
      return { tipo: 'pronta', build: v.build, aplicar: () => up.set({ id: b.id }) };
    } catch { /* sem plugin (APK antigo) ou falha na descarga: cai para o aviso do APK */ }
  }
  return { tipo: 'apk', build: v.build, url: v.apk };
}
