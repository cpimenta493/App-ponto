// Descarregar ou partilhar ficheiros (PDFs gerados ou ficheiros da obra), no browser e na app Android.
// Cada ficheiro é { nome, doc } (jsPDF) ou { nome, blob }.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const NATIVO = Capacitor.isNativePlatform();

const blobDe = (f) => f.blob ?? f.doc.output('blob');
const tipoDe = (f) => (f.blob ? f.blob.type || 'application/octet-stream' : 'application/pdf');

async function base64(f) {
  if (f.doc) return f.doc.output('datauristring').split(',')[1];
  const url = await new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = j; fr.readAsDataURL(f.blob); });
  return url.split(',')[1];
}

function transferir(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blobDe(f));
  a.download = f.nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** Guarda os ficheiros. Devolve uma mensagem para mostrar ao utilizador. */
export async function descarregar(ficheiros, titulo = 'Folha de ponto') {
  if (NATIVO) {
    try {
      for (const f of ficheiros) {
        await Filesystem.writeFile({ path: `ObraFacil/${f.nome}`, data: await base64(f), directory: Directory.Documents, recursive: true });
      }
    } catch {
      // Sem acesso à pasta Documentos: abre a partilha para guardar onde quiser (Ficheiros, Drive...).
      await partilhar(ficheiros, titulo);
      return '';
    }
    return `${ficheiros.length === 1 ? 'Ficheiro guardado' : `${ficheiros.length} ficheiros guardados`} em Documentos/ObraFacil.`;
  }
  for (const f of ficheiros) {
    if (f.doc) f.doc.save(f.nome); else transferir(f);
    await new Promise((r) => setTimeout(r, 400)); // alguns browsers bloqueiam várias transferências seguidas
  }
  return '';
}

/** Abre a partilha do sistema com os ficheiros (o WhatsApp aparece na lista). */
export async function partilhar(ficheiros, texto) {
  if (NATIVO) {
    const files = [];
    for (const f of ficheiros) {
      const r = await Filesystem.writeFile({ path: f.nome, data: await base64(f), directory: Directory.Cache });
      files.push(r.uri);
    }
    // Com vários ficheiros, o WhatsApp ignora os anexos se também receber texto: envia-se só os ficheiros.
    await Share.share(files.length > 1
      ? { files, dialogTitle: 'Partilhar' }
      : { title: texto, text: texto, files, dialogTitle: 'Partilhar' });
    return '';
  }
  const files = ficheiros.map((f) => new File([blobDe(f)], f.nome, { type: tipoDe(f) }));
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share(files.length > 1 ? { files } : { files, title: texto, text: texto });
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
    }
    return '';
  }
  // Computador sem partilha de ficheiros: descarrega e abre o WhatsApp Web para anexar.
  await descarregar(ficheiros);
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
  return 'Este browser não partilha ficheiros diretamente. Os ficheiros foram descarregados: anexe-os na conversa do WhatsApp que abriu.';
}
